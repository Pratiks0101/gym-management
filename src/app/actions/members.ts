'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getAuthGymContext } from '@/lib/supabase/auth-context'
import { getImageExtension, IMAGE_CACHE_CONTROL, validateImageUpload } from '@/lib/image-limits'
import type { PostPaymentReceiptData } from '@/components/shared/PostPaymentDialog'
import {
    addDaysToIso,
    calculateSubscriptionDatesDDMMYYYY,
    formatIsoToDDMMYYYY,
    getIstTodayIso,
} from '@/lib/dates'

export type DuplicateMemberMatch = {
    id: string
    full_name: string
    phone: string
    status: string | null
    created_at: string | null
    latestSubscription: { status: string | null; end_date: string | null } | null
}

export type AddMemberResult =
    | { success: true; memberId: string; receipt: PostPaymentReceiptData | null }
    | { success: false; duplicateWarning: true; message: string; matches: DuplicateMemberMatch[] }

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>
type GymRow = NonNullable<Awaited<ReturnType<typeof getAuthGymContext>>['gym']>

const normName = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()
const normPhone = (s: string) => {
    const d = s.replace(/\D/g, '')
    return d.length > 10 ? d.slice(-10) : d
}
const getPaymentStatus = (due: number, paid: number) =>
    due <= 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid'

const revalidateAllBillingViews = () => {
    revalidatePath('/dashboard')
    revalidatePath('/dashboard/members')
    revalidatePath('/dashboard/payments')
}

async function requireAuthedGymContext() {
    const ctx = await getAuthGymContext()
    if (ctx.authStatus === 'auth_timeout' || ctx.authStatus === 'context_timeout') {
        throw new Error('Session verification delayed due to a connection stall. Please retry.')
    }
    if (!ctx.user) throw new Error('Unauthorized')
    if (!ctx.gym || !ctx.role) throw new Error('Gym or role not found')
    return { supabase: ctx.supabase, gym: ctx.gym, role: ctx.role, staffId: ctx.staffId }
}

function isOfferValid(
    offer: { is_active: boolean | null; starts_at: string | null; ends_at: string | null },
    todayIso: string
) {
    if (!offer.is_active) return false
    const start = offer.starts_at?.slice(0, 10) ?? null
    const end = offer.ends_at?.slice(0, 10) ?? null
    return (!start || todayIso >= start) && (!end || todayIso <= end)
}

async function resolveValidOffer(
    supabase: SupabaseServerClient,
    gymId: string,
    offerId: string,
    todayIso: string
) {
    if (!offerId) return null
    const { data: offer, error } = await supabase
        .from('offers')
        .select('id, name, special_price, is_active, starts_at, ends_at')
        .eq('id', offerId)
        .eq('gym_id', gymId)
        .maybeSingle()

    if (error || !offer || !isOfferValid(offer, todayIso) || offer.special_price == null) return null
    const specialPrice = Number(offer.special_price)
    return Number.isFinite(specialPrice) && specialPrice >= 0
        ? { id: offer.id, name: offer.name, specialPrice }
        : null
}

