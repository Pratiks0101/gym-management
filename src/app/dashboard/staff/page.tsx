import { requireDashboardAuth } from '@/lib/supabase/require-dashboard-auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { StaffManagerClient, type StaffMemberRow } from '@/components/StaffManagerClient'

async function mapWithConcurrency<T, R>(
    items: T[],
    concurrency: number,
    worker: (item: T) => Promise<R>
): Promise<R[]> {
    const results: R[] = new Array(items.length)
    let nextIndex = 0

    async function runWorker() {
        while (nextIndex < items.length) {
            const current = nextIndex++
            results[current] = await worker(items[current])
        }
    }

    const workers = Array.from(
        { length: Math.min(concurrency, items.length) },
        () => runWorker()
    )
    await Promise.all(workers)
    return results
}

export default async function StaffPage() {
    const auth = await requireDashboardAuth({
        metricLabel: 'dashboard.staff.page.auth',
        requireRole: 'owner',
        accessDeniedMessage: 'Only gym owners can manage staff and trainers.',
        timeoutMessage: 'Session or gym details took too long to respond due to a connection issue. Retry to continue.',
    })

    if (!auth.ok) return auth.fallback

    const { gym } = auth.ctx

    const adminClient = createAdminClient()
    const { data, error } = await adminClient
        .from('staff')
        .select('id, gym_id, user_id, full_name, phone, role, specialization, is_active, created_at')
        .eq('gym_id', gym.id)
        .order('created_at', { ascending: false })

    if (error) {
        console.log('[STAFF SELECT ERROR]', {
            message: error.message,
            code: error.code,
            details: error.details,
            hint: error.hint,
        })
    }

    const rawRows = data || []
    const neededUserIds = Array.from(
        new Set(
            rawRows
                .map((row) => (row.user_id ? String(row.user_id) : null))
                .filter((id): id is string => Boolean(id))
        )
    )

    const emailByUserId = new Map<string, string | null>()
    if (neededUserIds.length > 0) {
        const entries = await mapWithConcurrency(neededUserIds, 5, async (userId) => {
            try {
                const { data: userRes, error: userErr } = await adminClient.auth.admin.getUserById(userId)
                if (userErr || !userRes?.user) return [userId, null] as const
                return [userId, userRes.user.email ?? null] as const
            } catch {
                return [userId, null] as const
            }
        })

        for (const [userId, email] of entries) {
            emailByUserId.set(userId, email)
        }
    }

    const staffList: StaffMemberRow[] = rawRows.map((row) => {
        const id = String(row.id)
        const userId = row.user_id ? String(row.user_id) : null
        return {
            id,
            gym_id: String(row.gym_id),
            user_id: userId,
            full_name: String(row.full_name || ''),
            email: userId ? (emailByUserId.get(userId) ?? null) : null,
            phone: row.phone ? String(row.phone) : null,
            role: row.role ? String(row.role) : 'trainer',
            specialization: row.specialization ? String(row.specialization) : null,
            is_active: Boolean(row.is_active),
            created_at: String(row.created_at || ''),
        }
    })

    return (
        <div className="p-4 sm:p-6 space-y-6 max-w-7xl mx-auto">
            <div>
                <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
                    Staff & Trainers
                </h1>
                <p className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm mt-1">
                    Create trainer login accounts, manage floor access, and maintain your gym team.
                </p>
            </div>

            {error && (
                <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-sm border border-rose-200 dark:border-rose-900/60">
                    Failed to load staff records: {error.message}
                </div>
            )}

            <StaffManagerClient initialStaff={staffList} />
        </div>
    )
}