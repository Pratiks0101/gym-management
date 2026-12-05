'use server'

import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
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

async function getNextReceiptSequence(
    gymId: string,
    todayIso: string
): Promise<number> {
    const adminSupabase = createAdminClient()
    const [yyyy, mm] = todayIso.split('-')
    const monthStart = `${yyyy}-${mm}-01`
    const nextMonthDate = new Date(Number(yyyy), Number(mm), 1)
    const nextMonthStart = `${nextMonthDate.getFullYear()}-${String(nextMonthDate.getMonth() + 1).padStart(2, '0')}-01`

    const { count, error } = await adminSupabase
        .from('payments')
        .select('id', { count: 'exact', head: true })
        .eq('gym_id', gymId)
        .gte('created_at', `${monthStart}T00:00:00.000Z`)
        .lt('created_at', `${nextMonthStart}T00:00:00.000Z`)

    if (error) {
        console.error('[getNextReceiptSequence error]:', error)
        return 1
    }

    return Math.max(1, Number(count || 0))
}

const normalizeReceiptPrefix = (rawPrefix: string | null | undefined, gymId?: string): string => {
    let cleaned = (rawPrefix || '').trim().toUpperCase()
    if (!cleaned) return 'RCP-'

    if (gymId) {
        const escapedGymId = gymId.trim().toUpperCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        cleaned = cleaned.replace(new RegExp(`-?${escapedGymId}-?`, 'gi'), '-')
    }

    // Strip any embedded UUID
    cleaned = cleaned.replace(
        /-?[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}-?/gi,
        '-'
    )

    cleaned = cleaned.replace(/-{2,}/g, '-').replace(/^-+/, '').trim()
    if (!cleaned || cleaned === '-') return 'RCP-'

    return cleaned.endsWith('-') ? cleaned : `${cleaned}-`
}

