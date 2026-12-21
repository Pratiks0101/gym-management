'use server'

import { cache } from 'react'
import { getAuthGymContext } from '@/lib/supabase/auth-context'
import { addDaysToIso, getIstTodayIso } from '@/lib/dates'
import { safeQueryWithFallback } from '@/lib/resilience'
import { measureAsync } from '@/lib/performance'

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

export type SubscriptionAlertsPayload = {
    expiringSoon: ExpiringMember[]
    expiredMembers: ExpiringMember[]
    error: string | null
}

type AuthGymContext = Awaited<ReturnType<typeof getAuthGymContext>>
type SupabaseServerClient = AuthGymContext['supabase']

type PlanSummary = {
    plan_name?: string | null
}

type SubscriptionLatestRow = {
    id: string
    end_date: string
    status: string
    members?: MemberSummary | MemberSummary[] | null
    membership_plans?: PlanSummary | PlanSummary[] | null
}

type PendingDueRow = {
    id: string
    due_amount: number | string | null
    member_id?: string | null
    members?: MemberSummary | MemberSummary[] | null
    membership_plans?: PlanSummary | PlanSummary[] | null
}

type LatestSubscriptionEntry = ExpiringMember & { status: string }

function toExpiringMember({
    id,
    full_name,
    phone,
    plan_name,
    end_date,
    members,
}: LatestSubscriptionEntry): ExpiringMember {
    return { id, full_name, phone, plan_name, end_date, members }
}

function firstOrSelf<T>(value: T | T[] | null | undefined): T | null {
    if (!value) return null
    return Array.isArray(value) ? (value[0] ?? null) : value
}

async function resolveWhatsappContext(requestedGymId?: string) {
    const auth = await getAuthGymContext()
    if (auth.authStatus === 'auth_timeout' || auth.authStatus === 'context_timeout') {
        return {
            timedOut: true as const,
            error: 'Subscription alerts delayed. Please reload/retry.',
        }
    }
    const { supabase, user, gym, role } = auth
    if (!user || !gym || !role) {
        return { timedOut: false as const, ctx: null }
    }
    if (requestedGymId && requestedGymId !== gym.id) {
        return { timedOut: false as const, ctx: null }
    }
    return {
        timedOut: false as const,
        ctx: {
            supabase,
            gymId: gym.id,
            isOwner: role === 'owner',
        },
    }
}

const getCachedLatestSubscriptionsByMember = cache(
    async (
        supabase: SupabaseServerClient,
        verifiedGymId: string
    ): Promise<{ data: LatestSubscriptionEntry[]; error: string | null }> => {
        const emptyRows: Array<Record<string, unknown>> = []

        const result = await measureAsync('whatsapp.latestSubs', () =>
            safeQueryWithFallback({
                scope: 'whatsapp',
                stage: 'latestSubs',
                timeoutMs: 4500,
                fallback: emptyRows,
                userMessage: 'Subscription alerts delayed. Please reload/retry.',
                userGuidance:
                    'Reload/retry subscription widgets; other dashboard data remains unaffected.',
                run: () =>
                    supabase
                        .from('subscriptions')
                        .select(`
                            id,
                            end_date,
                            status,
                            members!inner(id, full_name, phone, photo_url, gym_id),
                            membership_plans(plan_name)
                        `)
                        .eq('gym_id', verifiedGymId)
                        .eq('members.gym_id', verifiedGymId)
                        .order('end_date', { ascending: false }),
            })
        )

        if (result.error) {
            return { data: [], error: result.error }
        }

        const rows = (result.data ?? []) as unknown as SubscriptionLatestRow[]
        if (rows.length === 0) return { data: [], error: null }

        const memberLatestMap = new Map<string, LatestSubscriptionEntry>()

        for (const sub of rows) {
            const memberObj = firstOrSelf(sub.members)
            const memberId = memberObj?.id
            if (memberId && !memberLatestMap.has(memberId)) {
                const planObj = firstOrSelf(sub.membership_plans)
                memberLatestMap.set(memberId, {
                    id: memberObj.id,
                    full_name: memberObj.full_name,
                    phone: memberObj.phone,
                    plan_name: planObj?.plan_name || 'General Plan',
                    end_date: sub.end_date,
                    status: sub.status,
                    members: memberObj,
                })
            }
        }

        return { data: Array.from(memberLatestMap.values()), error: null }
    }
)

