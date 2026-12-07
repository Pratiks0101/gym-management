'use server'

import { cache } from "react"
import { getAuthGymContext } from "@/lib/supabase/auth-context"
import { revalidatePath } from "next/cache"

async function requireGymContext() {
    const { supabase, user, gym, role } = await getAuthGymContext()
    if (!user) {
        return { error: "Unauthorized" as const }
    }
    if (!gym) {
        return { error: "Gym not found" as const }
    }
    return {
        supabase,
        gymId: gym.id,
        isOwner: role === 'owner',
    }
}

const fetchCachedPlansForGym = cache(async (gymId: string) => {
    const { supabase } = await getAuthGymContext()
    const { data: plans, error } = await supabase
        .from('membership_plans')
        .select('id, gym_id, plan_name, price, duration_months, is_active, created_at')
        .eq('gym_id', gymId)
        .order('created_at', { ascending: false })

    return { plans: plans || [], error }
})

export async function getMembershipPlans() {
    const ctx = await requireGymContext()
    if ('error' in ctx) {
        return { success: false, data: [], error: ctx.error }
    }

    const { plans, error } = await fetchCachedPlansForGym(ctx.gymId)

    if (error) {
        console.error('[Fetch Plans Error]:', error)
        return { success: false, data: [], error: error.message }
    }

    return { success: true, data: plans, error: null }
}

// Create new membership plan (Owner only)
export async function createMembershipPlan(formData: FormData) {
    const ctx = await requireGymContext()
    if ('error' in ctx) {
        return { success: false, error: ctx.error }
    }
    if (!ctx.isOwner) {
        return { success: false, error: "Unauthorized: Only gym owners can create plans" }
    }

    const plan_name = String(formData.get('name') || '').trim()
    const price = Number(formData.get('price'))
    const duration_months = Number(formData.get('duration_months'))

    if (
        !plan_name ||
        !Number.isFinite(price) ||
        price < 0 ||
        !Number.isInteger(duration_months) ||
        duration_months <= 0
    ) {
        return { success: false, error: "Please fill all required fields correctly" }
    }

    const { error } = await ctx.supabase
        .from('membership_plans')
        .insert({
            gym_id: ctx.gymId,
            plan_name,
            price,
            duration_months,
            is_active: true,
        })

    if (error) {
        console.error("Create Plan Error:", error.message)
        return { success: false, error: error.message }
    }

    revalidatePath('/dashboard/plans')
    revalidatePath('/dashboard/members')
    return { success: true }
}

export async function updateMembershipPlan(formData: FormData) {
    const ctx = await requireGymContext()
    if ('error' in ctx) {
        return { success: false, error: ctx.error }
    }
    if (!ctx.isOwner) {
        return { success: false, error: "Unauthorized: Only gym owners can update plans" }
    }

    const planId = String(formData.get('plan_id') || '').trim()
    const plan_name = String(formData.get('plan_name') || '').trim()
    const price = Number(formData.get('price'))
    const duration_months = Number(formData.get('duration_months'))

    if (
        !planId ||
        !plan_name ||
        !Number.isFinite(price) ||
        price < 0 ||
        !Number.isInteger(duration_months) ||
        duration_months <= 0
    ) {
        return { success: false, error: "Invalid parameters" }
    }

    const { error } = await ctx.supabase
        .from('membership_plans')
        .update({
            plan_name,
            price,
            duration_months,
        })
        .eq('id', planId)
        .eq('gym_id', ctx.gymId)

    if (error) {
        console.error("Update Plan Error:", error.message)
        return { success: false, error: error.message }
    }

    revalidatePath('/dashboard/plans')
    revalidatePath('/dashboard/members')
    return { success: true }
}

export async function togglePlanStatus(planId: string, currentStatus: boolean) {
    const ctx = await requireGymContext()
    if ('error' in ctx) {
        return { success: false, error: ctx.error }
    }
    if (!ctx.isOwner) {
        return { success: false, error: "Unauthorized: Only gym owners can change plan status" }
    }

    const cleanPlanId = String(planId || '').trim()
    if (!cleanPlanId) {
        return { success: false, error: "Invalid plan ID" }
    }

    const { error } = await ctx.supabase
        .from('membership_plans')
        .update({ is_active: !currentStatus })
        .eq('id', cleanPlanId)
        .eq('gym_id', ctx.gymId)

    if (error) {
        console.error("Toggle Status Error:", error.message)
        return { success: false, error: error.message }
    }

    revalidatePath('/dashboard/plans')
    revalidatePath('/dashboard/members')
    return { success: true }
}

export async function deleteMembershipPlan(planId: string) {
    const ctx = await requireGymContext()
    if ('error' in ctx) {
        return { success: false, error: ctx.error }
    }
    if (!ctx.isOwner) {
        return { success: false, error: "Unauthorized: Only gym owners can delete plans" }
    }

    const cleanPlanId = String(planId || '').trim()
    if (!cleanPlanId) {
        return { success: false, error: "Invalid plan ID" }
    }

    const { count, error: countError } = await ctx.supabase
        .from('subscriptions')
        .select('id', { count: 'exact', head: true })
        .eq('plan_id', cleanPlanId)
        .eq('gym_id', ctx.gymId)

    if (countError) {
        console.error("Subscription Check Error:", countError.message)
        return { success: false, error: countError.message }
    }

    if (count && count > 0) {
        return {
            success: false,
            error: "Cannot delete plan: Subscriptions exist under this plan. Please mark it as inactive instead.",
        }
    }

    const { error } = await ctx.supabase
        .from('membership_plans')
        .delete()
        .eq('id', cleanPlanId)
        .eq('gym_id', ctx.gymId)

    if (error) {
        console.error("Delete Plan Error:", error.message)
        return { success: false, error: error.message }
    }

    revalidatePath('/dashboard/plans')
    revalidatePath('/dashboard/members')
    return { success: true }
}