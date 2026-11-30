'use server'

import { createClient } from "@/lib/supabase/server"
import { getAuthGymContext } from "@/lib/supabase/auth-context"
import { revalidatePath } from "next/cache"
import type { PostPaymentReceiptData } from "@/components/shared/PostPaymentDialog"
import {
    addDaysToIso,
    calculateSubscriptionDatesDDMMYYYY,
    formatIsoToDDMMYYYY,
    getLocalTodayIso,
} from "@/lib/dates"

export type DuplicateMemberMatch = {
    id: string
    full_name: string
    phone: string
    status: string | null
    created_at: string | null
    latestSubscription: {
        status: string | null
        end_date: string | null
    } | null
}

export type AddMemberResult =
    | {
        success: true
        memberId: string
        receipt: PostPaymentReceiptData | null
    }
    | {
        success: false
        duplicateWarning: true
        message: string
        matches: DuplicateMemberMatch[]
    }

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

function normalizeNameForMatch(name: string): string {
    return name.trim().replace(/\s+/g, ' ').toLowerCase()
}

function normalizePhoneForMatch(phone: string): string {
    const digitsOnly = phone.replace(/\D/g, '')
    if (!digitsOnly) return ''
    return digitsOnly.length > 10 ? digitsOnly.slice(-10) : digitsOnly
}

function formatReceiptNumber(prefix: string, seqNumber: number, todayIso: string) {
    const cleanPrefix = (prefix || 'RCP-').trim().toUpperCase()
    const [yyyy, mm] = todayIso.split('-')
    const padded = String(seqNumber).padStart(3, '0')
    return `${cleanPrefix}${yyyy}${mm}-${padded}`
}

function getImageExtension(file: File): string {
    if (file.type === 'image/png') return 'png'
    if (file.type === 'image/webp') return 'webp'
    if (file.type === 'image/jpeg' || file.type === 'image/jpg') return 'jpg'
    const ext = file.name.split('.').pop()?.toLowerCase()
    return ext && ext !== file.name.toLowerCase() ? ext : 'jpg'
}

async function requireAuthedGymContext() {
    const { supabase, user, gym } = await getAuthGymContext()
    if (!user) throw new Error("Unauthorized")
    if (!gym) throw new Error("Gym not found")
    return { supabase, user, gym }
}

async function uploadMemberAvatar(
    supabase: SupabaseServerClient,
    gymId: string,
    avatarFile: File | null
): Promise<string | null> {
    if (!avatarFile || avatarFile.size <= 0 || avatarFile.name === 'undefined') {
        return null
    }

    const fileExt = getImageExtension(avatarFile)
    const fileName = `${gymId}/${Date.now()}.${fileExt}`
    const arrayBuffer = await avatarFile.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    const { data: uploadData, error: uploadError } = await supabase
        .storage
        .from('member-photos')
        .upload(fileName, buffer, {
            contentType: avatarFile.type || 'image/jpeg',
            cacheControl: '3600',
            upsert: true,
        })

    if (uploadError) {
        console.error("Error uploading avatar:", uploadError)
        return null
    }

    if (!uploadData) return null

    const { data: publicUrlData } = supabase
        .storage
        .from('member-photos')
        .getPublicUrl(uploadData.path)

    return publicUrlData.publicUrl
}

