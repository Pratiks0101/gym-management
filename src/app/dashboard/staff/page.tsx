import { redirect } from 'next/navigation'
import { getAuthGymContext } from '@/lib/supabase/auth-context'
import { createAdminClient } from '@/lib/supabase/admin'
import { StaffManagerClient, type StaffMemberRow } from '@/components/StaffManagerClient'

export default async function StaffPage() {
    const { user, gym, role } = await getAuthGymContext()

    if (!user) redirect('/login')
    if (!gym || !role) redirect('/access-pending')
    if (role !== 'owner') redirect('/dashboard')

    const adminClient = createAdminClient()
    const { data, error } = await adminClient
        .from('staff')
        .select('id, gym_id, user_id, full_name, phone, role, specialization, is_active, created_at')
        .eq('gym_id', gym.id)
        .order('created_at', { ascending: false })

    const rawRows = data || []

    // Fetch login email for each linked auth user in parallel
    const emailEntries = await Promise.all(
        rawRows.map(async (row) => {
            if (!row.user_id) return [String(row.id), null] as const
            const { data: authData } = await adminClient.auth.admin.getUserById(String(row.user_id))
            return [String(row.id), authData?.user?.email ?? null] as const
        })
    )
    const emailByStaffId = new Map<string, string | null>(emailEntries)

    const staffList: StaffMemberRow[] = rawRows.map((row) => {
        const id = String(row.id)
        return {
            id,
            gym_id: String(row.gym_id),
            user_id: row.user_id ? String(row.user_id) : null,
            full_name: String(row.full_name || ''),
            email: emailByStaffId.get(id) ?? null,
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