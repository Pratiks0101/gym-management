'use server'

import { cache } from 'react'
import { revalidatePath } from 'next/cache'
import { getAuthGymContext } from '@/lib/supabase/auth-context'
import { safeQueryWithFallback } from '@/lib/resilience'
import { measureAsync } from '@/lib/performance'
import { getIstTodayIso } from '@/lib/dates'
import type { PlanBucket } from '@/lib/plans'

export type { PlanBucket }

export type MembershipPlanItem = {
    id: string
    gym_id: string
    plan_name: string
    price: number
    duration_months: number
    is_active: boolean
    effective_from: string | null
    created_at: string
}

type AuthGymContext = Awaited<ReturnType<typeof getAuthGymContext>>
type SupabaseServerClient = AuthGymContext['supabase']

function normalizeEffectiveFrom(raw: FormDataEntryValue | null): {
    value: string | null
    error?: string
} {
    const trimmed = String(raw ?? '').trim()
    if (!trimmed) return { value: null }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
        return { value: null, error: 'Invalid effective date format (expected YYYY-MM-DD)' }
    }
    return { value: trimmed }
}

async function requireGymContext(requireOwner = false) {
    const auth = await getAuthGymContext()
    if (auth.authStatus === 'auth_timeout' || auth.authStatus === 'context_timeout') {
        return { error: 'Connection delayed while verifying your session. Please retry.' as const }
    }
    const { supabase, user, gym, role } = auth
    if (!user) return { error: 'Unauthorized' as const }
    if (!gym) return { error: 'Gym not found' as const }
    if (requireOwner && role !== 'owner') {
        return { error: 'Unauthorized: Only gym owners can manage plans' as const }
    }
    return { supabase, gymId: gym.id, isOwner: role === 'owner' }
}

function revalidatePlanViews() {
    revalidatePath('/dashboard')
    revalidatePath('/dashboard/plans')
    revalidatePath('/dashboard/members')
}

const fetchCachedPlansByGymId = cache(async (supabase: SupabaseServerClient, gymId: string) => {
    const result = await measureAsync('plans.list', () =>
        safeQueryWithFallback({
            scope: 'plans',
            stage: 'list',
            timeoutMs: 4500,
            fallback: [] as MembershipPlanItem[],
            userMessage: 'Membership plans could not be loaded right now due to a temporary delay. Please reload/retry.',
            userGuidance: 'Reload/retry plans list; other dashboard sections remain unaffected.',
            run: () =>
                supabase
                    .from('membership_plans')
                    .select('id, gym_id, plan_name, price, duration_months, is_active, effective_from, created_at')
                    .eq('gym_id', gymId)
                    .order('created_at', { ascending: false }),
        })
    )

    return { plans: result.data, error: result.error }
})

export async function getMembershipPlans() {
    const ctx = await requireGymContext()
    if ('error' in ctx) return { success: false, data: [] as MembershipPlanItem[], error: ctx.error }

    const { plans, error } = await fetchCachedPlansByGymId(ctx.supabase, ctx.gymId)
    if (error) {
        return { success: false, data: [] as MembershipPlanItem[], error }
    }
    return { success: true, data: plans, error: null }
}

export async function createMembershipPlan(formData: FormData) {
    const ctx = await requireGymContext(true)
    if ('error' in ctx) return { success: false, error: ctx.error }

    const plan_name = String(formData.get('name') || '').trim()
    const price = Number(formData.get('price'))
    const duration_months = Number(formData.get('duration_months'))
    const effective = normalizeEffectiveFrom(formData.get('effective_from'))

    if (effective.error) {
        return { success: false, error: effective.error }
    }

    if (
        !plan_name ||
        !Number.isFinite(price) ||
        price < 0 ||
        !Number.isInteger(duration_months) ||
        duration_months <= 0
    ) {
        return { success: false, error: 'Please fill all required fields correctly' }
    }

    const { error } = await ctx.supabase.from('membership_plans').insert({
        gym_id: ctx.gymId,
        plan_name,
        price,
        duration_months,
        is_active: true,
        effective_from: effective.value,
    })

    if (error) {
        console.error('[Create Plan Error]:', error.message)
        return { success: false, error: error.message }
    }

    revalidatePlanViews()
    return { success: true }
}

export async function updateMembershipPlan(formData: FormData) {
    const ctx = await requireGymContext(true)
    if ('error' in ctx) return { success: false, error: ctx.error }

    const planId = String(formData.get('plan_id') || '').trim()
    const plan_name = String(formData.get('plan_name') || '').trim()
    const price = Number(formData.get('price'))
    const duration_months = Number(formData.get('duration_months'))
    const effective = normalizeEffectiveFrom(formData.get('effective_from'))

    if (effective.error) {
        return { success: false, error: effective.error }
    }

    if (
        !planId ||
        !plan_name ||
        !Number.isFinite(price) ||
        price < 0 ||
        !Number.isInteger(duration_months) ||
        duration_months <= 0
    ) {
        return { success: false, error: 'Invalid parameters' }
    }

    const { error } = await ctx.supabase
        .from('membership_plans')
        .update({
            plan_name,
            price,
            duration_months,
            effective_from: effective.value,
        })
        .eq('id', planId)
        .eq('gym_id', ctx.gymId)

    if (error) {
        console.error('[Update Plan Error]:', error.message)
        return { success: false, error: error.message }
    }

    revalidatePlanViews()
    return { success: true }
}