export async function addMember(formData: FormData): Promise<AddMemberResult> {
    const { supabase, gym: gymRow } = await requireAuthedGymContext()

    const plan_id = formData.get('plan_id') as string
    const full_name = (formData.get('full_name') as string)?.trim().replace(/\s+/g, ' ')
    const phone = (formData.get('phone') as string)?.trim()
    const email = (formData.get('email') as string)?.trim() || null
    const gender = formData.get('gender') as string
    const start_date_str = formData.get('start_date') as string
    const avatarFile = formData.get('avatar_file') as File | null
    const discount = Number(formData.get('discount') || 0)
    const amountPaid = Number(formData.get('amount_paid') || 0)
    const paymentMethod = ((formData.get('payment_method') as string) || 'cash').toLowerCase()
    const confirmDuplicate = formData.get('confirm_duplicate') === 'true'

    if (!plan_id || !full_name || !phone) {
        throw new Error("Required fields missing")
    }

    const normalizedTargetName = normalizeNameForMatch(full_name)
    const normalizedTargetPhone = normalizePhoneForMatch(phone)
    const phoneSearchPattern = normalizedTargetPhone ? `%${normalizedTargetPhone}` : phone

    // Run plan lookup and duplicate candidate lookup in parallel
    const [planResult, candidateResult] = await Promise.all([
        supabase
            .from('membership_plans')
            .select('id, plan_name, price, duration_months')
            .eq('id', plan_id)
            .single(),
        !confirmDuplicate && normalizedTargetName && normalizedTargetPhone
            ? supabase
                .from('members')
                .select('id, full_name, phone, status, created_at')
                .eq('gym_id', gymRow.id)
                .ilike('phone', phoneSearchPattern)
            : Promise.resolve({ data: [], error: null }),
    ])

    const { data: plan, error: planError } = planResult
    if (planError || !plan) {
        throw new Error(planError?.message || "Plan not found")
    }

    // Warn only when BOTH normalized name and normalized phone match within the same gym
    if (!confirmDuplicate && !candidateResult.error && candidateResult.data?.length) {
        const matchedMembers = candidateResult.data.filter((m) => {
            const sameName = normalizeNameForMatch(m.full_name || '') === normalizedTargetName
            const samePhone = normalizePhoneForMatch(m.phone || '') === normalizedTargetPhone
            return sameName && samePhone
        })

        if (matchedMembers.length > 0) {
            const matchedIds = matchedMembers.map((m) => m.id)
            const { data: subs } = await supabase
                .from('subscriptions')
                .select('member_id, status, end_date, created_at')
                .eq('gym_id', gymRow.id)
                .in('member_id', matchedIds)
                .order('created_at', { ascending: false })

            const latestSubByMember = new Map<string, { status: string | null; end_date: string | null }>()
            for (const sub of subs || []) {
                if (!latestSubByMember.has(sub.member_id)) {
                    latestSubByMember.set(sub.member_id, {
                        status: sub.status ?? null,
                        end_date: sub.end_date ?? null,
                    })
                }
            }

            const matches: DuplicateMemberMatch[] = matchedMembers.map((m) => ({
                id: m.id,
                full_name: m.full_name,
                phone: m.phone,
                status: m.status ?? null,
                created_at: m.created_at ?? null,
                latestSubscription: latestSubByMember.get(m.id) ?? null,
            }))

            return {
                success: false,
                duplicateWarning: true,
                message: `A member with the name "${full_name}" and phone "${phone}" already exists in this gym.`,
                matches,
            }
        }
    }

    const todayIso = getLocalTodayIso()
    const rawStartInput = start_date_str?.trim() ? start_date_str.trim() : todayIso
    const durationMonths = Number(plan.duration_months || 1)

    const {
        startIso,
        endDateIso,
        endDateDDMMYYYY,
    } = calculateSubscriptionDatesDDMMYYYY(rawStartInput, durationMonths)

    // Upload avatar + fetch receipt settings in parallel
    const [photo_url, receiptSettingsResult] = await Promise.all([
        uploadMemberAvatar(supabase, gymRow.id, avatarFile),
        Boolean(gymRow.is_onboarded)
            ? supabase.from('receipt_settings').select('*').eq('gym_id', gymRow.id).maybeSingle()
            : Promise.resolve({ data: null }),
    ])

    const planPrice = Math.max(0, Number(plan.price || 0))
    const finalTotal = Math.max(0, planPrice - discount)
    const dueAmount = Math.max(0, finalTotal - amountPaid)

    let paymentStatus = 'paid'
    if (dueAmount > 0 && amountPaid > 0) {
        paymentStatus = 'partial'
    } else if (dueAmount > 0 && amountPaid === 0) {
        paymentStatus = 'unpaid'
    }

    // Insert Member
    const { data: member, error: memberError } = await supabase
        .from('members')
        .insert({
            gym_id: gymRow.id,
            full_name,
            phone,
            email,
            gender,
            photo_url,
            status: 'active',
        })
        .select('id')
        .single()

    if (memberError || !member) {
        console.error("Error adding member:", memberError)
        throw new Error("Failed to create member")
    }

    // Insert Subscription
    const { data: subscription, error: subError } = await supabase
        .from('subscriptions')
        .insert({
            gym_id: gymRow.id,
            member_id: member.id,
            plan_id: plan.id,
            start_date: startIso,
            end_date: endDateIso,
            total_amount: finalTotal,
            amount_paid: amountPaid,
            discount: discount,
            due_amount: dueAmount,
            payment_status: paymentStatus,
            payment_method: paymentMethod,
            status: 'active',
        })
        .select('id')
        .single()

    if (subError || !subscription) {
        console.error("Error creating subscription:", subError)
        await supabase.from('members').delete().eq('id', member.id).eq('gym_id', gymRow.id)
        throw new Error("Failed to create subscription")
    }

    let createdPaymentId: string | null = null

    if (amountPaid > 0) {
        const { data: paymentRow, error: paymentError } = await supabase
            .from('payments')
            .insert({
                gym_id: gymRow.id,
                member_id: member.id,
                subscription_id: subscription.id,
                amount_paid: amountPaid,
                payment_type: 'registration',
                payment_method: paymentMethod,
            })
            .select('id')
            .single()

        if (paymentError) {
            console.error("Payment Log Error:", paymentError)
        } else {
            createdPaymentId = paymentRow?.id || null
        }
    }

    let receipt: PostPaymentReceiptData | null = null

    if (Boolean(gymRow.is_onboarded)) {
        const receiptSettings = receiptSettingsResult.data
        const paymentCountRes = createdPaymentId
            ? await supabase.from('payments').select('id', { count: 'estimated', head: true }).eq('gym_id', gymRow.id)
            : { count: 1 }

        const seq = paymentCountRes.count || 1
        const prefix = receiptSettings?.receipt_prefix || `RCP-${gymRow.id}-`
        const receiptNumber = createdPaymentId
            ? formatReceiptNumber(prefix, seq, todayIso)
            : `${prefix.trim().toUpperCase()}DRAFT`

        receipt = {
            gymName: receiptSettings?.gym_name || gymRow.name || 'Your Gym',
            logoUrl: receiptSettings?.logo_url ?? gymRow.logo_url ?? null,
            showLogo: receiptSettings?.show_logo ?? true,
            address: receiptSettings?.address || '',
            phone: receiptSettings?.phone || gymRow.phone || '',
            gstNumber: receiptSettings?.gst_number || null,
            footerNote: receiptSettings?.footer_note || 'Thank you for training with us',
            receiptNumber,
            receiptDate: formatIsoToDDMMYYYY(todayIso),
            paymentMode: paymentMethod.toUpperCase(),
            validUntil: endDateDDMMYYYY,
            memberName: full_name,
            memberPhone: phone,
            memberEmail: email || undefined,
            items: [
                {
                    qty: 1,
                    description: `${plan.plan_name} (${plan.duration_months} mo)`,
                    unitCost: planPrice,
                    amount: planPrice,
                },
            ],
            subtotalAmount: planPrice,
            discountAmount: discount,
            totalAmount: amountPaid,
            dueAmount,
        }
    }

    revalidatePath('/dashboard/members')

    return {
        success: true,
        memberId: member.id,
        receipt,
    }
}

