'use server'

import { getAuthGymContext } from '@/lib/supabase/auth-context'
import { addDaysToIso, formatIsoToDDMMYYYY, getIstTodayIso } from '@/lib/dates'
import type { PostPaymentReceiptData } from '@/components/shared/PostPaymentDialog'
import { safeQueryWithFallback } from '@/lib/resilience'
import { measureAsync } from '@/lib/performance'

export type PaymentLogItem = {
    id: string | number
    created_at: string
    amount_paid: number | string | null
    payment_method?: string | null
    payment_type?: string | null
    collected_by_staff_id?: string | null
    staff?: {
        full_name?: string | null
    } | null
    members?: {
        full_name?: string | null
        phone?: string | null
        email?: string | null
    } | null
    receipt?: PostPaymentReceiptData | null
}

export type PaymentPnlRow = {
    amount_paid: number | string | null
    payment_method: string | null
    created_at: string
}

type ReceiptSettingsRow = {
    gym_name?: string | null
    logo_url?: string | null
    show_logo?: boolean | null
    address?: string | null
    phone?: string | null
    gst_number?: string | null
    receipt_prefix?: string | null
    footer_note?: string | null
}

type StaffRow = { full_name?: string | null }
type MemberRow = { full_name?: string | null; phone?: string | null; email?: string | null }
type PlanRow = {
    plan_name?: string | null
    price?: number | string | null
    duration_months?: number | null
}
type SubscriptionRow = {
    start_date?: string | null
    end_date?: string | null
    total_amount?: number | string | null
    discount?: number | string | null
    due_amount?: number | string | null
    membership_plans?: PlanRow | PlanRow[] | null
}
type PaymentQueryRow = {
    id: string | number
    created_at: string
    amount_paid: number | string | null
    payment_method?: string | null
    payment_type?: string | null
    collected_by_staff_id?: string | null
    staff?: StaffRow | StaffRow[] | null
    members?: MemberRow | MemberRow[] | null
    subscriptions?: SubscriptionRow | SubscriptionRow[] | null
}

type GymMeta = {
    name?: string | null
    logo_url?: string | null
    phone?: string | null
}

function firstOrNull<T>(value: T | T[] | null | undefined): T | null {
    if (!value) return null
    return Array.isArray(value) ? (value[0] ?? null) : value
}

function normalizeIsoDateForReceipt(rawDate: string): string | null {
    const trimmed = rawDate.trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null
    try {
        return addDaysToIso(trimmed, 0)
    } catch {
        return null
    }
}

function formatReceiptDate(isoOrDate: string | Date): string {
    if (typeof isoOrDate !== 'string') {
        return formatIsoToDDMMYYYY(getIstTodayIso(isoOrDate))
    }

    const normalizedIso = normalizeIsoDateForReceipt(isoOrDate)
    if (normalizedIso) {
        return formatIsoToDDMMYYYY(normalizedIso)
    }

    const parsed = new Date(isoOrDate)
    if (Number.isNaN(parsed.getTime())) return ''
    return formatIsoToDDMMYYYY(getIstTodayIso(parsed))
}

function toPaymentQueryRows(rawRows: ReadonlyArray<Record<string, unknown>>): PaymentQueryRow[] {
    return rawRows
        .filter((row) => typeof row.created_at === 'string' && ('id' in row))
        .map((row) => ({
            id: (typeof row.id === 'string' || typeof row.id === 'number') ? row.id : '',
            created_at: String(row.created_at),
            amount_paid:
                typeof row.amount_paid === 'number' || typeof row.amount_paid === 'string'
                    ? row.amount_paid
                    : null,
            payment_method: typeof row.payment_method === 'string' ? row.payment_method : null,
            payment_type: typeof row.payment_type === 'string' ? row.payment_type : null,
            collected_by_staff_id:
                typeof row.collected_by_staff_id === 'string' ? row.collected_by_staff_id : null,
            staff: (row.staff as StaffRow | StaffRow[] | null | undefined) ?? null,
            members: (row.members as MemberRow | MemberRow[] | null | undefined) ?? null,
            subscriptions:
                (row.subscriptions as SubscriptionRow | SubscriptionRow[] | null | undefined) ?? null,
        }))
}