async function attachOfferToLatestSubscription(
    supabase: SupabaseServerClient,
    gymId: string,
    memberId: string,
    offerId: string
) {
    const { data: latestSub, error } = await supabase
        .from('subscriptions')
        .select('id')
        .eq('member_id', memberId)
        .eq('gym_id', gymId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()

    if (error || !latestSub?.id) {
        if (error) console.error('[attachOfferToLatestSubscription fetch error]:', error)
        return
    }

    const { error: updateErr } = await supabase
        .from('subscriptions')
        .update({ offer_id: offerId })
        .eq('id', latestSub.id)
        .eq('gym_id', gymId)

    if (updateErr) console.error('[attachOfferToLatestSubscription update error]:', updateErr)
}

function normalizeReceiptPrefix(rawPrefix: string | null | undefined, gymId?: string) {
    let cleaned = (rawPrefix || '').trim().toUpperCase()
    if (!cleaned) return 'RCP-'
    if (gymId) {
        const escaped = gymId.trim().toUpperCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        cleaned = cleaned.replace(new RegExp(`-?${escaped}-?`, 'gi'), '-')
    }
    cleaned = cleaned
        .replace(/-?[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}-?/gi, '-')
        .replace(/-{2,}/g, '-')
        .replace(/^-+/, '')
        .trim()
    if (!cleaned || cleaned === '-') return 'RCP-'
    return cleaned.endsWith('-') ? cleaned : `${cleaned}-`
}

async function getNextReceiptSequence(gymId: string, todayIso: string) {
    const admin = createAdminClient()
    const [yyyy, mm] = todayIso.split('-')
    const monthStart = `${yyyy}-${mm}-01`
    const nextMonth = new Date(Number(yyyy), Number(mm), 1)
    const nextMonthStart = `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, '0')}-01`

    const { count, error } = await admin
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

async function buildGymReceipt(params: {
    supabase: SupabaseServerClient
    gym: GymRow
    todayIso: string
    paymentId: string | null
    paymentMethod: string
    validFrom?: string
    validUntil?: string
    memberName: string
    memberPhone?: string
    memberEmail?: string
    description: string
    unitCost: number
    discountAmount: number
    totalAmount: number
    dueAmount: number
}): Promise<PostPaymentReceiptData | null> {
    if (!params.gym.is_onboarded) return null

    const [settingsRes, seq] = await Promise.all([
        params.supabase.from('receipt_settings').select('*').eq('gym_id', params.gym.id).maybeSingle(),
        params.paymentId ? getNextReceiptSequence(params.gym.id, params.todayIso) : Promise.resolve(1),
    ])

    const settings = settingsRes.data
    const prefix = normalizeReceiptPrefix(settings?.receipt_prefix || 'RCP-', params.gym.id)
    const [yyyy, mm] = params.todayIso.split('-')
    const receiptNumber = params.paymentId
        ? `${prefix}${yyyy}${mm}-${String(seq).padStart(3, '0')}`
        : `${prefix}DRAFT`

    return {
        gymName: settings?.gym_name || params.gym.name || 'Your Gym',
        logoUrl: settings?.logo_url ?? params.gym.logo_url ?? null,
        showLogo: settings?.show_logo ?? true,
        address: settings?.address || '',
        phone: settings?.phone || params.gym.phone || '',
        gstNumber: settings?.gst_number || null,
        footerNote: settings?.footer_note || 'Thank you for training with us',
        receiptNumber,
        receiptDate: formatIsoToDDMMYYYY(params.todayIso),
        paymentMode: params.paymentMethod.toUpperCase(),
        validFrom: params.validFrom,
        validUntil: params.validUntil,
        memberName: params.memberName,
        memberPhone: params.memberPhone,
        memberEmail: params.memberEmail,
        items: [{ qty: 1, description: params.description, unitCost: params.unitCost, amount: params.unitCost }],
        subtotalAmount: params.unitCost,
        discountAmount: params.discountAmount,
        totalAmount: params.totalAmount,
        dueAmount: params.dueAmount,
    }
}

function extractAvatarPath(photoUrl: string | null | undefined) {
    if (!photoUrl || !photoUrl.includes('/member-photos/')) return null
    return photoUrl.split('/member-photos/')[1]?.split('?')[0] || null
}

async function removeAvatarIfPresent(supabase: SupabaseServerClient, photoUrl: string | null | undefined) {
    const path = extractAvatarPath(photoUrl)
    if (path) await supabase.storage.from('member-photos').remove([path])
}

async function uploadMemberAvatar(supabase: SupabaseServerClient, gymId: string, file: File | null) {
    if (!file || file.size <= 0 || file.name === 'undefined') return null
    const invalid = validateImageUpload(file, 'memberPhoto')
    if (invalid) {
        console.error('Rejected avatar upload:', invalid)
        return null
    }
    const path = `${gymId}/${Date.now()}.${getImageExtension(file.type)}`
    const buffer = Buffer.from(await file.arrayBuffer())

    const { data, error } = await supabase.storage
        .from('member-photos')
        .upload(path, buffer, { contentType: file.type, cacheControl: IMAGE_CACHE_CONTROL, upsert: true })

    if (error || !data) {
        if (error) console.error('Error uploading avatar:', error)
        return null
    }
    return supabase.storage.from('member-photos').getPublicUrl(data.path).data.publicUrl
}

async function findDuplicateMatches(
    supabase: SupabaseServerClient,
    gymId: string,
    fullName: string,
    phone: string
): Promise<DuplicateMemberMatch[]> {
    const targetPhone = normPhone(phone)
    if (!targetPhone) return []

    const { data: candidates, error } = await supabase
        .from('members')
        .select('id, full_name, phone, status, created_at')
        .eq('gym_id', gymId)
        .eq('phone', phone)

    if (error || !candidates?.length) return []

    const targetName = normName(fullName)
    const matched = candidates.filter(
        (m) => normName(m.full_name || '') === targetName && normPhone(m.phone || '') === targetPhone
    )
    if (!matched.length) return []

    const { data: subs } = await supabase
        .from('subscriptions')
        .select('member_id, status, end_date, created_at')
        .eq('gym_id', gymId)
        .in('member_id', matched.map((m) => m.id))
        .order('created_at', { ascending: false })

    const latestByMember = new Map<string, { status: string | null; end_date: string | null }>()
    for (const s of subs || []) {
        if (!latestByMember.has(s.member_id)) {
            latestByMember.set(s.member_id, { status: s.status ?? null, end_date: s.end_date ?? null })
        }
    }

    return matched.map((m) => ({
        id: m.id,
        full_name: m.full_name,
        phone: m.phone,
        status: m.status ?? null,
        created_at: m.created_at ?? null,
        latestSubscription: latestByMember.get(m.id) ?? null,
    }))
}

export async function addMember(formData: FormData): Promise<AddMemberResult> {
    const { supabase, gym, role, staffId } = await requireAuthedGymContext()

    const planId = String(formData.get('plan_id') || '').trim()
    const offerId = String(formData.get('offer_id') || '').trim()
    const fullName = String(formData.get('full_name') || '').trim().replace(/\s+/g, ' ')
    const phone = String(formData.get('phone') || '').trim()
    const email = String(formData.get('email') || '').trim() || null
    const gender = String(formData.get('gender') || 'male')
    const startDateStr = String(formData.get('start_date') || '')
    const avatarFile = formData.get('avatar_file') as File | null
    const discount = Math.max(0, Number(formData.get('discount') || 0))
    const amountPaid = Math.max(0, Number(formData.get('amount_paid') || 0))
    const paymentMethod = String(formData.get('payment_method') || 'cash').toLowerCase()
    const confirmDuplicate = formData.get('confirm_duplicate') === 'true'

    if (!planId || !fullName || !phone) throw new Error('Required fields missing')

    const [planRes, dupMatches] = await Promise.all([
        supabase.from('membership_plans').select('id, plan_name, price, duration_months').eq('id', planId).eq('gym_id', gym.id).single(),
        confirmDuplicate ? Promise.resolve([]) : findDuplicateMatches(supabase, gym.id, fullName, phone),
    ])

    if (planRes.error || !planRes.data) throw new Error(planRes.error?.message || 'Plan not found')
    if (dupMatches.length) {
        return {
            success: false,
            duplicateWarning: true,
            message: `A member with the name "${fullName}" and phone "${phone}" already exists in this gym.`,
            matches: dupMatches,
        }
    }

    const plan = planRes.data
    const todayIso = getIstTodayIso()
    const { startIso, endDateIso, endDateDDMMYYYY } = calculateSubscriptionDatesDDMMYYYY(
        startDateStr.trim() || todayIso,
        Number(plan.duration_months || 1)
    )

    const [photoUrl, validOffer] = await Promise.all([
        uploadMemberAvatar(supabase, gym.id, avatarFile),
        resolveValidOffer(supabase, gym.id, offerId, todayIso),
    ])

    const baseRate = validOffer ? validOffer.specialPrice : Math.max(0, Number(plan.price || 0))
    const finalTotal = Math.max(0, baseRate - discount)
    const dueAmount = Math.max(0, finalTotal - amountPaid)

    const { data: rpcRows, error: rpcError } = await supabase.rpc('add_member_with_subscription_atomic', {
        p_gym_id: gym.id,
        p_full_name: fullName,
        p_phone: phone,
        p_email: email,
        p_gender: gender,
        p_photo_url: photoUrl,
        p_plan_id: plan.id,
        p_start_date: startIso,
        p_end_date: endDateIso,
        p_total_amount: finalTotal,
        p_amount_paid: amountPaid,
        p_discount: discount,
        p_due_amount: dueAmount,
        p_payment_status: getPaymentStatus(dueAmount, amountPaid),
        p_payment_method: paymentMethod,
        p_collected_by_staff_id: role === 'trainer' ? staffId : null,
    })

    if (rpcError || !rpcRows?.length) {
        await removeAvatarIfPresent(supabase, photoUrl)
        throw new Error(rpcError?.message || 'Failed to register member')
    }

    const createdMemberId: string = rpcRows[0].member_id
    if (validOffer) await attachOfferToLatestSubscription(supabase, gym.id, createdMemberId, validOffer.id)

    const receipt = await buildGymReceipt({
        supabase,
        gym,
        todayIso,
        paymentId: rpcRows[0].payment_id || null,
        paymentMethod,
        validFrom: formatIsoToDDMMYYYY(startIso),
        validUntil: endDateDDMMYYYY,
        memberName: fullName,
        memberPhone: phone,
        memberEmail: email || undefined,
        description: validOffer
            ? `${plan.plan_name} (${plan.duration_months} mo • ${validOffer.name})`
            : `${plan.plan_name} (${plan.duration_months} mo)`,
        unitCost: baseRate,
        discountAmount: discount,
        totalAmount: amountPaid,
        dueAmount,
    })

    revalidateAllBillingViews()
    return { success: true, memberId: createdMemberId, receipt }
}

export async function getMembers() {
    try {
        const { supabase, gym, role } = await requireAuthedGymContext()
        const isOwner = role === 'owner'
        const ownerCols = isOwner ? 'total_amount, amount_paid, payment_status,' : ''
        const ownerPlanCols = isOwner ? 'price,' : ''

        const { data: members, error } = await supabase
            .from('members')
            .select(`
                id, full_name, phone, email, gender, photo_url, status, created_at,
                subscriptions (
                    id, start_date, end_date, ${ownerCols} due_amount, status, offer_id, created_at,
                    membership_plans (plan_name, ${ownerPlanCols} duration_months),
                    offers (id, name)
                )
            `)
            .eq('gym_id', gym.id)
            .order('created_at', { ascending: false })

        if (error) {
            console.error('[getMembers query error]:', error)
            return { data: [], error: error.message }
        }

        const getSubTime = (sub: { created_at?: string | null; start_date?: string | null }) =>
            new Date(sub.created_at || sub.start_date || 0).getTime()

        const sorted = (members || []).map((m) => ({
            ...m,
            subscriptions: [...(m.subscriptions || [])].sort((a, b) => getSubTime(b) - getSubTime(a)),
        }))

        return { data: sorted, error: null }
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Gym not found'
        console.error('[getMembers catch error]:', message)
        return { data: [], error: message }
    }
}

export async function deleteMembers(memberId: string) {
    const { supabase, gym, role } = await requireAuthedGymContext()
    if (role !== 'owner') throw new Error('Only gym owners can delete members')

    const { data: member } = await supabase
        .from('members')
        .select('photo_url, gym_id')
        .eq('id', memberId)
        .eq('gym_id', gym.id)
        .single()

    if (!member) throw new Error('Member not found')

    await removeAvatarIfPresent(supabase, member.photo_url)

    const { error } = await supabase.from('members').delete().eq('id', memberId).eq('gym_id', gym.id)
    if (error) throw new Error('Failed to delete member')

    revalidateAllBillingViews()
}

export async function renewMemberSubscription(formData: FormData) {
    const { supabase, gym, role, staffId } = await requireAuthedGymContext()

    const memberId = String(formData.get('member_id') || '').trim()
    const planId = String(formData.get('plan_id') || '').trim()
    const offerId = String(formData.get('offer_id') || '').trim()
    const startDate = String(formData.get('start_date') || '').trim()
    const durationMonths = Number(formData.get('duration_months') || 1)
    const rawTotalAmount = Number(formData.get('total_amount') || 0)
    const discount = Math.max(0, Number(formData.get('discount') || 0))
    const amountPaid = Math.max(0, Number(formData.get('amount_paid') || 0))
    const paymentMethod = String(formData.get('payment_method') || 'upi').toLowerCase()

    if (!memberId || !planId) throw new Error('Member or plan is missing')

    const todayIso = getIstTodayIso()
    const [{ data: latestSub }, { data: member }, { data: plan }, validOffer] = await Promise.all([
        supabase.from('subscriptions').select('end_date').eq('member_id', memberId).eq('gym_id', gym.id).order('end_date', { ascending: false }).limit(1).maybeSingle(),
        supabase.from('members').select('full_name, phone, email').eq('id', memberId).eq('gym_id', gym.id).single(),
        supabase.from('membership_plans').select('plan_name, price, duration_months').eq('id', planId).eq('gym_id', gym.id).single(),
        resolveValidOffer(supabase, gym.id, offerId, todayIso),
    ])

    const baseRate = validOffer
        ? validOffer.specialPrice
        : formData.has('total_amount')
            ? Math.max(0, rawTotalAmount)
            : Math.max(0, Number(plan?.price || 0))

    const finalPlanPrice = Math.max(0, baseRate - discount)
    const dueAmount = Math.max(0, finalPlanPrice - amountPaid)

    const requestedStart = startDate ? startDate.slice(0, 10) : todayIso
    const latestEndIso = latestSub?.end_date ? latestSub.end_date.slice(0, 10) : null

    let effectiveStart: string
    if (!latestEndIso) {
        effectiveStart = todayIso
    } else {
        const actualRenewalIso = addDaysToIso(latestEndIso, 1)
        if (latestEndIso >= todayIso) {
            effectiveStart = actualRenewalIso
        } else {
            const allowedDates = new Set([todayIso, actualRenewalIso])
            if (!allowedDates.has(requestedStart)) {
                throw new Error(
                    `Invalid renewal start date. Allowed dates are Today (${formatIsoToDDMMYYYY(todayIso)}) or Actual Renewal Date (${formatIsoToDDMMYYYY(actualRenewalIso)}).`
                )
            }
            effectiveStart = requestedStart
        }
    }

    const effectiveMonths = Number(plan?.duration_months || durationMonths || 1)
    const { startIso, endDateIso, endDateDDMMYYYY } = calculateSubscriptionDatesDDMMYYYY(effectiveStart, effectiveMonths)

    const { data: rpcRows, error: rpcError } = await supabase.rpc('renew_member_subscription_atomic', {
        p_gym_id: gym.id,
        p_member_id: memberId,
        p_plan_id: planId,
        p_start_date: startIso,
        p_end_date: endDateIso,
        p_total_amount: finalPlanPrice,
        p_amount_paid: amountPaid,
        p_discount: discount,
        p_due_amount: dueAmount,
        p_payment_status: getPaymentStatus(dueAmount, amountPaid),
        p_payment_method: paymentMethod,
        p_collected_by_staff_id: role === 'trainer' ? staffId : null,
    })

    if (rpcError || !rpcRows?.length) throw new Error(rpcError?.message || 'Failed to renew subscription and log payment')

    if (validOffer) await attachOfferToLatestSubscription(supabase, gym.id, memberId, validOffer.id)

    const basePlanName = plan?.plan_name || 'Membership Renewal'
    const receipt = await buildGymReceipt({
        supabase,
        gym,
        todayIso,
        paymentId: rpcRows[0].payment_id || null,
        paymentMethod,
        validFrom: formatIsoToDDMMYYYY(startIso),
        validUntil: endDateDDMMYYYY,
        memberName: member?.full_name || 'Member',
        memberPhone: member?.phone || undefined,
        memberEmail: member?.email || undefined,
        description: validOffer
            ? `${basePlanName} (${effectiveMonths} mo • ${validOffer.name} - Renewal)`
            : `${basePlanName} (${effectiveMonths} mo - Renewal)`,
        unitCost: baseRate,
        discountAmount: discount,
        totalAmount: amountPaid,
        dueAmount,
    })

    revalidateAllBillingViews()
    return { success: true, receipt }
}

export async function clearMemberDue(formData: FormData) {
    const { supabase, gym, role, staffId } = await requireAuthedGymContext()

    const subscriptionId = String(formData.get('subscription_id') || '').trim()
    const memberId = String(formData.get('member_id') || '').trim()
    const amountPaying = Math.max(0, Number(formData.get('amount_paid') || 0))
    const paymentMethod = String(formData.get('payment_method') || 'upi').toLowerCase()

    if (!subscriptionId || !memberId) throw new Error('Subscription or member is missing')

    const [{ data: sub }, { data: member }] = await Promise.all([
        supabase.from('subscriptions').select('id, start_date, end_date, due_amount, amount_paid, membership_plans(plan_name)').eq('id', subscriptionId).eq('gym_id', gym.id).single(),
        supabase.from('members').select('full_name, phone, email').eq('id', memberId).eq('gym_id', gym.id).single(),
    ])

    if (!sub) throw new Error('Subscription not found')

    const { data: rpcRows, error: rpcError } = await supabase.rpc('clear_member_due_atomic', {
        p_gym_id: gym.id,
        p_member_id: memberId,
        p_subscription_id: subscriptionId,
        p_amount_paying: amountPaying > 0 ? amountPaying : Number(sub.due_amount || 0),
        p_payment_method: paymentMethod,
        p_collected_by_staff_id: role === 'trainer' ? staffId : null,
    })

    if (rpcError || !rpcRows?.length) throw new Error(rpcError?.message || 'Failed to settle pending due')

    const appliedAmount = Number(rpcRows[0].applied_amount || 0)
    const newDue = Number(rpcRows[0].new_due_amount || 0)
    const todayIso = getIstTodayIso()
    const rawPlan = sub.membership_plans
    const planName = (Array.isArray(rawPlan) ? rawPlan[0] : rawPlan)?.plan_name || 'Pending Due Settlement'

    const receipt = await buildGymReceipt({
        supabase,
        gym,
        todayIso,
        paymentId: rpcRows[0].payment_id || null,
        paymentMethod,
        validFrom: sub.start_date ? formatIsoToDDMMYYYY(sub.start_date.slice(0, 10)) : undefined,
        validUntil: sub.end_date ? formatIsoToDDMMYYYY(sub.end_date.slice(0, 10)) : undefined,
        memberName: member?.full_name || 'Member',
        memberPhone: member?.phone || undefined,
        memberEmail: member?.email || undefined,
        description: `${planName} (Due Settlement)`,
        unitCost: appliedAmount,
        discountAmount: 0,
        totalAmount: appliedAmount,
        dueAmount: newDue,
    })

    revalidateAllBillingViews()
    return { success: true, receipt }
}

export async function updateMember(
    memberId: string,
    formData: FormData
): Promise<{ success: true } | { success: false; error: string }> {
    const { supabase, gym } = await requireAuthedGymContext()
    const full_name = String(formData.get('full_name') || '').trim()
    const phone = String(formData.get('phone') || '').trim()
    const email = String(formData.get('email') || '').trim() || null
    const gender = String(formData.get('gender') || 'male')
    const photo = formData.get('photo') as File | null
    if (!full_name || !phone) return { success: false, error: 'Name and phone are required' }

    const { data: member, error: fetchError } = await supabase
        .from('members')
        .select('photo_url')
        .eq('id', memberId)
        .eq('gym_id', gym.id)
        .single()

    if (fetchError || !member) return { success: false, error: 'Member not found' }

    let newPhotoUrl: string | null = null
    if (photo && photo.size > 0) {
        const invalid = validateImageUpload(photo, 'memberPhoto')
        if (invalid) return { success: false, error: invalid }

        newPhotoUrl = await uploadMemberAvatar(supabase, gym.id, photo)
        if (!newPhotoUrl) return { success: false, error: 'Failed to upload the photo' }
    }

    // Selecting the row back catches updates that matched nothing, so the old photo is not removed by mistake.
    const { data: updated, error } = await supabase
        .from('members')
        .update({ full_name, phone, email, gender, ...(newPhotoUrl && { photo_url: newPhotoUrl }) })
        .eq('id', memberId)
        .eq('gym_id', gym.id)
        .select('id')

    if (error || !updated?.length) {
        await removeAvatarIfPresent(supabase, newPhotoUrl)
        return { success: false, error: error?.message || 'Failed to update member' }
    }

    if (newPhotoUrl) await removeAvatarIfPresent(supabase, member.photo_url)

    revalidateAllBillingViews()
    return { success: true }
}