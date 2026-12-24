import Link from 'next/link'
import { ArrowLeft, MapPin, Settings } from 'lucide-react'
import { requireDashboardAuth } from '@/lib/supabase/require-dashboard-auth'
import { createAdminClient } from '@/lib/supabase/admin'
import {
    isValidStaticQrToken,
    normalizeAttendanceMode,
} from '@/lib/attendance-mode'
import { StaticQrStandeeClient } from '@/components/attendance/StaticQrStandeeClient'

export default async function StaticQrStandeePage() {
    const auth = await requireDashboardAuth({
        metricLabel: 'dashboard.attendance.standee.page.auth',
        timeoutMessage: 'Session or gym details took too long to respond due to a connection issue. Retry to continue.',
    })

    if (!auth.ok) return auth.fallback

    const { gym, role } = auth.ctx
    const isOwner = role === 'owner'

    // Read-only lookup scoped strictly to the authenticated user's verified gym.id
    // (allows trainer/staff read-only standee view/print without exposing coordinates or write controls)
    const adminSupabase = createAdminClient()
    const { data: standeeRow } = await adminSupabase
        .from('gyms')
        .select('attendance_mode, static_qr_token, static_qr_rotated_at')
        .eq('id', gym.id)
        .maybeSingle()

    const mode = normalizeAttendanceMode(standeeRow?.attendance_mode ?? gym.attendance_mode)
    const staticQrToken = standeeRow?.static_qr_token ?? null
    const staticQrRotatedAt = standeeRow?.static_qr_rotated_at ?? null
    const isConfigured = mode === 'static_gps' && isValidStaticQrToken(staticQrToken)

    if (!isConfigured || !staticQrToken) {
        return (
            <div className="p-6 max-w-2xl mx-auto space-y-6">
                <Link
                    href="/dashboard/attendance"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                >
                    <ArrowLeft className="w-4 h-4" />
                    Back to Attendance
                </Link>

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-4 shadow-sm">
                    <div className="mx-auto w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center border border-amber-200 dark:border-amber-800">
                        <MapPin className="w-6 h-6" />
                    </div>
                    <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                        Static QR Standee Not Active
                    </h1>
                    <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                        {isOwner
                            ? 'Switch your attendance mode to Static QR + GPS Lock and save your gym GPS pin in Settings to generate a printable standee.'
                            : 'Ask your gym owner to enable Static QR + GPS Lock mode and configure the gym GPS location in Settings.'}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                        {isOwner && (
                            <Link
                                href="/dashboard/settings"
                                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
                            >
                                <Settings className="w-4 h-4" />
                                Configure in Settings
                            </Link>
                        )}
                        <Link
                            href="/dashboard/attendance/display"
                            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                            Open Live Rotating QR
                        </Link>
                    </div>
                </div>
            </div>
        )
    }

    return (
        <StaticQrStandeeClient
            gymId={gym.id}
            gymName={gym.name ?? 'Gym'}
            gymLogoUrl={gym.logo_url ?? null}
            staticQrToken={staticQrToken}
            staticQrRotatedAt={staticQrRotatedAt}
            isOwner={isOwner}
        />
    )
}
