import { getAuthGymContext } from '@/lib/supabase/auth-context'
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import { DashboardLayoutClient} from '@/components/shared/DashboardLayoutClient'

export default async function DashboardLayout({
    children,
}: {
    children: React.ReactNode
}) {
    const { user, gym } = await getAuthGymContext()

    if (!user) {
        redirect('/login')
    }

    if (!gym) {
        redirect('/signup')
    }

    const cookieStore = await cookies()
    const defaultOpen = cookieStore.get("sidebar_state")?.value === "true"


    return (
        <DashboardLayoutClient
            gymName={gym?.name || 'Gym Workspace'}
            ownerEmail={user.email || ''}
            logoUrl={gym?.logo_url || null}
            bannerUrl={gym?.banner_url || null}
            defaultOpen={defaultOpen}
        >
            {children}
        </DashboardLayoutClient>
    )
}