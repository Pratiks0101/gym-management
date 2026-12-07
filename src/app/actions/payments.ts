'use server'

import { getAuthGymContext } from "@/lib/supabase/auth-context";
import { formatIsoToDDMMYYYY } from "@/lib/dates";
import type { PostPaymentReceiptData } from "@/components/shared/PostPaymentDialog";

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

function formatReceiptDate(isoOrDate: string | Date): string {
    const raw = typeof isoOrDate === 'string' ? isoOrDate : isoOrDate.toISOString()
    const datePart = raw.slice(0, 10)
    if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
        return formatIsoToDDMMYYYY(datePart)
    }
    const d = new Date(raw)
    if (Number.isNaN(d.getTime())) return ''
    return formatIsoToDDMMYYYY(d.toISOString().slice(0, 10))
}

export async function getPaymentLogs(): Promise<{ data: PaymentLogItem[], error: string | null }> {
    const { supabase, user, gym, role } = await getAuthGymContext()

    if (!user) return { data: [], error: "Unauthorized" }
    if (!gym) return { data: [], error: "Gym not found" }
    if (role !== 'owner') return { data: [], error: "Unauthorized: Only gym owners can access payment logs" }

    const isGymOnboarded = Boolean(gym.is_onboarded)

    const paymentsQuery = supabase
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

    const [{ data: payments, error }, receiptRes] = await Promise.all([
        paymentsQuery,
        isGymOnboarded
            ? supabase
                .from('receipt_settings')
                .select('gym_name, logo_url, show_logo, address, phone, gst_number, receipt_prefix, footer_note')
                .eq('gym_id', gym.id)
                .maybeSingle()
            : Promise.resolve({ data: null, error: null }),
    ])

    if (error) {
        console.error('[Fetch Payments Error]:', error)
        return { data: [], error: error.message }
    }

    const rows = payments || []

    if (!isGymOnboarded) {
        return {
            data: rows.map((p) => ({
                ...p,
                staff: Array.isArray(p.staff) ? (p.staff[0] ?? null) : p.staff,
                members: Array.isArray(p.members) ? (p.members[0] ?? null) : p.members,
                receipt: null,
            })),
            error: null,
        }
    }

    const receiptSettings = receiptRes?.data ?? null
    const prefix = (receiptSettings?.receipt_prefix || 'RCP-').trim().toUpperCase()
    const totalCount = rows.length

    const enriched: PaymentLogItem[] = rows.map((p, index) => {
        const staffObj = Array.isArray(p.staff) ? (p.staff[0] ?? null) : p.staff
        const memberObj = Array.isArray(p.members) ? (p.members[0] ?? null) : p.members
        const rawSub = p.subscriptions
        const subObj = Array.isArray(rawSub) ? (rawSub[0] ?? null) : rawSub
        const rawPlan = subObj?.membership_plans
        const planObj = Array.isArray(rawPlan) ? (rawPlan[0] ?? null) : rawPlan

        const seqNumber = totalCount - index
        const datePart = typeof p.created_at === 'string' ? p.created_at.slice(0, 10) : ''
        const ym = /^\d{4}-\d{2}-\d{2}$/.test(datePart) ? datePart.slice(0, 7).replace('-', '') : ''
        const receiptNumber = `${prefix}${ym ? `${ym}-` : ''}${String(seqNumber).padStart(3, '0')}`

        const paidNum = Number(p.amount_paid || 0)
        const planPrice = Number(planObj?.price ?? subObj?.total_amount ?? paidNum)
        const planName = planObj?.plan_name || (p.payment_type || 'Gym Payment').replace('_', ' ')
        const months = planObj?.duration_months ? ` (${planObj.duration_months} mo)` : ''

        const receipt: PostPaymentReceiptData = {
            gymName: receiptSettings?.gym_name || gym.name || 'Your Gym',
            logoUrl: receiptSettings?.logo_url ?? gym.logo_url ?? null,
            showLogo: receiptSettings?.show_logo ?? true,
            address: receiptSettings?.address || '',
            phone: receiptSettings?.phone || gym.phone || '',
            gstNumber: receiptSettings?.gst_number || null,
            footerNote: receiptSettings?.footer_note || 'Thank you for training with us!',
            receiptNumber,
            receiptDate: formatReceiptDate(p.created_at),
            paymentMode: (p.payment_method || 'CASH').toUpperCase(),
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

        return {
            ...p,
            staff: staffObj,
            members: memberObj,
            receipt,
        }
    })

    return { data: enriched, error: null }
}