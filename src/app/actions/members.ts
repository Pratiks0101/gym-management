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

function extractAvatarStoragePath(photoUrl: string | null | undefined): string | null {
    if (!photoUrl || !photoUrl.includes('/member-photos/')) return null
    return photoUrl.split('/member-photos/')[1]?.split('?')[0] || null
}

async function requireAuthedGymContext() {
    const { supabase, user, gym, role, staffId } = await getAuthGymContext()
    if (!user) throw new Error("Unauthorized")
    if (!gym || !role) throw new Error("Gym or role not found")
    return { supabase, user, gym, role, staffId }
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

function revalidateMemberOnly() {
    revalidatePath('/dashboard/members')
}

function revalidateMemberAndDashboard() {
    revalidatePath('/dashboard')
    revalidatePath('/dashboard/members')
}

function revalidateAllBillingViews() {
    revalidatePath('/dashboard/')
    revalidatePath('/dashboard/members')
    revalidatePath('/dashboard/payments')
}

export async function addMember(formData: FormData): Promise<AddMemberResult> {
    const { supabase, gym: gymRow, role, staffId } = await requireAuthedGymContext()

    const plan_id = String(formData.get('plan_id') || '').trim()
    const full_name = String(formData.get('full_name') || '').trim().replace(/\s+/g, ' ')
    const phone = String(formData.get('phone') || '').trim()
    const email = String(formData.get('email') || '').trim() || null
    const gender = String(formData.get('gender') || 'male')
    const start_date_str = String(formData.get('start_date') || '')
    const avatarFile = formData.get('avatar_file') as File | null
    const discount = Math.max(0, Number(formData.get('discount') || 0))
    const amountPaid = Math.max(0, Number(formData.get('amount_paid') || 0))
    const paymentMethod = (String(formData.get('payment_method') || 'cash')).toLowerCase()
    const confirmDuplicate = formData.get('confirm_duplicate') === 'true'

    if (!plan_id || !full_name || !phone) {
        throw new Error("Required fields missing")
    }

    const normalizedTargetName = normalizeNameForMatch(full_name)
    const normalizedTargetPhone = normalizePhoneForMatch(phone)

    // Parallel plan lookup + duplicate phone check
    const [planResult, candidateResult] = await Promise.all([
        supabase
            .from('membership_plans')
            .select('id, plan_name, price, duration_months')
            .eq('id', plan_id)
            .eq('gym_id', gymRow.id)
            .single(),
        !confirmDuplicate && normalizedTargetPhone
            ? supabase
                .from('members')
                .select('id, full_name, phone, status, created_at')
                .eq('gym_id', gymRow.id)
                .eq('phone', phone)
            : Promise.resolve({ data: [], error: null }),
    ])

    const { data: plan, error: planError } = planResult
    if (planError || !plan) {
        throw new Error(planError?.message || "Plan not found")
    }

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
    const rawStartInput = start_date_str.trim() ? start_date_str.trim() : todayIso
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
        const avatarPath = extractAvatarStoragePath(photo_url)
        if (avatarPath) {
            await supabase.storage.from('member-photos').remove([avatarPath])
        }
        throw new Error("Failed to create member")
    }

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
            discount,
            due_amount: dueAmount,
            payment_status: paymentStatus,
            payment_method: paymentMethod,
            status: 'active',
        })
        .select('id')
        .single()

    if (subError || !subscription) {
        console.error("Error creating subscription:", subError)
        const avatarPath = extractAvatarStoragePath(photo_url)
        await Promise.all([
            supabase.from('members').delete().eq('id', member.id).eq('gym_id', gymRow.id),
            avatarPath ? supabase.storage.from('member-photos').remove([avatarPath]) : Promise.resolve(),
        ])
        throw new Error("Failed to create subscription")
    }

    let createdPaymentId: string | null = null
    const collectedByStaffId = role === 'trainer' ? staffId : null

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
                collected_by_staff_id: collectedByStaffId,
            })
            .select('id')
            .single()

        if (paymentError || !paymentRow) {
            console.error("Registration Payment Log Error:", paymentError)
            throw new Error(paymentError?.message || "Failed to log registration payment")
        }
            createdPaymentId = paymentRow.id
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

    revalidateMemberAndDashboard()

    return {
        success: true,
        memberId: member.id,
        receipt,
    }
}