export async function getSubscriptionAlerts(
    gymId?: string,
    daysAhead: number = 7
): Promise<SubscriptionAlertsPayload> {
    const resolved = await resolveWhatsappContext(gymId)
    if (resolved.timedOut) {
        return { expiringSoon: [], expiredMembers: [], error: resolved.error }
    }
    if (!resolved.ctx) {
        return { expiringSoon: [], expiredMembers: [], error: null }
    }

    const safeDays = Number.isFinite(daysAhead) && daysAhead >= 0 ? daysAhead : 7
    const today = getIstTodayIso()
    const nextDaysLimit = addDaysToIso(today, safeDays)

    const { data: latestSub, error } = await getCachedLatestSubscriptionsByMember(
        resolved.ctx.supabase,
        resolved.ctx.gymId
    )
    if (error) {
        return { expiringSoon: [], expiredMembers: [], error }
    }

    return {
        expiringSoon: latestSub
            .filter(
                (sub) =>
                    sub.status === 'active' &&
                    sub.end_date >= today &&
                    sub.end_date <= nextDaysLimit
            )
            .sort((a, b) => a.end_date.localeCompare(b.end_date))
            .map(toExpiringMember),
        expiredMembers: latestSub.filter((sub) => sub.end_date < today).map(toExpiringMember),
        error: null,
    }
}

// Fetch members whose subscription expires in next N days (IST date + verified gym)
export async function getExpiringSubscriptions(
    gymId?: string,
    daysAhead: number = 7
): Promise<ExpiringMember[]> {
    const { expiringSoon } = await getSubscriptionAlerts(gymId, daysAhead)
    return expiringSoon
}

// Fetch expired member list (IST date + verified gym)
export async function getExpiredSubscriptions(gymId?: string): Promise<ExpiringMember[]> {
    const { expiredMembers } = await getSubscriptionAlerts(gymId)
    return expiredMembers
}

// Fetch members with pending due amount > 0 for the verified gym (Owner & active Trainer)
export const getPendingDues = cache(async (gymId?: string): Promise<PendingDueMember[]> => {
    const resolved = await resolveWhatsappContext(gymId)
    if (resolved.timedOut || !resolved.ctx) return []

    const { supabase, gymId: verifiedGymId } = resolved.ctx
    const emptyRows: Array<Record<string, unknown>> = []

    const result = await measureAsync('whatsapp.pendingDues', () =>
        safeQueryWithFallback({
            scope: 'whatsapp',
            stage: 'pendingDues',
            timeoutMs: 4500,
            fallback: emptyRows,
            userMessage: 'Pending dues delayed. Please reload/retry.',
            userGuidance: 'Reload/retry pending dues widget; other dashboard data remains unaffected.',
            run: () =>
                supabase
                    .from('subscriptions')
                    .select(`
                        id,
                        due_amount,
                        member_id,
                        members!inner(id, full_name, phone, photo_url, gym_id),
                        membership_plans(plan_name)
                    `)
                    .eq('gym_id', verifiedGymId)
                    .eq('members.gym_id', verifiedGymId)
                    .gt('due_amount', 0)
                    .order('due_amount', { ascending: false }),
        })
    )

    const rows = (result.data ?? []) as unknown as PendingDueRow[]

    return rows.map((sub) => {
        const memberObj = firstOrSelf(sub.members)
        const planObj = firstOrSelf(sub.membership_plans)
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
})