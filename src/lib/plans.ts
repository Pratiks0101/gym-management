import { getIstTodayIso } from '@/lib/dates'

export type PlanBucket = 'active' | 'scheduled' | 'inactive'

export type PlanBucketInput = {
    is_active: boolean
    effective_from?: string | null
}

export function getPlanBucket(
    plan: PlanBucketInput,
    todayIso: string = getIstTodayIso()
): PlanBucket {
    if (!plan.is_active) return 'inactive'
    if (plan.effective_from && plan.effective_from > todayIso) return 'scheduled'
    return 'active'
}