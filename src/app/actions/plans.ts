'use server'

import { cache } from 'react'
import { revalidatePath } from 'next/cache'
import { getAuthGymContext } from '@/lib/supabase/auth-context'
import { safeQueryWithFallback } from '@/lib/resilience'
import { measureAsync } from '@/lib/performance'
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

export async function deleteMembershipPlan(planId: string) {
    const ctx = await requireGymContext(true)
    if ('error' in ctx) return { success: false, error: ctx.error }

    const cleanPlanId = String(planId || '').trim()
    if (!cleanPlanId) return { success: false, error: 'Invalid plan ID' }

    const todayIso = new Date().toISOString().slice(0, 10)

    const { count, error: countError } = await ctx.supabase
        .from('subscriptions')
        .select('id', { count: 'exact', head: true })
        .eq('gym_id', ctx.gymId)
        .eq('plan_id', cleanPlanId)
        .gte('end_date', todayIso)

    if (countError) {
        console.error('[Subscription Check Error]:', countError.message)
        return { success: false, error: countError.message }
    }

    if (count && count > 0) {
        return {
            success: false,
            error: 'Cannot delete plan: Subscriptions exist under this plan. Please mark it as inactive instead.',
        }
    }

    // Remove any offer_plans links if the DB does not cascade on delete
    await ctx.supabase
        .from('offer_plans')
        .delete()
        .eq('gym_id', ctx.gymId)
        .eq('plan_id', cleanPlanId)

    const { error } = await ctx.supabase
        .from('membership_plans')
        .delete()
        .eq('id', cleanPlanId)
        .eq('gym_id', ctx.gymId)

    if (error) {
        console.error('[Delete Plan Error]:', error.message)
        return { success: false, error: error.message }
    }

    revalidatePlanViews()
    return { success: true }
}