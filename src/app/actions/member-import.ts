'use server'

import { revalidatePath } from 'next/cache'
import { getIstTodayIso } from '@/lib/dates'
import {
    IMPORT_BATCH_SIZE,
    MAX_IMPORT_ROWS,
    memberMatchKey,
    validateImportRow,
    type ImportPlan,
    type ImportRecord,
    type ImportRow,
} from '@/lib/member-import'
import { getAuthGymContext } from '@/lib/supabase/auth-context'

export type ExistingMemberMatch = {
    id: string
    full_name: string
    phone: string
    expiry: string | null
}

export type ImportPreviewRow = {
    record: ImportRecord | null
    errors: string[]
    warnings: string[]
    matches: ExistingMemberMatch[]
    /** Index of an earlier row in the same file with the same name and phone. */
    repeatsIndex: number | null
}

export type ImportRowResult = {
    line: number
    status: 'imported' | 'skipped' | 'failed'
    message?: string
}

type Failure = { success: false; error: string }
type SupabaseServerClient = Awaited<ReturnType<typeof getAuthGymContext>>['supabase']

async function loadImportContext() {
    const auth = await getAuthGymContext()
    if (auth.authStatus === 'auth_timeout' || auth.authStatus === 'context_timeout') {
        throw new Error('Connection delayed while verifying your session. Please retry.')
    }
    const { supabase, user, gym, role } = auth
    if (!user || !gym || role !== 'owner') throw new Error('Only gym owners can import members')

    const [plansRes, members] = await Promise.all([
        supabase
            .from('membership_plans')
            .select('id, plan_name, price, duration_months, is_active, effective_from')
            .eq('gym_id', gym.id),
        loadMemberIndex(supabase, gym.id),
    ])
    if (plansRes.error) throw new Error(plansRes.error.message)

    const plans: ImportPlan[] = (plansRes.data || []).map((p) => ({
        id: String(p.id),
        plan_name: String(p.plan_name ?? ''),
        price: Number(p.price ?? 0),
        duration_months: Number(p.duration_months ?? 0),
        is_active: p.is_active ?? true,
        effective_from: p.effective_from ? String(p.effective_from).slice(0, 10) : null,
    }))
    return { supabase, gymId: gym.id, plans, members }
}

// Stored phones are not normalized, so matching has to happen here rather than in the query.
async function loadMemberIndex(supabase: SupabaseServerClient, gymId: string) {
    const index = new Map<string, ExistingMemberMatch[]>()
    for (let from = 0; ;) {
        const { data, error } = await supabase
            .from('members')
            .select('id, full_name, phone, subscriptions (end_date)')
            .eq('gym_id', gymId)
            .order('id')
            .range(from, from + 999)
        if (error) throw new Error(error.message)
        if (!data?.length) return index
        from += data.length

        for (const member of data) {
            const key = memberMatchKey(member.full_name || '', member.phone || '')
            const expiry = (member.subscriptions || [])
                .map((s) => s.end_date?.slice(0, 10))
                .filter(Boolean)
                .sort()
                .at(-1) ?? null
            index.set(key, [
                ...(index.get(key) ?? []),
                { id: member.id, full_name: member.full_name, phone: member.phone, expiry },
            ])
        }
    }
}

function toFailure(err: unknown): Failure {
    console.error('[member import]:', err)
    return { success: false, error: err instanceof Error ? err.message : 'Import failed' }
}

export async function previewMemberImport(
    rows: ImportRow[]
): Promise<{ success: true; rows: ImportPreviewRow[] } | Failure> {
    try {
        if (!Array.isArray(rows) || rows.length > MAX_IMPORT_ROWS) {
            throw new Error(`A file can have at most ${MAX_IMPORT_ROWS} members`)
        }
        const { plans, members } = await loadImportContext()
        const todayIso = getIstTodayIso()
        const firstIndexByKey = new Map<string, number>()

        const preview = rows.map((row, index): ImportPreviewRow => {
            const { record, errors, warnings } = validateImportRow(row, plans, todayIso)
            if (!record) return { record, errors, warnings, matches: [], repeatsIndex: null }

            const key = memberMatchKey(record.fullName, record.phone)
            const repeatsIndex = firstIndexByKey.get(key) ?? null
            if (repeatsIndex === null) firstIndexByKey.set(key, index)
            return { record, errors, warnings, matches: members.get(key) ?? [], repeatsIndex }
        })

        return { success: true, rows: preview }
    } catch (err) {
        return toFailure(err)
    }
}

export async function importMemberBatch(
    rows: { line: number; data: ImportRow; allowDuplicate: boolean }[],
    recordPayment: boolean
): Promise<{ success: true; results: ImportRowResult[] } | Failure> {
    try {
        if (!Array.isArray(rows) || rows.length > IMPORT_BATCH_SIZE) throw new Error('Invalid import batch')
        const { supabase, gymId, plans, members } = await loadImportContext()
        const todayIso = getIstTodayIso()
        const importedKeys = new Set<string>()
        const results: ImportRowResult[] = []

        for (const { line, data, allowDuplicate } of rows) {
            const { record, errors } = validateImportRow(data, plans, todayIso)
            if (!record) {
                results.push({ line, status: 'failed', message: errors.join('; ') })
                continue
            }

            const key = memberMatchKey(record.fullName, record.phone)
            if (allowDuplicate !== true && (members.has(key) || importedKeys.has(key))) {
                results.push({ line, status: 'skipped', message: 'A member with this name and phone already exists' })
                continue
            }

            const writeLedger = recordPayment === true && record.amountPaid > 0
            const { error } = await supabase.rpc('import_member_migration_atomic', {
                p_gym_id: gymId,
                p_full_name: record.fullName,
                p_phone: record.phone,
                p_email: record.email,
                p_gender: record.gender,
                p_photo_url: null,
                p_plan_id: record.planId,
                p_start_date: record.startDate,
                p_end_date: record.endDate,
                p_total_amount: record.totalAmount,
                p_amount_paid: record.amountPaid,
                p_discount: record.discount,
                p_due_amount: record.dueAmount,
                p_payment_status: record.paymentStatus,
                p_payment_method: record.paymentMethod,
                p_subscription_status: record.subscriptionStatus,
                p_record_payment: writeLedger,
                p_payment_date: writeLedger ? record.paymentDate ?? todayIso : null,
            })

            if (error) {
                console.error('[import_member_migration_atomic]:', error)
                results.push({ line, status: 'failed', message: error.message })
                continue
            }
            importedKeys.add(key)
            results.push({ line, status: 'imported' })
        }

        if (importedKeys.size) {
            revalidatePath('/dashboard')
            revalidatePath('/dashboard/members')
            revalidatePath('/dashboard/payments')
        }
        return { success: true, results }
    } catch (err) {
        return toFailure(err)
    }
}