export async function getMembers() {
    try {
        const { supabase, gym, role } = await requireAuthedGymContext()
        const isOwner = role === 'owner'

        const { data: members, error } = await supabase
            .from('members')
            .select(isOwner ? `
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
                    membership_plans (plan_name, price, duration_months)
                )
            ` : `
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
                    status,
                    created_at,
                    membership_plans (plan_name, duration_months)
                )
            `)
            .eq('gym_id', gym.id)
            .order('created_at', { ascending: false })

        if (error) {
            console.error('[getMembers query error]:', error)
            return { data: [], error: error.message }
        }

        type Subscription = {
            created_at?: string | null
            start_date?: string | null
        }

        const getSubTime = (sub: Subscription) => new Date(sub.created_at || sub.start_date || 0).getTime()

        const sortedMembers = (members || []).map((member) => {
            const subscriptions = member.subscriptions ? [...member.subscriptions] : []
            subscriptions.sort((a: Subscription, b: Subscription) => getSubTime(b) - getSubTime(a))
            return { ...member, subscriptions }
        })

        return { data: sortedMembers, error: null }
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Gym not found"
        console.error('[getMembers catch error]:', message)
        return { data: [], error: message }
    }
}

export async function deleteMembers(memberId: string) {
    const { supabase, gym, role } = await requireAuthedGymContext()
    if (role !== 'owner') {
        throw new Error("Only gym owners can delete members")
    }
    const gymId = gym.id

    const { data: member } = await supabase
        .from('members')
        .select('photo_url, gym_id')
        .eq('id', memberId)
        .eq('gym_id', gymId)
        .single()

    if (!member) {
        throw new Error("Member not found")
    }

    const storagePath = extractAvatarStoragePath(member.photo_url)
    if (storagePath) {
        await supabase.storage.from('member-photos').remove([storagePath])
    }

    const { error: memberError } = await supabase
        .from('members')
        .delete()
        .eq('id', memberId)
        .eq('gym_id', gymId)

    if (memberError) throw new Error("Failed to delete member")

    revalidateMemberAndDashboard()
}

export async function renewMemberSubscription(formData: FormData) {
    const { supabase, gym: gymRow, role, staffId } = await requireAuthedGymContext()

    const memberId = String(formData.get('member_id') || '')
    const planId = String(formData.get('plan_id') || '')
    const startDate = String(formData.get('start_date') || '')
    const durationMonths = Number(formData.get('duration_months') || 1)
    const totalAmount = Math.max(0, Number(formData.get('total_amount') || 0))
    const discount = Math.max(0, Number(formData.get('discount') || 0))
    const amountPaid = Math.max(0, Number(formData.get('amount_paid') || 0))
    const paymentMethod = (String(formData.get('payment_method') || 'upi')).toLowerCase()

    const finalPlanPrice = Math.max(0, totalAmount - discount)
    const dueAmount = Math.max(0, finalPlanPrice - amountPaid)

    let paymentStatus = 'paid'
    if (dueAmount > 0 && amountPaid > 0) {
        paymentStatus = 'partial'
    } else if (dueAmount > 0 && amountPaid === 0) {
        paymentStatus = 'unpaid'
    }

    const [{ data: latestSub }, { data: member }, { data: plan }, receiptSettingsRes] = await Promise.all([
        supabase
            .from('subscriptions')
            .select('end_date')
            .eq('member_id', memberId)
            .eq('gym_id', gymRow.id)
            .order('end_date', { ascending: false })
            .limit(1)
            .maybeSingle(),
        supabase
            .from('members')
            .select('full_name, phone, email')
            .eq('id', memberId)
            .eq('gym_id', gymRow.id)
            .single(),
        supabase
            .from('membership_plans')
            .select('plan_name, price, duration_months')
            .eq('id', planId)
            .eq('gym_id', gymRow.id)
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

    await supabase
        .from('subscriptions')
        .update({ status: 'expired' })
        .eq('member_id', memberId)
        .eq('gym_id', gymRow.id)
        .eq('status', 'active')

    const { data: previousActiveSubs } = await supabase
        .from('subscriptions')
        .select('id')
        .eq('member_id', memberId)
        .eq('gym_id', gymRow.id)
        .eq('status', 'active')

    const previousActiveSubIds = (previousActiveSubs || []).map(s => s.id)

    if (previousActiveSubIds.length > 0) {
        await supabase
            .from('subscriptions')
            .update({ status: 'expired' })
            .in('id', previousActiveSubIds)
            .eq('gym_id', gymRow.id)
    }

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

    if (subError || !subscription) {
        if (previousActiveSubIds.length > 0) {
            await supabase
                .from('subscriptions')
                .update({ status: 'active' })
                .in('id', previousActiveSubIds)
                .eq('gym_id', gymRow.id)
        }
        throw new Error("Failed to renew subscription")
    }

    let createdPaymentId: string | null = null
    const collectedByStaffId = role === 'trainer' ? staffId : null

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
                collected_by_staff_id: collectedByStaffId,
            })
            .select('id')
            .single()

        if (paymentError || !paymentRow) {
            const { error: deleteSubError } = await supabase
                .from('subscriptions')
                .delete()
                .eq('id', subscription.id)
                .eq('gym_id', gymRow.id)

            if (deleteSubError) {
                console.error("Failed to rollback new subsctiption:", deleteSubError)
            }

            if (previousActiveSubIds.length > 0) {
                const { error: restoreSubError } = await supabase
                    .from('subscriptions')
                    .update({ status: 'active' })
                    .in('id', previousActiveSubIds)
                    .eq('gym_id', gymRow.id)
                if (restoreSubError) {
                    console.error("Failed to restore previous active subscriptions:", restoreSubError)
                }
            }

            console.error("Renewal Payment Log Error:", paymentError)
            throw new Error(paymentError?.message || "Failed to log renewal payment")
        }
        createdPaymentId = paymentRow?.id || null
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

    revalidateAllBillingViews()

    return { success: true, receipt }
}