function buildPaymentReceipt(params: {
    payment: PaymentQueryRow
    index: number
    totalCount: number
    prefix: string
    receiptSettings: ReceiptSettingsRow | null
    gym: GymMeta
    memberObj: MemberRow | null
}): PostPaymentReceiptData {
    const { payment, index, totalCount, prefix, receiptSettings, gym, memberObj } = params
    const subObj = firstOrNull(payment.subscriptions)
    const planObj = firstOrNull(subObj?.membership_plans)

    const seqNumber = totalCount - index
    const normalizedCreatedIso =
        typeof payment.created_at === 'string'
            ? (normalizeIsoDateForReceipt(payment.created_at) ??
              (() => {
                  const d = new Date(payment.created_at)
                  return Number.isNaN(d.getTime()) ? '' : getIstTodayIso(d)
              })())
            : ''
    const ym = normalizedCreatedIso ? normalizedCreatedIso.slice(0, 7).replace('-', '') : ''
    const receiptNumber = `${prefix}${ym ? `${ym}-` : ''}${String(seqNumber).padStart(3, '0')}`

    const paidNum = Number(payment.amount_paid || 0)
    const planPrice = Number(planObj?.price ?? subObj?.total_amount ?? paidNum)
    const planName = planObj?.plan_name || String(payment.payment_type || 'Gym Payment').replace('_', ' ')
    const months = planObj?.duration_months ? ` (${planObj.duration_months} mo)` : ''

    return {
        gymName: receiptSettings?.gym_name || gym.name || 'Your Gym',
        logoUrl: receiptSettings?.logo_url ?? gym.logo_url ?? null,
        showLogo: receiptSettings?.show_logo ?? true,
        address: receiptSettings?.address || '',
        phone: receiptSettings?.phone || gym.phone || '',
        gstNumber: receiptSettings?.gst_number || null,
        footerNote: receiptSettings?.footer_note || 'Thank you for training with us!',
        receiptNumber,
        receiptDate: formatReceiptDate(payment.created_at),
        paymentMode: String(payment.payment_method || 'CASH').toUpperCase(),
        validFrom: subObj?.start_date ? formatReceiptDate(subObj.start_date) : undefined,
        validUntil: subObj?.end_date ? formatReceiptDate(subObj.end_date) : undefined,
        memberName: memberObj?.full_name || 'Member',
        memberPhone: memberObj?.phone || undefined,
        memberEmail: memberObj?.email || undefined,
        items: [
            {
                qty: 1,
                description: `${planName}${months}`,
                unitCost: planPrice,
                amount: planPrice,
            },
        ],
        subtotalAmount: planPrice,
        discountAmount: Number(subObj?.discount || 0),
        totalAmount: paidNum,
        dueAmount: Number(subObj?.due_amount || 0),
    }
}

export async function getPaymentPnlRows(
    limit = 2000
): Promise<{ data: PaymentPnlRow[]; error: string | null }> {
    const auth = await getAuthGymContext()
    if (auth.authStatus === 'auth_timeout' || auth.authStatus === 'context_timeout') {
        return {
            data: [],
            error: 'Payment totals could not be loaded right now due to a temporary connection delay. Please reload/retry.',
        }
    }

    const { supabase, user, gym, role } = auth
    if (!user) return { data: [], error: 'Unauthorized' }
    if (!gym) return { data: [], error: 'Gym not found' }
    if (role !== 'owner') {
        return { data: [], error: 'Unauthorized: Only gym owners can access revenue totals' }
    }

    const safeLimit = Math.max(1, Math.min(limit, 5000))
    const emptyFallback: Array<Record<string, unknown>> = []

    const res = await measureAsync('payments.pnlRows', () =>
        safeQueryWithFallback({
            scope: 'payments',
            stage: 'getPaymentPnlRows',
            timeoutMs: 4000,
            fallback: emptyFallback,
            userMessage: 'Revenue totals could not be loaded right now due to a temporary connection delay.',
            userGuidance: 'Reload/retry /dashboard/expenses; connection stalled transiently.',
            run: () =>
                supabase
                    .from('payments')
                    .select('amount_paid, payment_method, created_at')
                    .eq('gym_id', gym.id)
                    .order('created_at', { ascending: false })
                    .range(0, safeLimit - 1),
        })
    )

    if (res.error) return { data: [], error: res.error }

    const rows: PaymentPnlRow[] = (res.data ?? []).map((row) => ({
        amount_paid:
            typeof row.amount_paid === 'number' || typeof row.amount_paid === 'string'
                ? row.amount_paid
                : null,
        payment_method: typeof row.payment_method === 'string' ? row.payment_method : null,
        created_at: typeof row.created_at === 'string' ? row.created_at : '',
    }))

    return { data: rows, error: null }
}

