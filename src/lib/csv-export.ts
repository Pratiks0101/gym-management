import { getIstTodayIso, formatIsoToDDMMYYYY } from '@/lib/dates'
import { getAuthGymContext } from '@/lib/supabase/auth-context'

export async function requireExportOwner() {
    const auth = await getAuthGymContext()
    if (auth.authStatus === 'auth_timeout' || auth.authStatus === 'context_timeout') {
        return { error: Response.json({ error: 'Session verification timed out. Please retry.' }, { status: 503 }) }
    }
    if (!auth.user) {
        return { error: Response.json({ error: 'Please sign in to export.' }, { status: 401 }) }
    }
    if (!auth.gym || auth.role !== 'owner') {
        return { error: Response.json({ error: 'Only gym owners can export data.' }, { status: 403 }) }
    }
    return { supabase: auth.supabase, gymId: auth.gym.id }
}

type PageResult<T> = {
    data: T[] | null
    error: { message: string } | null
}

export async function fetchAllPages<T extends { id: string }>(
    fetchPage: (after: string | null) => PromiseLike<PageResult<T>>
): Promise<T[]> {
    const rows: T[] = []
    let after: string | null = null
    for (;;) {
        const { data, error } = await fetchPage(after)
        if (error) throw new Error(error.message)
        if (!data) throw new Error('Export query returned no data')
        if (!data.length) return rows
        rows.push(...data)
        const lastId = data[data.length - 1].id
        if (lastId === after) throw new Error('Export pagination did not advance')
        after = lastId
    }
}

export function formatExportDate(value: string | null | undefined): string {
    if (!value) return ''
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return formatIsoToDDMMYYYY(value)
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) throw new Error('Invalid date in export data')
    return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata' }).format(date)
}

export function csvResponse(csv: string, name: 'members' | 'plans'): Response {
    const today = formatIsoToDDMMYYYY(getIstTodayIso()).replaceAll('/', '-')
    return new Response(csv, {
        headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="gymchakra-${name}-${today}.csv"`,
            'Cache-Control': 'private, no-store',
            'X-Content-Type-Options': 'nosniff',
        },
    })
}
