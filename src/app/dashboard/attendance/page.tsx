import { requireDashboardAuth } from "@/lib/supabase/require-dashboard-auth"
import { getIstTodayIso } from "@/lib/dates"
import { AttendanceClientView } from "@/components/AttendanceClientView"

export default async function AttendancePage() {
    const auth = await requireDashboardAuth({
        metricLabel: 'dashboard.attendance.page.auth',
        timeoutMessage: 'Session or gym details took too long to respond due to a connection issue. Retry to continue.',
    })

    if (!auth.ok) return auth.fallback

    const { supabase, gym } = auth.ctx

    const todayStr = getIstTodayIso()
    const startOfDayIso = new Date(`${todayStr}T00:00:00+05:30`).toISOString()

    // Parallel fetch: Members AND Today's Attendance (used for both checked-in set & recent logs)
    const [membersRes, todayAttendanceRes] = await Promise.all([
        supabase
            .from('members')
            .select('id, full_name, phone, status')
            .eq('gym_id', gym.id)
            .order('full_name', { ascending: true }),
        supabase
            .from('attendance')
            .select('id, member_id, check_in_time, members(full_name, phone)')
            .eq('gym_id', gym.id)
            .gte('check_in_time', startOfDayIso)
            .order('check_in_time', { ascending: false }),
    ])

    const initialMembers = membersRes.data || []
    const attendanceRows = todayAttendanceRes.data || []

    const checkedInSet = new Set<string>()
    const initialLogs: Array<{
        id: string
        check_in_time: string
        members: { full_name: string; phone: string }
    }> = []

    for (const row of attendanceRows) {
        if (row.member_id) {
            checkedInSet.add(String(row.member_id))
        }
        if (initialLogs.length < 10) {
            const member = Array.isArray(row.members) ? row.members[0] : row.members
            if (member) {
                initialLogs.push({
                    id: row.id,
                    check_in_time: row.check_in_time,
                    members: { ...member, phone: member.phone ?? '' },
                })
            }
        }
    }

    const initialCheckedIn = Array.from(checkedInSet)

    return (
        <AttendanceClientView
            gymId={gym.id}
            initialMembers={initialMembers}
            initialCheckedIn={initialCheckedIn}
            initialLogs={initialLogs}
        />
    )
}