export async function clearMemberDue(formData: FormData) {
    const { supabase, gym: gymRow, role, staffId } = await requireAuthedGymContext()

    const subscriptionId = String(formData.get('subscription_id') || '')
    const memberId = String(formData.get('member_id') || '')
    const amountPaying = Math.max(0, Number(formData.get('amount_paid') || 0))
    const paymentMethod = (String(formData.get('payment_method') || 'upi')).toLowerCase()

    const [{ data: sub }, { data: member }, receiptSettingsRes] = await Promise.all([
        supabase
            .from('subscriptions')
            .select('id, end_date, due_amount, amount_paid, membership_plans(plan_name)')
            .eq('id', subscriptionId)
            .eq('gym_id', gymRow.id)
            .single(),
        supabase
            .from('members')
            .select('full_name, phone, email')
            .eq('id', memberId)
            .eq('gym_id', gymRow.id)
            .single(),
        Boolean(gymRow.is_onboarded)
            ? supabase.from('receipt_settings').select('*').eq('gym_id', gymRow.id).maybeSingle()
            : Promise.resolve({ data: null }),
    ])

    if (!sub) throw new Error("Subscription not found")

    const currentDue = Number(sub.due_amount || 0)
    const currentPaid = Number(sub.amount_paid || 0)

    const payAmount = amountPaying > 0 ? Math.min(amountPaying, currentDue) : currentDue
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
        .eq('gym_id', gymRow.id)

    let createdPaymentId: string | null = null
    const collectedByStaffId = role === 'trainer' ? staffId : null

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
                collected_by_staff_id: collectedByStaffId,
            })
            .select('id')
            .single()

        if (paymentError || !paymentRow) {
            console.error("Due Clearance Payment Log Error:", paymentError)
            throw new Error(paymentError?.message || "Failed to log due clearance payment")
        }
        createdPaymentId = paymentRow?.id || null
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
            validUntil: sub.end_date ? formatIsoToDDMMYYYY(sub.end_date.slice(0, 10)) : undefined,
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

    revalidateAllBillingViews()
    return { success: true, receipt }
}

export async function updateMember(memberId: string, formData: FormData) {
    const { supabase, gym: gymRow } = await requireAuthedGymContext()

    const fullName = String(formData.get('full_name') || '').trim()
    const phone = String(formData.get('phone') || '').trim()

    const { error } = await supabase
        .from('members')
        .update({ full_name: fullName, phone })
        .eq('id', memberId)
        .eq('gym_id', gymRow.id)

    if (error) throw new Error(error.message)

    revalidateMemberOnly()
}