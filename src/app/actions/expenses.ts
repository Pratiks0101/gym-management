'use server'

import { revalidatePath } from 'next/cache'
import { getAuthGymContext } from '@/lib/supabase/auth-context'
import { safeQueryWithFallback } from '@/lib/resilience'
import { measureAsync } from '@/lib/performance'
import {
    addDaysToIso,
    formatIsoToDDMMYYYY,
    getIstTodayIso,
    parseDDMMYYYYToIso,
} from '@/lib/dates'
import {
    EXPENSE_CATEGORIES,
    EXPENSE_PAYMENT_METHODS,
    type ExpenseCategory,
    type ExpensePaymentMethod,
} from '@/lib/pnl'

export type ExpenseLogItem = {
    id: string
    gym_id: string
    amount: number
    category: ExpenseCategory
    payment_method: ExpensePaymentMethod
    expense_date: string // YYYY-MM-DD (IST)
    expense_date_ddmmyyyy: string // DD/MM/YYYY (IST)
    vendor_name: string | null
    notes: string | null
    created_by: string | null
    created_at: string
    updated_at: string
}

export type ExpenseMutationInput = {
    amount: number | string
    category: string
    payment_method: string
    expense_date: string // Accepts YYYY-MM-DD or DD/MM/YYYY, normalized to IST YYYY-MM-DD
    vendor_name?: string | null
    notes?: string | null
}

type OwnerAuthResult =
    | {
          ok: true
          supabase: Awaited<ReturnType<typeof getAuthGymContext>>['supabase']
          gymId: string
          userId: string
      }
    | {
          ok: false
          error: string
      }

const MAX_EXPENSE_AMOUNT = 9999999999.99
const MAX_VENDOR_LEN = 120
const MAX_NOTES_LEN = 500
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function normalizeExpenseDateToIso(rawDate: string): string | null {
    const trimmed = rawDate.trim()
    if (!trimmed) return null

    let candidateIso: string
    if (trimmed.includes('/')) {
        try {
            candidateIso = parseDDMMYYYYToIso(trimmed)
        } catch {
            return null
        }
    } else if (ISO_DATE_RE.test(trimmed)) {
        candidateIso = trimmed
    } else {
        return null
    }

    try {
        // Validates real calendar dates (including leap years) via dates.ts
        return addDaysToIso(candidateIso, 0)
    } catch {
        return null
    }
}

async function requireOwnerContext(deniedMessage: string): Promise<OwnerAuthResult> {
    const auth = await getAuthGymContext()
    if (auth.authStatus === 'auth_timeout' || auth.authStatus === 'context_timeout') {
        return {
            ok: false,
            error: 'Expenses could not be verified due to a temporary connection delay. Please reload/retry.',
        }
    }

    const { supabase, user, gym, role } = auth
    if (!user) return { ok: false, error: 'Unauthorized' }
    if (!gym) return { ok: false, error: 'Gym not found' }
    if (role !== 'owner') return { ok: false, error: deniedMessage }

    return { ok: true, supabase, gymId: gym.id, userId: user.id }
}

function normalizeExpenseInput(input: ExpenseMutationInput):
    | {
          ok: true
          value: {
              amount: number
              category: ExpenseCategory
              payment_method: ExpensePaymentMethod
              expense_date: string
              vendor_name: string | null
              notes: string | null
          }
      }
    | { ok: false; error: string } {
    const rawAmount = typeof input.amount === 'number' ? input.amount : Number(String(input.amount).trim())
    if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > MAX_EXPENSE_AMOUNT) {
        return { ok: false, error: 'Enter a valid expense amount greater than 0.' }
    }
    const amount = Math.round(rawAmount * 100) / 100

    const category = input.category?.trim().toLowerCase() as ExpenseCategory
    if (!EXPENSE_CATEGORIES.includes(category)) {
        return { ok: false, error: 'Invalid expense category.' }
    }

    const paymentMethod = input.payment_method?.trim().toLowerCase() as ExpensePaymentMethod
    if (!EXPENSE_PAYMENT_METHODS.includes(paymentMethod)) {
        return { ok: false, error: 'Invalid payment method.' }
    }

    const expenseDate = normalizeExpenseDateToIso(input.expense_date ?? '')
    if (!expenseDate) {
        return { ok: false, error: 'Enter a valid IST expense date (YYYY-MM-DD or DD/MM/YYYY).' }
    }

    const vendorTrimmed = (input.vendor_name ?? '').trim()
    if (vendorTrimmed.length > MAX_VENDOR_LEN) {
        return { ok: false, error: `Vendor name must be ${MAX_VENDOR_LEN} characters or fewer.` }
    }

    const notesTrimmed = (input.notes ?? '').trim()
    if (notesTrimmed.length > MAX_NOTES_LEN) {
        return { ok: false, error: `Notes must be ${MAX_NOTES_LEN} characters or fewer.` }
    }

    return {
        ok: true,
        value: {
            amount,
            category,
            payment_method: paymentMethod,
            expense_date: expenseDate,
            vendor_name: vendorTrimmed || null,
            notes: notesTrimmed || null,
        },
    }
}

function toExpenseLogItem(row: Record<string, unknown>): ExpenseLogItem | null {
    if (typeof row.id !== 'string' || typeof row.gym_id !== 'string' || typeof row.expense_date !== 'string') {
        return null
    }
    const normalizedDate = normalizeExpenseDateToIso(row.expense_date) ?? row.expense_date
    const amount = Number(row.amount)
    if (!Number.isFinite(amount)) return null

    return {
        id: row.id,
        gym_id: row.gym_id,
        amount,
        category: String(row.category || 'misc') as ExpenseCategory,
        payment_method: String(row.payment_method || 'cash') as ExpensePaymentMethod,
        expense_date: normalizedDate,
        expense_date_ddmmyyyy: formatIsoToDDMMYYYY(normalizedDate),
        vendor_name: typeof row.vendor_name === 'string' ? row.vendor_name : null,
        notes: typeof row.notes === 'string' ? row.notes : null,
        created_by: typeof row.created_by === 'string' ? row.created_by : null,
        created_at: typeof row.created_at === 'string' ? row.created_at : '',
        updated_at: typeof row.updated_at === 'string' ? row.updated_at : '',
    }
}