function formatReceiptNumber(prefix: string, seqNumber: number, todayIso: string, gymId?: string) {
    const cleanPrefix = normalizeReceiptPrefix(prefix, gymId)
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

function revalidateAllBillingViews() {
    revalidatePath('/dashboard')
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

    const photo_url = await uploadMemberAvatar(supabase, gymRow.id, avatarFile)

    const planPrice = Math.max(0, Number(plan.price || 0))
    const finalTotal = Math.max(0, planPrice - discount)
    const dueAmount = Math.max(0, finalTotal - amountPaid)

    let paymentStatus = 'paid'
    if (dueAmount > 0 && amountPaid > 0) {
        paymentStatus = 'partial'
    } else if (dueAmount > 0 && amountPaid === 0) {
        paymentStatus = 'unpaid'
    }

    const collectedByStaffId = role === 'trainer' ? staffId : null

    const { data: rpcRows, error: rpcError } = await supabase.rpc(
        'add_member_with_subscription_atomic',
        {
            p_gym_id: gymRow.id,
            p_full_name: full_name,
            p_phone: phone,
            p_email: email,
            p_gender: gender,
            p_photo_url: photo_url,
            p_plan_id: plan.id,
            p_start_date: startIso,
            p_end_date: endDateIso,
            p_total_amount: finalTotal,
            p_amount_paid: amountPaid,
            p_discount: discount,
            p_due_amount: dueAmount,
            p_payment_status: paymentStatus,
            p_payment_method: paymentMethod,
            p_collected_by_staff_id: collectedByStaffId,
        }
    )

    if (rpcError || !rpcRows?.length) {
        console.error("Add Member Atomic RPC Error:", rpcError)
        const avatarPath = extractAvatarStoragePath(photo_url)
        if (avatarPath) {
            await supabase.storage.from('member-photos').remove([avatarPath])
        }
        throw new Error(rpcError?.message || "Failed to register member")
    }

    const createdMemberId: string = rpcRows[0].member_id
    const createdPaymentId: string | null = rpcRows[0].payment_id || null

    let receipt: PostPaymentReceiptData | null = null

    if (Boolean(gymRow.is_onboarded)) {
        const [receiptSettingsResult, seq] = await Promise.all([
            supabase.from('receipt_settings').select('*').eq('gym_id', gymRow.id).maybeSingle(),
            createdPaymentId
                ? getNextReceiptSequence(gymRow.id, todayIso)
                : Promise.resolve(1),
        ])

        const receiptSettings = receiptSettingsResult.data
        const prefix = receiptSettings?.receipt_prefix || 'RCP-'
        const receiptNumber = createdPaymentId
            ? formatReceiptNumber(prefix, seq, todayIso, gymRow.id)
            : `${normalizeReceiptPrefix(prefix, gymRow.id)}DRAFT`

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

    revalidateAllBillingViews()

    return {
        success: true,
        memberId: createdMemberId,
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
                    due_amount,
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

    revalidateAllBillingViews()
}

export async function renewMemberSubscription(formData: FormData) {
    const { supabase, gym: gymRow, role, staffId } = await requireAuthedGymContext()

    const memberId = String(formData.get('member_id') || '').trim()
    const planId = String(formData.get('plan_id') || '').trim()
    const startDate = String(formData.get('start_date') || '').trim()
    const durationMonths = Number(formData.get('duration_months') || 1)
    const totalAmount = Math.max(0, Number(formData.get('total_amount') || 0))
    const discount = Math.max(0, Number(formData.get('discount') || 0))
    const amountPaid = Math.max(0, Number(formData.get('amount_paid') || 0))
    const paymentMethod = (String(formData.get('payment_method') || 'upi')).toLowerCase()

    if (!memberId || !planId) {
        throw new Error("Member or plan is missing")
    }

    const finalPlanPrice = Math.max(0, totalAmount - discount)
    const dueAmount = Math.max(0, finalPlanPrice - amountPaid)

    let paymentStatus = 'paid'
    if (dueAmount > 0 && amountPaid > 0) {
        paymentStatus = 'partial'
    } else if (dueAmount > 0 && amountPaid === 0) {
        paymentStatus = 'unpaid'
    }

    const [{ data: latestSub }, { data: member }, { data: plan }] = await Promise.all([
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

    const collectedByStaffId = role === 'trainer' ? staffId : null

    const { data: rpcRows, error: rpcError } = await supabase.rpc(
        'renew_member_subscription_atomic',
        {
            p_gym_id: gymRow.id,
            p_member_id: memberId,
            p_plan_id: planId,
            p_start_date: startIso,
            p_end_date: endDate,
            p_total_amount: finalPlanPrice,
            p_amount_paid: amountPaid,
            p_discount: discount,
            p_due_amount: dueAmount,
            p_payment_status: paymentStatus,
            p_payment_method: paymentMethod,
            p_collected_by_staff_id: collectedByStaffId,
        }
    )

    if (rpcError || !rpcRows?.length) {
        console.error("Renewal Atomic RPC Error:", rpcError)
        throw new Error(rpcError?.message || "Failed to renew subscription and log payment")
    }

    const createdPaymentId: string | null = rpcRows[0].payment_id || null

    let receipt: PostPaymentReceiptData | null = null

    if (Boolean(gymRow.is_onboarded)) {
        const [receiptSettingsRes, seq] = await Promise.all([
            supabase.from('receipt_settings').select('*').eq('gym_id', gymRow.id).maybeSingle(),
            createdPaymentId
                ? getNextReceiptSequence(gymRow.id, todayIso)
                : Promise.resolve(1),
        ])

        const receiptSettings = receiptSettingsRes.data
        const prefix = receiptSettings?.receipt_prefix || 'RCP-'
        const receiptNumber = createdPaymentId
            ? formatReceiptNumber(prefix, seq, todayIso, gymRow.id)
            : `${normalizeReceiptPrefix(prefix, gymRow.id)}DRAFT`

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

    const subscriptionId = String(formData.get('subscription_id') || '').trim()
    const memberId = String(formData.get('member_id') || '').trim()
    const amountPaying = Math.max(0, Number(formData.get('amount_paid') || 0))
    const paymentMethod = (String(formData.get('payment_method') || 'upi')).toLowerCase()

    if (!subscriptionId || !memberId) {
        throw new Error("Subscription or member is missing")
    }

    const [{ data: sub }, { data: member }] = await Promise.all([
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
    ])

    if (!sub) throw new Error("Subscription not found")

    const payAmountToSend = amountPaying > 0 ? amountPaying : Number(sub.due_amount || 0)
    const collectedByStaffId = role === 'trainer' ? staffId : null

    const { data: rpcRows, error: rpcError } = await supabase.rpc(
        'clear_member_due_atomic',
        {
            p_gym_id: gymRow.id,
            p_member_id: memberId,
            p_subscription_id: subscriptionId,
            p_amount_paying: payAmountToSend,
            p_payment_method: paymentMethod,
            p_collected_by_staff_id: collectedByStaffId,
        }
    )

    if (rpcError || !rpcRows?.length) {
        console.error("Due Clearance Atomic RPC Error:", rpcError)
        throw new Error(rpcError?.message || "Failed to settle pending due")
    }

    const createdPaymentId: string | null = rpcRows[0].payment_id || null
    const appliedAmount = Number(rpcRows[0].applied_amount || 0)
    const newDue = Number(rpcRows[0].new_due_amount || 0)

    const todayIso = getLocalTodayIso()
    let receipt: PostPaymentReceiptData | null = null

    if (Boolean(gymRow.is_onboarded)) {
        const [receiptSettingsRes, seq] = await Promise.all([
            supabase.from('receipt_settings').select('*').eq('gym_id', gymRow.id).maybeSingle(),
            createdPaymentId
                ? getNextReceiptSequence(gymRow.id, todayIso)
                : Promise.resolve(1),
        ])

        const receiptSettings = receiptSettingsRes.data
        const prefix = receiptSettings?.receipt_prefix || 'RCP-'
        const receiptNumber = createdPaymentId
            ? formatReceiptNumber(prefix, seq, todayIso, gymRow.id)
            : `${normalizeReceiptPrefix(prefix, gymRow.id)}DRAFT`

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
                    unitCost: appliedAmount,
                    amount: appliedAmount,
                },
            ],
            subtotalAmount: appliedAmount,
            discountAmount: 0,
            totalAmount: appliedAmount,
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