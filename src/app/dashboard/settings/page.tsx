import { requireDashboardAuth } from '@/lib/supabase/require-dashboard-auth'
import { SettingsClient } from '@/components/settings/SettingsClient'

export default async function DashboardSettingsPage() {
    const auth = await requireDashboardAuth({
        metricLabel: 'dashboard.settings.page.auth',
        requireRole: 'owner',
        accessDeniedMessage: 'Only gym owners can access gym settings.',
        timeoutMessage: 'Session or gym details took too long to respond due to a connection issue. Retry to continue.',
    })

    if (!auth.ok) return auth.fallback

    const { user, gym } = auth.ctx

    return (
        <div className="p-5 sm:p-6 space-y-6 max-w-4xl mx-auto">
            <div>
                <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
                    Settings
                </h1>
                <p className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm mt-1">
                    Manage your gym profile and owner account security.
                </p>
            </div>

            <SettingsClient
                userEmail={user.email ?? ''}
                gym={{
                    id: gym.id,
                    name: gym.name ?? '',
                    phone: gym.phone ?? '',
                    email: user.email ?? '',
                    logo_url: gym.logo_url ?? null,
                    banner_url: gym.banner_url ?? null,
                    is_onboarded: Boolean(gym.is_onboarded),
                }}
            />
        </div>
    )
}