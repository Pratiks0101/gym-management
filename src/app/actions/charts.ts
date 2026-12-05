'use server'

import { getAuthGymContext } from '@/lib/supabase/auth-context'
import { addDaysToIso, getLocalTodayIso } from '@/lib/dates'
import { subMonths, format, startOfMonth, endOfMonth } from 'date-fns'

const DUMMY_REVENUE_DATA = [
    { month: 'May', revenue: 15000 },
    { month: 'Jun', revenue: 22000 },
    { month: 'Jul', revenue: 18000 },
    { month: 'Aug', revenue: 28000 },
    { month: 'Sep', revenue: 35000 },
    { month: 'Oct', revenue: 42000 },
]

const DUMMY_WEEKLY_ATTENDANCE_DATA = [
    { day: 'Mon', morning: 25, evening: 20, total: 45 },
    { day: 'Tue', morning: 30, evening: 22, total: 52 },
    { day: 'Wed', morning: 18, evening: 20, total: 38 },
    { day: 'Thu', morning: 22, evening: 26, total: 48 },
    { day: 'Fri', morning: 20, evening: 22, total: 42 },
    { day: 'Sat', morning: 15, evening: 15, total: 30 },
    { day: 'Sun', morning: 10, evening: 8, total: 18 },
]

function getIstDateKey(dateInput: Date | string): string {
    const dt = typeof dateInput === 'string' ? new Date(dateInput) : dateInput
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(dt)

    const year = parts.find((p) => p.type === 'year')?.value ?? '1970'
    const month = parts.find((p) => p.type === 'month')?.value ?? '01'
    const day = parts.find((p) => p.type === 'day')?.value ?? '01'
    return `${year}-${month}-${day}`
}

function getIstHour(isoTimestamp: string): number {
    const hourPart = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        hour12: false,
    }).format(new Date(isoTimestamp))
    const hour = Number(hourPart)
    return hour === 24 ? 0 : hour
}

function getWeekdayShortLabel(isoDate: string): string {
    const [y, m, d] = isoDate.split('-').map(Number)
    return new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Kolkata',
        weekday: 'short',
    }).format(new Date(Date.UTC(y, m - 1, d, 12, 0, 0)))
}

async function resolveVerifiedChartContext(requestedGymId?: string) {
    const { supabase, user, gym } = await getAuthGymContext()
    if (!user || !gym) {
        return null
    }
    if (requestedGymId && requestedGymId !== gym.id) {
        return null
    }

    const { data: ownedGym } = await supabase
        .from('gyms')
        .select('id')
        .eq('id', gym.id)
        .eq('owner_id', user.id)
        .maybeSingle()

    return {
        supabase,
        gymId: gym.id,
        isOwner: !!ownedGym,
    }
}

/**
 * Revenue Chart Action (Payments Table) - Owner-only + O(1) Lookup Map
 */
export async function getMonthlyRevenueTrend(gymId?: string, useDummy = false) {
    const ctx = await resolveVerifiedChartContext(gymId)
    if (!ctx || !ctx.isOwner) return []

    if (useDummy) return DUMMY_REVENUE_DATA

    const { supabase, gymId: verifiedGymId } = ctx

    const last6Months = Array.from({ length: 6 }).map((_, i) => {
        const d = subMonths(new Date(), 5 - i)
        return {
            monthLabel: format(d, 'MMM'),
            monthYearKey: format(d, 'yyyy-MM'),
        }
    })

    const startDate = startOfMonth(subMonths(new Date(), 5)).toISOString()
    const endDate = endOfMonth(new Date()).toISOString()

    const { data: payments, error } = await supabase
        .from('payments')
        .select('amount_paid, created_at')
        .eq('gym_id', verifiedGymId)
        .gte('created_at', startDate)
        .lte('created_at', endDate)

    const validPayments = (!error && payments) ? payments : []

    const revenueMap: Record<string, number> = {}
    for (const p of validPayments) {
        if (!p.created_at) continue
        const key = p.created_at.slice(0, 7)
        revenueMap[key] = (revenueMap[key] || 0) + Number(p.amount_paid || 0)
    }

    return last6Months.map(m => ({
        month: m.monthLabel,
        revenue: revenueMap[m.monthYearKey] || 0
    }))
}

/**
 * Weekly Attendance Trend - Verified Gym Context + Pre-aggregated Dictionary Map
 */
export async function getWeeklyAttendanceTrend(gymId?: string, useDummy = false) {
    const ctx = await resolveVerifiedChartContext(gymId)
    if (!ctx) return []

    if (useDummy) return DUMMY_WEEKLY_ATTENDANCE_DATA

    const { supabase, gymId: verifiedGymId } = ctx

    const anchorTodayIso = getIstDateKey(new Date()) || getLocalTodayIso()
    const last7Days = Array.from({ length: 7 }).map((_, i) => {
        const dateStr = addDaysToIso(anchorTodayIso, i - 6)
        return {
            dateStr,
            dayLabel: getWeekdayShortLabel(dateStr),
        }
    })

    const startDate = new Date(`${last7Days[0].dateStr}T00:00:00+05:30`).toISOString()
    const endDate = new Date(`${last7Days[last7Days.length - 1].dateStr}T23:59:59.999+05:30`).toISOString()

    const { data: attendance, error } = await supabase
        .from('attendance')
        .select('id, check_in_time')
        .eq('gym_id', verifiedGymId)
        .gte('check_in_time', startDate)
        .lte('check_in_time', endDate)

    const validAttendance = (!error && attendance) ? attendance : []

    const attendanceMap: Record<string, { morning: number; evening: number }> = {}

    for (const record of validAttendance) {
        if (!record.check_in_time) continue
        const dateKey = getIstDateKey(record.check_in_time)

        if (!attendanceMap[dateKey]) {
            attendanceMap[dateKey] = { morning: 0, evening: 0 }
        }

        const hour = getIstHour(record.check_in_time)
        if (hour < 12) {
            attendanceMap[dateKey].morning++
        } else {
            attendanceMap[dateKey].evening++
        }
    }

    return last7Days.map((day) => {
        const counts = attendanceMap[day.dateStr] || { morning: 0, evening: 0 }
        return {
            day: day.dayLabel,
            morning: counts.morning,
            evening: counts.evening,
            total: counts.morning + counts.evening,
        }
    })
}