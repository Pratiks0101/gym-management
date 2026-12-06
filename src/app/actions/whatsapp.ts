'use server'

import { getAuthGymContext } from '@/lib/supabase/auth-context'
import { addDaysToIso, getLocalTodayIso } from '@/lib/dates'

export type MemberSummary = {
    id: string
    full_name: string
    phone: string
    photo_url?: string | null
    gym_id?: string
}

export type ExpiringMember = {
    id: string
    full_name: string
    phone: string
    plan_name: string
    end_date: string
    members?: MemberSummary
}

export type PendingDueMember = {
    id: string
    member_id?: string
    full_name: string
    phone: string
    due_amount: number
    plan_name: string
    members?: MemberSummary
}

function firstOrSelf<T>(value: T | T[] | null | undefined): T | null {
    if (!value) return null
    return Array.isArray(value) ? (value[0] ?? null) : value
}

async function resolveWhatsappContext(requestedGymId?: string) {
    const { supabase, user, gym, role } = await getAuthGymContext()
    if (!user || !gym || !role) {
        return null
    }
    if (requestedGymId && requestedGymId !== gym.id) {
        return null
    }
    return {
        supabase,
        gymId: gym.id,
        isOwner: role === 'owner',
    }
}

// Fetch members whose subscription expires in next N days (Local dates + verified gym)
export async function getExpiringSubscriptions(gymId?: string, daysAhead: number = 7): Promise<ExpiringMember[]> {
    const ctx = await resolveWhatsappContext(gymId)
    if (!ctx) return []

    const { supabase, gymId: verifiedGymId } = ctx
    const safeDays = Number.isFinite(daysAhead) && daysAhead >= 0 ? daysAhead : 7
    const today = getLocalTodayIso()
    const nextDaysLimit = addDaysToIso(today, safeDays)

    const { data, error } = await supabase
        .from('subscriptions')
        .select(`
            id,
            end_date,
            status,
            members!inner(id, full_name, phone, photo_url, gym_id),
            membership_plans(plan_name)
        `)
        .eq('members.gym_id', verifiedGymId)
        .eq('status', 'active')
        .gte('end_date', today)
        .lte('end_date', nextDaysLimit)
        .order('end_date', { ascending: true })

    if (error || !data || data.length === 0) {
        if (error) console.error('Error fetching expiring subscriptions:', error)
        return []
    }

    const memberLatestMap = new Map<string, ExpiringMember>()

    for (const sub of data) {
        const memberObj = firstOrSelf(sub.members as MemberSummary | MemberSummary[] | null)
        const memberId = memberObj?.id
        if (memberId && !memberLatestMap.has(memberId)) {
            const planObj = firstOrSelf(sub.membership_plans as { plan_name?: string } | { plan_name?: string }[] | null)
            memberLatestMap.set(memberId, {
                id: memberObj.id,
                full_name: memberObj.full_name,
                phone: memberObj.phone,
                plan_name: planObj?.plan_name || 'General Plan',
                end_date: sub.end_date,
                members: memberObj,
            })
        }
    }

    return Array.from(memberLatestMap.values())
}

// Fetch expired member list (Local date + verified gym)
export async function getExpiredSubscriptions(gymId?: string): Promise<ExpiringMember[]> {
    const ctx = await resolveWhatsappContext(gymId)
    if (!ctx) return []

    const { supabase, gymId: verifiedGymId } = ctx
    const today = getLocalTodayIso()

    const { data, error } = await supabase
        .from('subscriptions')
        .select(`
            id,
            end_date,
            status,
            members!inner(id, full_name, phone, photo_url, gym_id),
            membership_plans(plan_name)
        `)
        .eq('members.gym_id', verifiedGymId)
        .order('end_date', { ascending: false })

    if (error || !data || data.length === 0) {
        if (error) console.error('Error fetching subscriptions:', error)
        return []
    }

    const memberLatestMap = new Map<string, ExpiringMember & { status: string }>()

    for (const sub of data) {
        const memberObj = firstOrSelf(sub.members as MemberSummary | MemberSummary[] | null)
        const memberId = memberObj?.id

        if (memberId && !memberLatestMap.has(memberId)) {
            const rawPlan = sub.membership_plans
            const planObj = firstOrSelf(rawPlan as { plan_name?: string } | { plan_name?: string }[] | null)
            const planName = (planObj as { plan_name?: string } | null)?.plan_name || 'General Plan'

            memberLatestMap.set(memberId, {
                id: memberObj.id,
                full_name: memberObj.full_name,
                phone: memberObj.phone,
                plan_name: planName,
                end_date: sub.end_date,
                status: sub.status,
                members: memberObj,
            })
        }
    }

    return Array.from(memberLatestMap.values()).filter((sub) => sub.end_date < today)
}

// Fetch members with pending due amount > 0 for the verified gym (Owner & active Trainer)
export async function getPendingDues(gymId?: string): Promise<PendingDueMember[]> {
    const ctx = await resolveWhatsappContext(gymId)
    if (!ctx) return []

    const { supabase, gymId: verifiedGymId } = ctx

    const { data, error } = await supabase
        .from('subscriptions')
        .select(`
            id,
            due_amount,
            member_id,
            members!inner(id, full_name, phone, photo_url, gym_id),
            membership_plans(plan_name)
        `)
        .eq('members.gym_id', verifiedGymId)
        .gt('due_amount', 0)
        .order('due_amount', { ascending: false })

    if (error || !data) {
        if (error) console.error('Error fetching pending dues:', error)
        return []
    }

    return data.map((sub) => {
        const memberObj = firstOrSelf(sub.members as MemberSummary | MemberSummary[] | null)
        const planObj = firstOrSelf(sub.membership_plans as { plan_name?: string } | { plan_name?: string }[] | null)
        return {
            id: sub.id,
            member_id: sub.member_id || memberObj?.id,
            full_name: memberObj?.full_name || 'Unknown Member',
            phone: memberObj?.phone || '',
            plan_name: planObj?.plan_name || 'General Plan',
            due_amount: Number(sub.due_amount || 0),
            members: memberObj ?? undefined,
        }
    })
}