'use server'

import { randomBytes } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { getAuthGymContext } from '@/lib/supabase/auth-context'
import {
    DEFAULT_CHECKIN_RADIUS_METERS,
    isValidLatitude,
    isValidLongitude,
    isValidRadiusMeters,
    isValidStaticQrToken,
    type AttendanceMode,
} from '@/lib/attendance-mode'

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

export type UpdateAttendanceSettingsInput = {
    attendance_mode: AttendanceMode
    latitude: number | null
    longitude: number | null
    checkin_radius_meters: number
}

function generateStaticQrToken(): string {
    return randomBytes(24).toString('base64url')
}

export async function updateAttendanceSettings(input: UpdateAttendanceSettingsInput) {
    const auth = await getAuthGymContext()
    if (auth.authStatus === 'auth_timeout' || auth.authStatus === 'context_timeout') {
        return { success: false as const, error: 'Connection delayed while verifying your session. Please retry.' }
    }
    const { supabase, user, gym, role } = auth
    if (!user || !gym || role !== 'owner') {
        return { success: false as const, error: 'Unauthorized: Only gym owners can update attendance settings.' }
    }

    const mode: AttendanceMode = input.attendance_mode === 'static_gps' ? 'static_gps' : 'dynamic_qr'
    const rawRadius = Math.round(Number(input.checkin_radius_meters))
    const radiusMeters = Number.isFinite(rawRadius) ? rawRadius : DEFAULT_CHECKIN_RADIUS_METERS

    if (!isValidRadiusMeters(radiusMeters)) {
        return { success: false as const, error: 'Check-in radius must be between 25 and 100 meters.' }
    }

    const hasLat = input.latitude !== null && input.latitude !== undefined
    const hasLng = input.longitude !== null && input.longitude !== undefined
    if (hasLat !== hasLng) {
        return { success: false as const, error: 'Both latitude and longitude must be provided together.' }
    }

    let latitude: number | null = null
    let longitude: number | null = null
    if (hasLat && hasLng) {
        const parsedLat = Number(input.latitude)
        const parsedLng = Number(input.longitude)
        if (!isValidLatitude(parsedLat) || !isValidLongitude(parsedLng)) {
            return { success: false as const, error: 'Please enter valid latitude (-90 to 90) and longitude (-180 to 180).' }
        }
        latitude = Number(parsedLat.toFixed(6))
        longitude = Number(parsedLng.toFixed(6))
    }

    if (mode === 'static_gps' && (latitude === null || longitude === null)) {
        return {
            success: false as const,
            error: 'Set your gym GPS coordinates before enabling Static QR + GPS mode.',
        }
    }

    const { data: currentGym, error: fetchError } = await supabase
        .from('gyms')
        .select('static_qr_token, static_qr_rotated_at')
        .eq('id', gym.id)
        .eq('owner_id', user.id)
        .single()

    if (fetchError || !currentGym) {
        console.error('Failed to load gym attendance settings:', fetchError)
        return { success: false as const, error: 'Could not load current gym settings.' }
    }

    let staticQrToken: string | null = currentGym.static_qr_token ?? null
    let staticQrRotatedAt: string | null = currentGym.static_qr_rotated_at ?? null

    if (mode === 'static_gps' && !isValidStaticQrToken(staticQrToken)) {
        staticQrToken = generateStaticQrToken()
        staticQrRotatedAt = new Date().toISOString()
    }

    const { error: updateError } = await supabase
        .from('gyms')
        .update({
            attendance_mode: mode,
            latitude,
            longitude,
            checkin_radius_meters: radiusMeters,
            static_qr_token: staticQrToken,
            static_qr_rotated_at: staticQrRotatedAt,
        })
        .eq('id', gym.id)
        .eq('owner_id', user.id)

    if (updateError) {
        console.error('Failed to update attendance settings:', updateError)
        return { success: false as const, error: updateError.message }
    }

    revalidatePath('/dashboard')
    revalidatePath('/dashboard/settings')
    revalidatePath('/dashboard/attendance')
    revalidatePath('/dashboard/attendance/standee')
    revalidatePath('/dashboard/attendance/display')

    return {
        success: true as const,
        message: mode === 'static_gps'
            ? 'Static QR + GPS Lock mode saved.'
            : 'Live rotating QR mode saved.',
        data: {
            attendance_mode: mode,
            latitude,
            longitude,
            checkin_radius_meters: radiusMeters,
            static_qr_token: staticQrToken,
            static_qr_rotated_at: staticQrRotatedAt,
        },
    }
}

export async function rotateStaticQrToken() {
    const auth = await getAuthGymContext()
    if (auth.authStatus === 'auth_timeout' || auth.authStatus === 'context_timeout') {
        return { success: false as const, error: 'Connection delayed while verifying your session. Please retry.' }
    }
    const { supabase, user, gym, role } = auth
    if (!user || !gym || role !== 'owner') {
        return { success: false as const, error: 'Unauthorized: Only gym owners can rotate the static QR token.' }
    }

    const newToken = generateStaticQrToken()
    const rotatedAt = new Date().toISOString()

    const { error } = await supabase
        .from('gyms')
        .update({
            static_qr_token: newToken,
            static_qr_rotated_at: rotatedAt,
        })
        .eq('id', gym.id)
        .eq('owner_id', user.id)

    if (error) {
        console.error('Failed to rotate static QR token:', error)
        return { success: false as const, error: error.message }
    }

    revalidatePath('/dashboard/settings')
    revalidatePath('/dashboard/attendance/standee')

    return {
        success: true as const,
        message: 'Static QR code rotated. Please reprint your standee immediately.',
        data: {
            static_qr_token: newToken,
            static_qr_rotated_at: rotatedAt,
        },
    }
}