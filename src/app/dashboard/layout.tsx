import { getAuthGymContext } from '@/lib/supabase/auth-context'
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import { DashboardLayoutClient} from '@/components/shared/DashboardLayoutClient'
import { AuthRetryScreen } from '@/components/auth/AuthRetryScreen'

export default async function DashboardLayout({
    children,
}: {
    children: React.ReactNode
}) {
    const { user, gym, role, staffName, authStatus } = await getAuthGymContext()

    if (authStatus === 'auth_timeout' || authStatus === 'context_timeout') {
        return (
            <AuthRetryScreen
                message={
                    authStatus === 'auth_timeout'
                        ? 'Session verification delayed due to a slow internet connection. Retry to continue.'
                        : 'Gym and staff details delayed due to a slow internet connection. Retry to continue.'
                }
            />
        )
    }

    if (!user) {
        redirect('/login')
    }

    if (!gym || !role) {
        redirect('/access-pending')
    }

    const cookieStore = await cookies()
    const defaultOpen = cookieStore.get("sidebar_state")?.value === "true"


    return (
        <DashboardLayoutClient
            gymName={gym?.name || 'Gym Workspace'}
            userEmail={user.email || ''}
            role={role}
            staffName={staffName}
            logoUrl={gym?.logo_url || null}
            bannerUrl={gym?.banner_url || null}
            defaultOpen={defaultOpen}
        >
            {children}
        </DashboardLayoutClient>
    )
}