import { getIstTodayIso } from '@/lib/dates'

export type MemberStatus = 'ACTIVE' | 'EXPIRING_SOON' | 'EXPIRED'

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function toUtcDayNumber(isoDate: string): number | null {
    const clean = isoDate.trim().slice(0, 10)
    if (!ISO_DATE_RE.test(clean)) return null
    const [y, m, d] = clean.split('-').map(Number)
    const utcMs = Date.UTC(y, m - 1, d)
    const check = new Date(utcMs)
    if (
        check.getUTCFullYear() !== y ||
        check.getUTCMonth() !== m - 1 ||
        check.getUTCDate() !== d
    ) {
        return null
    }
    return Math.floor(utcMs / (1000 * 60 * 60 * 24))
}

export function getMemberStatus(validTillDateStr: string | null) {
    if (!validTillDateStr) {
        return {
            status: 'EXPIRED' as MemberStatus,
            badgeColor: 'bg-red-100 text-red-800 border-red-200',
            badgeText: 'Expired',
            dayRemaining: 0,
        }
    }

    const todayIso = getIstTodayIso()
    const todayDay = toUtcDayNumber(todayIso)

    let validTillIso: string | null = null
    const trimmed = validTillDateStr.trim()
    if (ISO_DATE_RE.test(trimmed.slice(0, 10)) && trimmed.length === 10) {
        validTillIso = trimmed
    } else {
        const parsed = new Date(trimmed)
        if (!Number.isNaN(parsed.getTime())) {
            validTillIso = getIstTodayIso(parsed)
        }
    }

    const validTillDay = validTillIso ? toUtcDayNumber(validTillIso) : null
    if (todayDay === null || validTillDay === null) {
        return {
            status: 'EXPIRED' as MemberStatus,
            badgeColor: 'bg-red-100 text-red-800 border-red-200',
            badgeText: 'Expired',
            dayRemaining: 0,
        }
    }

    const dayRemaining = validTillDay - todayDay

    if (dayRemaining < 0) {
        return {
            status: 'EXPIRED' as MemberStatus,
            badgeColor: 'bg-red-100 text-red-800 border-red-200',
            badgeText: 'Expired',
            dayRemaining: 0,
        }
    }

    if (dayRemaining <= 7) {
        return {
            status: 'EXPIRING_SOON' as MemberStatus,
            badgeColor: 'bg-amber-100 text-amber-800 border-amber-200',
            badgeText: `Expires in ${dayRemaining}d`,
            dayRemaining,
        }
    }

    return {
        status: 'ACTIVE' as MemberStatus,
        badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        badgeText: 'Active',
        dayRemaining,
    }
}