export async function getMembers() {
    try {
        const { supabase, gym } = await requireAuthedGymContext()

        const { data: members, error } = await supabase
            .from('members')
            .select(`
                id,
                full_name,
                phone,
                email,
                gender,
                photo_url,
                status,
                created_at,
                subscriptions (
                    id,
                    start_date,
                    end_date,
                    total_amount,
                    amount_paid,
                    due_amount,
                    payment_status,
                    status,
                    created_at,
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
            return { data: [], error: error.message }
        }

        type Subscription = {
            created_at?: string | null
            start_date?: string | null
        }

        type Member = {
            id: string
            full_name: string
            phone: string
            email?: string
            gender?: string
            photo_url?: string
            status?: string
            created_at?: string | null
            subscriptions?: Subscription[]
        }

        const getSubTime = (sub: Subscription) => new Date(sub.created_at || sub.start_date || 0).getTime()

        const sortedMembers = (members || []).map((member: Member) => {
            const subscriptions = member.subscriptions ? [...member.subscriptions] : []
            subscriptions.sort((a: Subscription, b: Subscription) => getSubTime(b) - getSubTime(a))
            return { ...member, subscriptions }
        })

        return { data: sortedMembers, error: null }
    } catch (err: unknown) {
        return { data: [], error: (err instanceof Error ? err.message : "Gym not found") }
    }
}

export async function deleteMembers(memberId: string) {
    const { supabase, gym } = await requireAuthedGymContext()
    const gymId = gym.id

    // Fetch member photo_url and verify gym ownership
    const { data: member } = await supabase
        .from('members')
        .select('photo_url, gym_id')
        .eq('id', memberId)
        .eq('gym_id', gymId)
        .single()

    if (!member) {
        throw new Error("Member not found")
    }

    const storagePath =
        member.photo_url && member.photo_url.includes('/member-photos/')
            ? member.photo_url.split('/member-photos/')[1]?.split('?')[0]
            : null

    // Remove avatar from storage if present (subscriptions, payments, attendance, health logs cascade automatically)
    if (storagePath) {
        await supabase.storage.from('member-photos').remove([storagePath])
    }

    // Delete member (cascades related subscriptions, payments, attendance, and health logs)
    const { error: memberError } = await supabase
        .from('members')
        .delete()
        .eq('id', memberId)
        .eq('gym_id', gymId)

    if (memberError) throw new Error("Failed to delete member")

    revalidatePath('/dashboard/members')
}

export async function renewMemberSubscription(formData: FormData) {
    const { supabase, gym: gymRow } = await requireAuthedGymContext()

    const memberId = formData.get('member_id') as string
    const planId = formData.get('plan_id') as string
    const startDate = formData.get('start_date') as string
    const durationMonths = Number(formData.get('duration_months') || 1)
    const totalAmount = Number(formData.get('total_amount'))
    const discount = Number(formData.get('discount') || 0)
    const amountPaid = Number(formData.get('amount_paid'))
    const paymentMethod = (formData.get('payment_method') as string || 'upi').toLowerCase()

    const finalPlanPrice = Math.max(0, totalAmount - discount)
    const dueAmount = Math.max(0, finalPlanPrice - amountPaid)

    let paymentStatus = 'paid'
    if (dueAmount > 0 && amountPaid > 0) {
        paymentStatus = 'partial'
    } else if (dueAmount > 0 && amountPaid === 0) {
        paymentStatus = 'unpaid'
    }

    // Fetch latestSub, member, plan, and receiptSettings in parallel
    const [{ data: latestSub }, { data: member }, { data: plan }, receiptSettingsRes] = await Promise.all([
        supabase
            .from('subscriptions')
            .select('end_date')
            .eq('member_id', memberId)
            .order('end_date', { ascending: false })
            .limit(1)
            .maybeSingle(),
        supabase
            .from('members')
            .select('full_name, phone, email')
            .eq('id', memberId)
            .single(),
        supabase
            .from('membership_plans')
            .select('plan_name, price, duration_months')
            .eq('id', planId)
            .single(),
        Boolean(gymRow.is_onboarded)
            ? supabase.from('receipt_settings').select('*').eq('gym_id', gymRow.id).maybeSingle()
            : Promise.resolve({ data: null }),
    ])

    const todayIso = getLocalTodayIso()

    let effectiveStartDate = startDate ? startDate.slice(0, 10) : todayIso
    if (latestSub?.end_date) {
        const currentEndDate = latestSub.end_date.slice(0, 10)
        if (currentEndDate >= todayIso) {
            effectiveStartDate = addDaysToIso(currentEndDate, 1)
        }
    }

    const effectiveMonths = Number(plan?.duration_months || durationMonths || 1)
    const {
        startIso,
        endDateIso: endDate,
        endDateDDMMYYYY,
    } = calculateSubscriptionDatesDDMMYYYY(effectiveStartDate, effectiveMonths)

    // Expire old active sub and insert new sub
    await supabase
        .from('subscriptions')
        .update({ status: 'expired' })
        .eq('member_id', memberId)
        .eq('gym_id', gymRow.id)
        .eq('status', 'active')

    const { data: subscription, error: subError } = await supabase
        .from('subscriptions')
        .insert({
            gym_id: gymRow.id,
            member_id: memberId,
            plan_id: planId,
            start_date: startIso,
            end_date: endDate,
            total_amount: finalPlanPrice,
            amount_paid: amountPaid,
            due_amount: dueAmount,
            discount,
            payment_status: paymentStatus,
            payment_method: paymentMethod,
            status: 'active',
        })
        .select("id")
        .single()

    if (subError || !subscription) throw new Error("Failed to renew subscription")

    let createdPaymentId: string | null = null

    if (amountPaid > 0) {
        const { data: paymentRow, error: paymentError } = await supabase
            .from('payments')
            .insert({
                gym_id: gymRow.id,
                member_id: memberId,
                subscription_id: subscription.id,
                amount_paid: amountPaid,
                payment_type: 'renewal',
                payment_method: paymentMethod,
            })
            .select('id')
            .single()

        if (!paymentError) {
            createdPaymentId = paymentRow?.id || null
        }
    }

    let receipt: PostPaymentReceiptData | null = null

    if (Boolean(gymRow.is_onboarded)) {
        const receiptSettings = receiptSettingsRes.data
        const paymentsCountRes = createdPaymentId
            ? await supabase.from('payments').select('id', { count: 'estimated', head: true }).eq('gym_id', gymRow.id)
            : { count: 1 }

        const seq = paymentsCountRes.count || 1
        const prefix = (receiptSettings?.receipt_prefix || 'RCP-').trim().toUpperCase()
        const receiptNumber = createdPaymentId
            ? formatReceiptNumber(prefix, seq, todayIso)
            : `${prefix}DRAFT`

        const planName = plan?.plan_name || 'Membership Renewal'
        const rate = Number(plan?.price ?? totalAmount)

        receipt = {
            gymName: receiptSettings?.gym_name || gymRow.name || 'Your Gym',
            logoUrl: receiptSettings?.logo_url ?? gymRow.logo_url ?? null,
            showLogo: receiptSettings?.show_logo ?? true,
            address: receiptSettings?.address || '',
            phone: receiptSettings?.phone || gymRow.phone || '',
            gstNumber: receiptSettings?.gst_number || null,
            footerNote: receiptSettings?.footer_note || 'Thank you for training with us',
            receiptNumber,
            receiptDate: formatIsoToDDMMYYYY(todayIso),
            paymentMode: paymentMethod.toUpperCase(),
            validUntil: endDateDDMMYYYY,
            memberName: member?.full_name || 'Member',
            memberPhone: member?.phone || undefined,
            memberEmail: member?.email || undefined,
            items: [
                {
                    qty: 1,
                    description: `${planName} (${effectiveMonths} mo - Renewal)`,
                    unitCost: rate,
                    amount: rate,
                },
            ],
            subtotalAmount: rate,
            discountAmount: discount,
            totalAmount: amountPaid,
            dueAmount,
        }
    }

    revalidatePath('/dashboard/members')

    return { success: true, receipt }
}

export async function clearMemberDue(formData: FormData) {
    const { supabase, gym: gymRow } = await requireAuthedGymContext()

    const subscriptionId = formData.get('subscription_id') as string
    const memberId = formData.get('member_id') as string
    const amountPaying = Number(formData.get('amount_paid') || 0)
    const paymentMethod = ((formData.get('payment_method') as string) || 'upi').toLowerCase()

    // Fetch subscription, member, and receiptSettings in parallel
    const [{ data: sub }, { data: member }, receiptSettingsRes] = await Promise.all([
        supabase
            .from('subscriptions')
            .select('id, end_date, due_amount, amount_paid, membership_plans(plan_name)')
            .eq('id', subscriptionId)
            .single(),
        supabase
            .from('members')
            .select('full_name, phone, email')
            .eq('id', memberId)
            .single(),
        Boolean(gymRow.is_onboarded)
            ? supabase.from('receipt_settings').select('*').eq('gym_id', gymRow.id).maybeSingle()
            : Promise.resolve({ data: null }),
    ])

    if (!sub) throw new Error("Subscription not found")

    const currentDue = Number(sub.due_amount || 0)
    const currentPaid = Number(sub.amount_paid || 0)

    const payAmount = amountPaying > 0 ? amountPaying : currentDue
    const newDue = Math.max(0, currentDue - payAmount)
    const newPaid = currentPaid + payAmount
    const newPaymentStatus = newDue === 0 ? 'paid' : 'partial'

    await supabase
        .from('subscriptions')
        .update({
            due_amount: newDue,
            amount_paid: newPaid,
            payment_status: newPaymentStatus,
            payment_method: paymentMethod,
        })
        .eq('id', subscriptionId)

    let createdPaymentId: string | null = null

    if (payAmount > 0) {
        const { data: paymentRow, error: paymentError } = await supabase
            .from('payments')
            .insert({
                gym_id: gymRow.id,
                member_id: memberId,
                subscription_id: subscriptionId,
                amount_paid: payAmount,
                payment_type: 'due_clear',
                payment_method: paymentMethod,
            })
            .select('id')
            .single()

        if (!paymentError) {
            createdPaymentId = paymentRow?.id || null
        }
    }

    const todayIso = getLocalTodayIso()
    let receipt: PostPaymentReceiptData | null = null

    if (Boolean(gymRow.is_onboarded)) {
        const receiptSettings = receiptSettingsRes.data
        const paymentsCountRes = createdPaymentId
            ? await supabase.from('payments').select('id', { count: 'estimated', head: true }).eq('gym_id', gymRow.id)
            : { count: 1 }

        const seq = paymentsCountRes.count || 1
        const prefix = (receiptSettings?.receipt_prefix || 'RCP-').trim().toUpperCase()
        const receiptNumber = createdPaymentId
            ? formatReceiptNumber(prefix, seq, todayIso)
            : `${prefix}DRAFT`

        const rawPlan = sub.membership_plans
        const planObj = Array.isArray(rawPlan) ? rawPlan[0] : rawPlan
        const planName = planObj?.plan_name || 'Pending Due Settlement'

        receipt = {
            gymName: receiptSettings?.gym_name || gymRow.name || 'Your Gym',
            logoUrl: receiptSettings?.logo_url ?? gymRow.logo_url ?? null,
            showLogo: receiptSettings?.show_logo ?? true,
            address: receiptSettings?.address || '',
            phone: receiptSettings?.phone || gymRow.phone || '',
            gstNumber: receiptSettings?.gst_number || null,
            footerNote: receiptSettings?.footer_note || 'Thank you for training with us',
            receiptNumber,
            receiptDate: formatIsoToDDMMYYYY(todayIso),
            paymentMode: paymentMethod.toUpperCase(),
            validUntil: sub.end_date ? formatIsoToDDMMYYYY(sub.end_date) : undefined,
            memberName: member?.full_name || 'Member',
            memberPhone: member?.phone || undefined,
            memberEmail: member?.email || undefined,
            items: [
                {
                    qty: 1,
                    description: `${planName} (Due Settlement)`,
                    unitCost: payAmount,
                    amount: payAmount,
                },
            ],
            subtotalAmount: payAmount,
            discountAmount: 0,
            totalAmount: payAmount,
            dueAmount: newDue,
        }
    }

    revalidatePath('/dashboard/members')
    return { success: true, receipt }
}

export async function updateMember(memberId: string, formData: FormData) {
    const { supabase, gym: gymRow } = await requireAuthedGymContext()

    const fullName = formData.get('full_name') as string
    const phone = formData.get('phone') as string

    const { error } = await supabase
        .from('members')
        .update({ full_name: fullName, phone: phone })
        .eq('id', memberId)
        .eq('gym_id', gymRow.id)

    if (error) throw new Error(error.message)

    revalidatePath('/dashboard/members')
}