'use server'

import { cache } from 'react'
import { getAuthGymContext } from '@/lib/supabase/auth-context'
import { getIstTodayIso } from '@/lib/dates'
import { safeQueryWithFallback } from '@/lib/resilience'
import { measureAsync } from '@/lib/performance'

export type RevenueTrendPoint = {
    month: string
    revenue: number
}

export type WeeklyAttendancePoint = {
    day: string
    morning: number
    evening: number
    total: number
}

export type DashboardMetricsPayload = {
    activeMembersCount: number
    todayAttendanceCount: number
    monthlyRevenue: number
    revenueTrend: RevenueTrendPoint[]
    weeklyAttendanceTrend: WeeklyAttendancePoint[]
}

const DUMMY_REVENUE_DATA: RevenueTrendPoint[] = [
    { month: 'May', revenue: 15000 },
    { month: 'Jun', revenue: 22000 },
    { month: 'Jul', revenue: 18000 },
    { month: 'Aug', revenue: 28000 },
    { month: 'Sep', revenue: 35000 },
    { month: 'Oct', revenue: 42000 },
]

const DUMMY_WEEKLY_ATTENDANCE_DATA: WeeklyAttendancePoint[] = [
    { day: 'Mon', morning: 25, evening: 20, total: 45 },
    { day: 'Tue', morning: 30, evening: 22, total: 52 },
    { day: 'Wed', morning: 18, evening: 20, total: 38 },
    { day: 'Thu', morning: 22, evening: 26, total: 48 },
    { day: 'Fri', morning: 20, evening: 22, total: 42 },
    { day: 'Sat', morning: 15, evening: 15, total: 30 },
    { day: 'Sun', morning: 10, evening: 8, total: 18 },
]

const EMPTY_METRICS: DashboardMetricsPayload = {
    activeMembersCount: 0,
    todayAttendanceCount: 0,
    monthlyRevenue: 0,
    revenueTrend: [],
    weeklyAttendanceTrend: [],
}

async function resolveVerifiedChartContext(requestedGymId?: string) {
    const auth = await getAuthGymContext()
    if (auth.authStatus === 'auth_timeout' || auth.authStatus === 'context_timeout') {
        return null
    }
    const { supabase, user, gym, role } = auth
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

export const getCachedDashboardMetrics = cache(
    async (gymId?: string, todayStr?: string): Promise<DashboardMetricsPayload> => {
        const ctx = await resolveVerifiedChartContext(gymId)
        if (!ctx) return EMPTY_METRICS

        const safeToday = todayStr || getIstTodayIso()
        const result = await measureAsync('rpc.get_dashboard_metrics', () =>
            safeQueryWithFallback({
                scope: 'dashboard',
                stage: 'metrics_rpc',
                timeoutMs: 4500,
                fallback: null as Record<string, unknown> | null,
                userMessage: 'Dashboard metrics delayed. Please reload/retry.',
                userGuidance: 'Reload/retry KPI cards and charts.',
                run: () =>
                    ctx.supabase.rpc('get_dashboard_metrics', {
                        p_gym_id: ctx.gymId,
                        p_today_str: safeToday,
                    }),
            })
        )

        const raw = result.data
        if (result.error || !raw || typeof raw !== 'object') {
            return EMPTY_METRICS
        }

        const revenueTrend = Array.isArray(raw.revenueTrend)
            ? (raw.revenueTrend as RevenueTrendPoint[])
            : []
        const weeklyAttendanceTrend = Array.isArray(raw.weeklyAttendanceTrend)
            ? (raw.weeklyAttendanceTrend as WeeklyAttendancePoint[])
            : []

        return {
            activeMembersCount: Number(raw.activeMembersCount ?? 0),
            todayAttendanceCount: Number(raw.todayAttendanceCount ?? 0),
            monthlyRevenue: ctx.isOwner ? Number(raw.monthlyRevenue ?? 0) : 0,
            revenueTrend: ctx.isOwner ? revenueTrend : [],
            weeklyAttendanceTrend,
        }
    }
)

export async function getMonthlyRevenueTrend(gymId?: string, useDummy = false) {
    const ctx = await resolveVerifiedChartContext(gymId)
    if (!ctx || !ctx.isOwner) return []

    if (useDummy) return DUMMY_REVENUE_DATA

    const metrics = await getCachedDashboardMetrics(ctx.gymId, getIstTodayIso())
    return metrics.revenueTrend
}

export async function getWeeklyAttendanceTrend(gymId?: string, useDummy = false) {
    const ctx = await resolveVerifiedChartContext(gymId)
    if (!ctx) return []

    if (useDummy) return DUMMY_WEEKLY_ATTENDANCE_DATA

    const metrics = await getCachedDashboardMetrics(ctx.gymId, getIstTodayIso())
    return metrics.weeklyAttendanceTrend
}