'use server'

import { createClient } from "@/lib/supabase/server";
import type { PostPaymentReceiptData } from "@/components/shared/PostPaymentDialog";

export type PaymentLogItem = {
    id: string | number
    created_at: string
    amount_paid: number | string | null
    payment_method?: string | null
    payment_type?: string | null
    members?: {
        full_name?: string | null
        phone?: string | null
        email?: string | null
    } | null
    receipt?: PostPaymentReceiptData | null
}

function formatDisplayDate(isoOrDate: string | Date) {
    const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate
    if (Number.isNaN(d.getTime())) return ''
    return d.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
    })
}

export async function getPaymentLogs(): Promise<{ data: PaymentLogItem[], error: string | null }> {
    const supabase = await createClient()

    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return { data: [], error: "Unauthorized" }

    const { data: gym, error: gymError } = await supabase
        .from('gyms')
        .select('*')
        .eq('owner_id', user.id)
        .single()
    
    if (gymError || !gym) return { data: [], error: "Gym not found" }

    const { data: payments, error } = await supabase
        .from('payments')
        .select(`
            id,
            amount_paid,
            payment_type,
            payment_method,
            created_at,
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
    
    if (error) {
        console.error('[Fetch Payments Error]:', error)
        return { data: [], error: error.message }
    }

    const rows = payments || []
    const isGymOnboarded = Boolean(gym.is_onboarded)

    if(!isGymOnboarded) {
        return {
            data: rows.map((p) => ({
                ...p,
                members: Array.isArray(p.members) ? (p.members[0] ?? null) : p.members,
                receipt: null,
            })),
            error: null,
        }
    }

    const { data: receiptSettings } = await supabase
        .from('receipt_settings')
        .select('*')
        .eq('gym_id', gym.id)
        .maybeSingle()
        
    const prefix = (receiptSettings?.receipt_prefix || 'RCP-').trim().toUpperCase()
    const totalCount = rows.length

    // Rows are ordered newest-first; assign sequential numbers in chronological order
    const enriched: PaymentLogItem[] = rows.map((p, index) => {
        const memberObj = Array.isArray(p.members) ? (p.members[0] ?? null) : p.members
        const rawSub = p.subscriptions
        const subObj = Array.isArray(rawSub) ? (rawSub[0] ?? null) : rawSub
        const rawPlan = subObj?.membership_plans
        const planObj = Array.isArray(rawPlan) ? (rawPlan[0] ?? null) : rawPlan
        
        const seqNumber = totalCount - index
        const createdDate = new Date(p.created_at)
        const ym = Number.isNaN(createdDate.getTime())
            ? ''
            : `${createdDate.getFullYear()}${String(createdDate.getMonth() + 1).padStart(2, '0')}`
        const receiptNumber = `${prefix}${ym ? `${ym}-` : ''}${String(seqNumber).padStart(3, '0')}`

        const paidNum = Number(p.amount_paid || 0)
        const planPrice = Number(planObj?.price ?? subObj?.total_amount ?? paidNum)
        const planName = planObj?.plan_name || (p.payment_type || 'Gym Payment').replace('_', ' ')
        const months = planObj?.duration_months ? ` (${planObj.duration_months} mo)` : ''

        const receipt: PostPaymentReceiptData = {
            gymName: receiptSettings?.gym_name || gym.name || gym.gym_name || 'Your Gym',
            logoUrl: receiptSettings?.logo_url ?? gym.logo_url ?? null,
            showLogo: receiptSettings?.show_logo ?? true,
            address: receiptSettings?.address || gym.address || '',
            phone: receiptSettings?.phone || gym.phone || '',
            gstNumber: receiptSettings?.gst_number || null,
            footerNote: receiptSettings?.footer_note || 'Thank you for training with us!',
            receiptNumber,
            receiptDate: formatDisplayDate(p.created_at),
            paymentMode: (p.payment_method || 'CASH').toUpperCase(),
            validUntil: subObj?.end_date ? formatDisplayDate(subObj.end_date) : undefined,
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
            members: memberObj,
            receipt,
        }
    })

    return { data: enriched || [], error: null }
}