function revalidateExpensePaths() {
    revalidatePath('/dashboard/expenses')
    revalidatePath('/dashboard/payments')
    revalidatePath('/dashboard')
}

export async function getExpenses(options?: {
    fromDate?: string
    toDate?: string
}): Promise<{ data: ExpenseLogItem[]; error: string | null }> {
    const auth = await requireOwnerContext('Unauthorized: Only gym owners can access expenses')
    if (!auth.ok) return { data: [], error: auth.error }

    const todayIst = getIstTodayIso()
    const normalizedFrom = options?.fromDate ? normalizeExpenseDateToIso(options.fromDate) : null
    const normalizedTo = options?.toDate ? normalizeExpenseDateToIso(options.toDate) : null

    if (options?.fromDate && !normalizedFrom) {
        return { data: [], error: 'Invalid fromDate filter.' }
    }
    if (options?.toDate && !normalizedTo) {
        return { data: [], error: 'Invalid toDate filter.' }
    }
    if (normalizedFrom && normalizedTo && normalizedFrom > normalizedTo) {
        return { data: [], error: 'From date must be on or before to date.' }
    }

    const emptyFallback: Array<Record<string, unknown>> = []
    const res = await measureAsync('expenses.list', () =>
        safeQueryWithFallback({
            scope: 'expenses',
            stage: 'getExpenses',
            timeoutMs: 5000,
            fallback: emptyFallback,
            userMessage: 'Expenses could not be loaded right now due to a temporary connection delay. Please reload/retry.',
            userGuidance: 'Reload/retry /dashboard/expenses; connection stalled transiently.',
            run: () => {
                let query = auth.supabase
                    .from('expenses')
                    .select(
                        'id, gym_id, amount, category, payment_method, expense_date, vendor_name, notes, created_by, created_at, updated_at'
                    )
                    .eq('gym_id', auth.gymId)

                if (normalizedFrom) query = query.gte('expense_date', normalizedFrom)
                if (normalizedTo) query = query.lte('expense_date', normalizedTo)
                if (!normalizedFrom && !normalizedTo && todayIst) {
                    // Keep full history available by default; caller can filter via pnl.ts / options.
                }

                return query
                    .order('expense_date', { ascending: false })
                    .order('created_at', { ascending: false })
            },
        })
    )

    if (res.error) return { data: [], error: res.error }

    const items = (res.data ?? [])
        .map(toExpenseLogItem)
        .filter((item): item is ExpenseLogItem => item !== null)

    return { data: items, error: null }
}

export async function createExpense(
    input: ExpenseMutationInput
): Promise<{ data: ExpenseLogItem | null; error: string | null }> {
    const auth = await requireOwnerContext('Unauthorized: Only gym owners can add expenses')
    if (!auth.ok) return { data: null, error: auth.error }

    const parsed = normalizeExpenseInput(input)
    if (!parsed.ok) return { data: null, error: parsed.error }

    const { data, error } = await auth.supabase
        .from('expenses')
        .insert({
            gym_id: auth.gymId,
            created_by: auth.userId,
            ...parsed.value,
        })
        .select(
            'id, gym_id, amount, category, payment_method, expense_date, vendor_name, notes, created_by, created_at, updated_at'
        )
        .single()

    if (error || !data) {
        return { data: null, error: error?.message || 'Could not save expense.' }
    }

    revalidateExpensePaths()
    return { data: toExpenseLogItem(data as Record<string, unknown>), error: null }
}

export async function updateExpense(
    expenseId: string,
    input: ExpenseMutationInput
): Promise<{ data: ExpenseLogItem | null; error: string | null }> {
    if (!UUID_RE.test(expenseId)) return { data: null, error: 'Invalid expense ID.' }

    const auth = await requireOwnerContext('Unauthorized: Only gym owners can update expenses')
    if (!auth.ok) return { data: null, error: auth.error }

    const parsed = normalizeExpenseInput(input)
    if (!parsed.ok) return { data: null, error: parsed.error }

    const { data, error } = await auth.supabase
        .from('expenses')
        .update(parsed.value)
        .eq('id', expenseId)
        .eq('gym_id', auth.gymId)
        .select(
            'id, gym_id, amount, category, payment_method, expense_date, vendor_name, notes, created_by, created_at, updated_at'
        )
        .maybeSingle()

    if (error) return { data: null, error: error.message }
    if (!data) return { data: null, error: 'Expense not found.' }

    revalidateExpensePaths()
    return { data: toExpenseLogItem(data as Record<string, unknown>), error: null }
}

export async function deleteExpense(expenseId: string): Promise<{ error: string | null }> {
    if (!UUID_RE.test(expenseId)) return { error: 'Invalid expense ID.' }

    const auth = await requireOwnerContext('Unauthorized: Only gym owners can delete expenses')
    if (!auth.ok) return { error: auth.error }

    const { data, error } = await auth.supabase
        .from('expenses')
        .delete()
        .eq('id', expenseId)
        .eq('gym_id', auth.gymId)
        .select('id')
        .maybeSingle()

    if (error) return { error: error.message }
    if (!data) return { error: 'Expense not found.' }

    revalidateExpensePaths()
    return { error: null }
}