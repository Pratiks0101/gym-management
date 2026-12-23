'use server'

import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { getAuthGymContext } from '@/lib/supabase/auth-context'

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/

export type UpdateGymProfileInput = {
    name: string
    phone: string
    logo_url?: string | null
    banner_url?: string | null
}

function sanitizeUrl(raw?: string | null): string | null {
    if (!raw) return null
    const trimmed = raw.trim()
    if (!trimmed) return null
    try {
        const parsed = new URL(trimmed)
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            return parsed.toString()
        }
        return null
    } catch {
        return null
    }
}

export async function updateGymProfile(input: UpdateGymProfileInput) {
    const auth = await getAuthGymContext()
    if (auth.authStatus === 'auth_timeout' || auth.authStatus === 'context_timeout') {
        return { success: false, error: 'Connection delayed while verifying your session. Please retry.' }
    }
    const { supabase, user, gym, role } = auth
    if (!user || !gym || role !== 'owner') {
        return { success: false, error: 'Unauthorized: Only gym owners can update the profile' }
    }

    const name = input.name.trim()
    if (!name) {
        return { success: false, error: 'Name is required' }
    }
    if (name.length > 120) {
        return { success: false, error: 'Name cannot exceed 120 characters' }
    }

    const phone = input.phone.trim().slice(0, 30)
    const logoUrl = sanitizeUrl(input.logo_url)
    const bannerUrl = sanitizeUrl(input.banner_url)

    const { error } = await supabase
        .from('gyms')
        .update({
            name,
            phone: phone || null,
            logo_url: logoUrl,
            banner_url: bannerUrl,
        })
        .eq('id', gym.id)
        .eq('owner_id', user.id)

    if (error) {
        console.error('Failed to update gym profile:', error)
        return { success: false, error: error.message }
    }

    const { error: receiptSyncError } = await supabase
        .from('receipt_settings')
        .update({
            gym_name: name,
            phone: phone || '',
            logo_url: logoUrl,
        })
        .eq('gym_id', gym.id)
        
    if (receiptSyncError) {
        console.error('Failed to sync receipt settings with gym profile:', receiptSyncError)
    }
    revalidatePath('/dashboard')
    revalidatePath('/dashboard/posters')
    revalidatePath('/dashboard/settings')
    revalidatePath('/dashboard/receipt-settings')

    return { success: true, message: 'Gym profile updated successfully' }
}

export async function updateGymEmail(newEmail: string) {
    const auth = await getAuthGymContext()
    if (auth.authStatus === 'auth_timeout' || auth.authStatus === 'context_timeout') {
        return { success: false, error: 'Connection delayed while verifying your session. Please retry.' }
    }
    const { supabase, user, role } = auth
    if (!user || role !== 'owner') {
        return { success: false, error: 'Unauthorized: Only gym owners can update the email' }
    }

    const normalizedEmail = newEmail.trim().toLowerCase()
    if (!normalizedEmail || normalizedEmail.includes(' ') || !EMAIL_REGEX.test(normalizedEmail)) {
        return { success: false, error: 'Invalid email address' }
    }

    if (normalizedEmail === (user.email ?? '').toLowerCase()) {
        return { success: false, error: 'The new email address is the same as the current one' }
    }

    const headerList = await headers()
    const origin = headerList.get('origin') || process.env.NEXT_PUBLIC_SITE_URL || 'https://app.gymchakra.co.in'

    const { error } = await supabase.auth.updateUser(
        { email: normalizedEmail },
        { emailRedirectTo: `${origin}/auth/callback?next=/dashboard/settings` }
    )

    if (error) {
        console.error('Failed to update gym email:', error)
        return { success: false, error: error.message }
    }
    return { success: true, message: `Verification email sent to ${normalizedEmail}. Confirm it to complete email change.` }
}

export async function updateGymPassword(newPassword: string, confirmPassword: string) {
    const auth = await getAuthGymContext()
    if (auth.authStatus === 'auth_timeout' || auth.authStatus === 'context_timeout') {
        return { success: false, error: 'Connection delayed while verifying your session. Please retry.' }
    }
    const { supabase, user, role } = auth
    if (!user || role !== 'owner') {
        return { success: false, error: 'Unauthorized: Only gym owners can update the password' }
    }

    if (!newPassword || newPassword.length < 6) {
        return { success: false, error: 'Password must be at least 6 characters long' }
    }

    if (newPassword !== confirmPassword) {
        return { success: false, error: 'Passwords do not match' }
    }

    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (error) {
        console.error('Failed to update gym password:', error)
        return { success: false, error: error.message }
    }
    return { success: true, message: 'Password updated successfully' }
}