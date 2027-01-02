import { addDaysToIso } from '@/lib/dates'

export type PaymentTimeRange = 'today' | 'week' | 'month' | 'all' | 'custom'

function isIsoCalendarDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number(value.slice(0, 4)) < 1000) return false
    const date = new Date(`${value}T00:00:00Z`)
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function isValidCustomDateRange(fromDate: string, toDate: string): boolean {
    return isIsoCalendarDate(fromDate) && isIsoCalendarDate(toDate) && fromDate <= toDate
}

const paymentDateFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
})

function getPaymentIstIso(createdAt: string): string | null {
    const paymentDate = new Date(createdAt)
    if (Number.isNaN(paymentDate.getTime())) return null
    return paymentDateFormatter.format(paymentDate)
}

export function isPaymentInDateRange(
    createdAt: string,
    timeRange: PaymentTimeRange,
    todayIst: string,
    customRange?: { fromDate: string; toDate: string },
): boolean {
    if (timeRange === 'all') return true

    if (timeRange === 'custom' && (!customRange || !isValidCustomDateRange(customRange.fromDate, customRange.toDate))) {
        return false
    }

    const paymentIstIso = getPaymentIstIso(createdAt)
    if (!paymentIstIso) return false

    if (timeRange === 'custom') {
        return !!customRange && paymentIstIso >= customRange.fromDate && paymentIstIso <= customRange.toDate
    }
    if (timeRange === 'today') return paymentIstIso === todayIst
    if (timeRange === 'month') return paymentIstIso.slice(0, 7) === todayIst.slice(0, 7)

    const [year, month, day] = todayIst.split('-').map(Number)
    const istWeekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
    const daysSinceMonday = (istWeekday + 6) % 7
    const weekStartIso = addDaysToIso(todayIst, -daysSinceMonday)
    return paymentIstIso >= weekStartIso
}
