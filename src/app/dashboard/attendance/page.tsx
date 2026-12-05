import { getAuthGymContext } from "@/lib/supabase/auth-context"
import { getLocalTodayIso } from "@/lib/dates"
import { AttendanceClientView } from "@/components/AttendanceClientView"
import { redirect } from "next/navigation"

export default async function AttendancePage() {
    const { supabase, user, gym, role } = await getAuthGymContext()
    if (!user) redirect('/login')
    if (!gym || !role) redirect('/access-pending')
    
    const todayStr = getLocalTodayIso()
    const startOfDayIso = new Date(`${todayStr}T00:00:00+05:30`).toISOString()

    // Parallel fetch: Members, Today's Check-ins, AND Initial Recent Logs directly on server
    const [membersRes, attendanceRes, recentLogsRes] = await Promise.all([
        supabase
            .from('members')
            .select('id, full_name, phone, status')
            .eq('gym_id', gym.id)
            .order('full_name', { ascending: true }),
        supabase
            .from('attendance')
            .select('member_id')
            .eq('gym_id', gym.id)
            .gte('check_in_time', startOfDayIso),
        supabase
            .from('attendance')
            .select('id, check_in_time, members(full_name, phone)')
            .eq('gym_id', gym.id)
            .gte('check_in_time', startOfDayIso)
            .order('check_in_time', { ascending: false })
            .limit(10)
    ])

    const initialMembers = membersRes.data || []
    const initialCheckedIn = attendanceRes.data ? attendanceRes.data.map(a => a.member_id) : []
    const initialLogs = (recentLogsRes.data || []).flatMap(log => {
        const member = Array.isArray(log.members) ? log.members[0] : log.members
        return member ? [{ ...log, members: member }] : []
    })

    return (
        <AttendanceClientView 
            gymId={gym.id} 
            initialMembers={initialMembers} 
            initialCheckedIn={initialCheckedIn} 
            initialLogs={initialLogs}
        />
    )
}