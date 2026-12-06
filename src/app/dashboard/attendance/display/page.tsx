import { getAuthGymContext } from "@/lib/supabase/auth-context"
import { createAdminClient } from "@/lib/supabase/admin"
import { redirect } from "next/navigation"
import { DeskDisplayClient } from "@/components/DeskDisplayClient"

function createSessionValues() {
    const timestamp = Date.now()
    const randomSalt = Math.random().toString(36).substring(2, 8)
    return { timestamp, randomSalt }
}

export default async function DeskDisplayPage() {
    const { user, gym, role } = await getAuthGymContext()
    if (!user) redirect('/login')
    if (!gym || !role) redirect('/access-pending')


    const adminSupabase = createAdminClient()
    const { timestamp, randomSalt } = createSessionValues()
    const initialToken = `gym_${gym.id}_${timestamp}_${randomSalt}`
    const expiresAt = new Date(timestamp + 5 * 60 * 1000).toISOString()

    const {error } = await adminSupabase.from('qr_sessions').insert({
        gym_id: gym.id,
        token: initialToken,
        expires_at: expiresAt,
    })

    if (error) {
        console.error('[DeskDispplayPage qr_sessions insert error]:', error.message)
    }

    return <DeskDisplayClient gymId={gym.id} initialToken={initialToken} />
}