export async function getPaymentLogs(
    limit = 1000
): Promise<{ data: PaymentLogItem[]; error: string | null }> {
    const auth = await getAuthGymContext()
    if (auth.authStatus === 'auth_timeout' || auth.authStatus === 'context_timeout') {
        return {
            data: [],
            error: 'Payment logs could not be loaded right now due to a temporary connection delay. Please reload/retry.',
        }
    }

    const { supabase, user, gym, role } = auth

    if (!user) return { data: [], error: 'Unauthorized' }
    if (!gym) return { data: [], error: 'Gym not found' }
    if (role !== 'owner') {
        return { data: [], error: 'Unauthorized: Only gym owners can access payment logs' }
    }

    const safeLimit = Math.max(1, Math.min(limit, 2000))
    const isGymOnboarded = Boolean(gym.is_onboarded)
    const emptyPaymentsFallback: Array<Record<string, unknown>> = []

    const [paymentsRes, receiptRes] = await measureAsync('payments.logs', () =>
        Promise.all([
            safeQueryWithFallback({
                scope: 'payments',
                stage: 'getPaymentLogs',
                timeoutMs: 5000,
                fallback: emptyPaymentsFallback,
                userMessage:
                    'Payment logs could not be loaded right now due to a temporary connection delay. Please reload/retry.',
                userGuidance: 'Reload/retry /dashboard/payments; connection stalled transiently.',
                run: () =>
                    supabase
                        .from('payments')
                        .select(`
                            id,
                            amount_paid,
                            payment_type,
                            payment_method,
                            collected_by_staff_id,
                            created_at,
                            staff:collected_by_staff_id (
                                full_name
                            ),
                            members (
                                full_name,
                                phone,
                                email
                            ),
                            subscriptions (
                                start_date,
                                end_date,
                                total_amount,
                                discount,
                                due_amount,
                                membership_plans (
                                    plan_name,
                                    price,
                                    duration_months
                                )
                            )
                        `)
                        .eq('gym_id', gym.id)
                        .order('created_at', { ascending: false })
                        .range(0, safeLimit - 1),
            }),
            isGymOnboarded
                ? safeQueryWithFallback({
                        scope: 'payments',
                        stage: 'receiptSettings',
                        timeoutMs: 4000,
                        fallback: null as ReceiptSettingsRow | null,
                        userMessage: 'Receipt settings delayed.',
                        userGuidance: 'Proceed with default gym receipt metadata.',
                        run: () =>
                            supabase
                                .from('receipt_settings')
                                .select(
                                    'gym_name, logo_url, show_logo, address, phone, gst_number, receipt_prefix, footer_note'
                                )
                                .eq('gym_id', gym.id)
                                .maybeSingle(),
                    })
                : Promise.resolve({ data: null as ReceiptSettingsRow | null, error: null, timedOut: false }),
        ])
    )

    if (paymentsRes.error) {
        return { data: [], error: paymentsRes.error }
    }

    const rows = toPaymentQueryRows(paymentsRes.data ?? [])
    const receiptSettings = receiptRes?.data ?? null
    const prefix = (receiptSettings?.receipt_prefix || 'RCP-').trim().toUpperCase()
    const totalCount = rows.length

    const enriched: PaymentLogItem[] = rows.map((p, index) => {
        const staffObj = firstOrNull(p.staff)
        const memberObj = firstOrNull(p.members)

        return {
            id: p.id,
            created_at: p.created_at,
            amount_paid: p.amount_paid,
            payment_method: p.payment_method,
            payment_type: p.payment_type,
            collected_by_staff_id: p.collected_by_staff_id,
            staff: staffObj,
            members: memberObj,
            receipt: isGymOnboarded
                ? buildPaymentReceipt({
                        payment: p,
                        index,
                        totalCount,
                        prefix,
                        receiptSettings,
                        gym,
                        memberObj,
                    })
                : null,
        }
    })

    return { data: enriched, error: null }
}