export async function activatePlanNow(planId: string) {
    const ctx = await requireGymContext(true)
    if ('error' in ctx) return { success: false, error: ctx.error }

    const cleanPlanId = String(planId || '').trim()
    if (!cleanPlanId) return { success: false, error: 'Invalid plan ID' }

    const { error } = await ctx.supabase
        .from('membership_plans')
        .update({ is_active: true, effective_from: null })
        .eq('id', cleanPlanId)
        .eq('gym_id', ctx.gymId)

    if (error) {
        console.error('[Activate Plan Now Error]:', error.message)
        return { success: false, error: error.message }
    }

    revalidatePlanViews()
    return { success: true }
}

export async function togglePlanStatus(planId: string, currentStatus: boolean) {
    const ctx = await requireGymContext(true)
    if ('error' in ctx) return { success: false, error: ctx.error }

    const cleanPlanId = String(planId || '').trim()
    if (!cleanPlanId) return { success: false, error: 'Invalid plan ID' }

    const { error } = await ctx.supabase
        .from('membership_plans')
        .update({ is_active: !currentStatus })
        .eq('id', cleanPlanId)
        .eq('gym_id', ctx.gymId)

    if (error) {
        console.error('[Toggle Status Error]:', error.message)
        return { success: false, error: error.message }
    }

    revalidatePlanViews()
    return { success: true }
}

const DUES_PAGE_SIZE = 1000

// Paged so the ₹ total stays exact beyond the API's per-request row cap
async function getPlanPendingDues(supabase: SupabaseServerClient, gymId: string, planId: string) {
    let count = 0
    let total = 0

    for (;;) {
        const { data, count: matched, error } = await supabase
            .from('subscriptions')
            .select('due_amount', { count: 'exact' })
            .eq('gym_id', gymId)
            .eq('plan_id', planId)
            .gt('due_amount', 0)
            .order('id')
            .range(count, count + DUES_PAGE_SIZE - 1)

        if (error) return { count, total, error }

        for (const row of data ?? []) total += Number(row.due_amount)
        count += data?.length ?? 0

        if (!data?.length || count >= (matched ?? 0)) return { count, total, error: null }
    }
}

function pluralizeSubscriptions(count: number) {
    return count === 1 ? 'subscription' : 'subscriptions'
}

export async function deleteMembershipPlan(planId: string) {
    const ctx = await requireGymContext(true)
    if ('error' in ctx) return { success: false, error: ctx.error }

    const cleanPlanId = String(planId || '').trim()
    if (!cleanPlanId) return { success: false, error: 'Invalid plan ID' }

    const { data: plan, error: planError } = await ctx.supabase
        .from('membership_plans')
        .select('is_active')
        .eq('id', cleanPlanId)
        .eq('gym_id', ctx.gymId)
        .maybeSingle()

    if (planError) {
        console.error('[Plan Lookup Error]:', planError.message)
        return { success: false, error: planError.message }
    }
    if (!plan) {
        return { success: false, error: 'Plan not found. It may already be deleted; please refresh the page.' }
    }
    // A null status is shown as active in the UI, so only an explicit false counts as inactive
    if (plan.is_active !== false) {
        return { success: false, error: 'This plan is still active. Mark it Inactive first, then delete it.' }
    }

    const countSubscriptions = () =>
        ctx.supabase
            .from('subscriptions')
            .select('id', { count: 'exact', head: true })
            .eq('gym_id', ctx.gymId)
            .eq('plan_id', cleanPlanId)

    const [active, dues, history] = await Promise.all([
        countSubscriptions().gte('end_date', getIstTodayIso()),
        getPlanPendingDues(ctx.supabase, ctx.gymId, cleanPlanId),
        countSubscriptions(),
    ])

    const checkError = active.error || dues.error || history.error
    if (checkError) {
        console.error('[Subscription Check Error]:', checkError.message)
        return { success: false, error: checkError.message }
    }

    const activeCount = active.count ?? 0
    if (activeCount > 0 || dues.count > 0) {
        const dueTotal = dues.total.toLocaleString('en-IN', { maximumFractionDigits: 2 })
        return {
            success: false,
            error: `Cannot delete plan: ${activeCount} active ${pluralizeSubscriptions(activeCount)}, ${dues.count} ${pluralizeSubscriptions(dues.count)} with pending dues (₹${dueTotal} due). Keep the plan Inactive.`,
        }
    }

    const historyCount = history.count ?? 0
    if (historyCount > 0) {
        return {
            success: false,
            error: `Cannot permanently delete plan: ${historyCount} past ${pluralizeSubscriptions(historyCount)} still reference it, and the database protects that history (ON DELETE RESTRICT). Keep it Inactive as an archived plan.`,
        }
    }

    // offer_plans links are removed by the DB (ON DELETE CASCADE)
    const { data: deletedRows, error } = await ctx.supabase
        .from('membership_plans')
        .delete()
        .eq('id', cleanPlanId)
        .eq('gym_id', ctx.gymId)
        .eq('is_active', false)
        .select('id')

    if (error) {
        console.error('[Delete Plan Error]:', error.message)
        // 23503: a subscription was added after the checks above
        const message =
            error.code === '23503'
                ? 'Cannot delete plan: other records now reference it. Keep it Inactive.'
                : error.message
        return { success: false, error: message }
    }
    if (!deletedRows?.length) {
        return {
            success: false,
            error: 'Plan was not deleted. It may have been changed or removed, or you may not have permission. Please refresh and try again.',
        }
    }

    revalidatePlanViews()
    return { success: true }
}