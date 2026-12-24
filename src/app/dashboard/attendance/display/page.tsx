import { requireDashboardAuth } from "@/lib/supabase/require-dashboard-auth"
import { createAdminClient } from "@/lib/supabase/admin"
import { normalizeAttendanceMode } from "@/lib/attendance-mode"
import { DeskDisplayClient } from "@/components/DeskDisplayClient"

function createSessionValues() {
    const timestamp = Date.now()
    const randomSalt = Math.random().toString(36).substring(2, 8)
    return { timestamp, randomSalt }
}

export default async function DeskDisplayPage() {
    const auth = await requireDashboardAuth({
        metricLabel: 'dashboard.attendance.display.page.auth',
        timeoutMessage: 'Session or gym details took too long to respond due to a connection issue. Retry to continue.',
    })

    if (!auth.ok) return auth.fallback

    const { gym, role } = auth.ctx
    const showStaticModeNotice = normalizeAttendanceMode(gym.attendance_mode) === 'static_gps'

    const adminSupabase = createAdminClient()
    const { timestamp, randomSalt } = createSessionValues()
    const initialToken = `gym_${gym.id}_${timestamp}_${randomSalt}`
    const expiresAt = new Date(timestamp + 5 * 60 * 1000).toISOString()

    const { error } = await adminSupabase.from('qr_sessions').insert({
        gym_id: gym.id,
        token: initialToken,
        expires_at: expiresAt,
    })

    if (error) {
        console.error('[DeskDisplayPage qr_sessions insert error]:', error.message)
    }

    return (
        <DeskDisplayClient
            gymId={gym.id}
            initialToken={initialToken}
            showStaticModeNotice={showStaticModeNotice}
            isOwner={role === 'owner'}
        />
    )
}