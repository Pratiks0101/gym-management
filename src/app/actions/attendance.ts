'use server'

import { createAdminClient } from "@/lib/supabase/admin"
import { getAuthGymContext } from '@/lib/supabase/auth-context'
import { getIstTodayIso, addDaysToIso } from '@/lib/dates'
import {
    isValidLatitude,
    isValidLongitude,
    MAX_GPS_ACCURACY_METERS,
} from '@/lib/attendance-mode'
import { revalidatePath } from "next/cache"
import { cookies } from "next/headers"

export type CheckInRpcResult = {
    success: boolean
    code?: string
    message: string
    expiredOn?: string
    distanceMeters?: number
    radiusMeters?: number
    accuracyMeters?: number
    maxAccuracyMeters?: number
    member?: {
        id: string
        full_name: string
        phone: string
    }
}

export type StaticCheckInMetadata = {
    valid: boolean
    code: 'OK' | 'INVALID_TOKEN' | 'MODE_DISABLED' | 'LOCATION_NOT_CONFIGURED'
    message?: string
    gymName?: string
    gymLogoUrl?: string | null
}

const MEMBER_COOKIE_PREFIX = 'gym_remembered_member_'
const MEMBER_COOKIE_MAX_AGE = 60 * 60 * 24 * 30 // 30 days

function getIstDateStartIso(todayIso: string) {
    return new Date(`${todayIso}T00:00:00+05:30`).toISOString()
}

function getNextDateStartIso(todayIso: string) {
    const nextDayIso = addDaysToIso(todayIso, 1)
    return new Date(`${nextDayIso}T00:00:00+05:30`).toISOString()
}

// 1. Desktop QR Token Generator
export async function generateDeskToken(gymId: string) {
    if (!gymId) return { success: false, token: null }

    const supabase = createAdminClient()
    const timestamp = Date.now()
    const randomSalt = Math.random().toString(36).substring(2, 8)
    const token = `gym_${gymId}_${timestamp}_${randomSalt}`

    // Token Validity: 5 Minutes Buffer
    const expiresAt = new Date(timestamp + 5 * 60 * 1000).toISOString()

    // Parallel cleanup and insert for lightning fast QR generation
    await Promise.all([
        supabase
            .from('qr_sessions')
            .delete()
            .lt('expires_at', new Date().toISOString()),
        supabase
            .from('qr_sessions')
            .insert({
                gym_id: gymId,
                token: token,
                expires_at: expiresAt,
            })
    ])

    return { success: true, token }
}

// 2. Process Mobile Check-In (Single-hop Postgres RPC)
export async function processMemberCheckIn({ gymId, phone, token }: {
    gymId: string
    phone?: string
    token?: string
}): Promise<CheckInRpcResult> {
    const t0 = performance.now()
    const supabase = createAdminClient()

    const digitsOnly = phone ? phone.trim().replace(/\D/g, '') : ''
    const sanitizedPhone = digitsOnly.length > 10 ? digitsOnly.slice(-10) : digitsOnly

    if (!sanitizedPhone || sanitizedPhone.length !== 10) {
        return { success: false, message: 'Please enter a valid 10-digit mobile number.' }
    }

    if (!token || !gymId) {
        return { success: false, message: 'Invalid request parameters.' }
    }

    const todayStr = getIstTodayIso()

    const tRpcStart = performance.now()
    const { data, error } = await supabase.rpc('process_qr_checkin', {
        p_gym_id: gymId,
        p_phone: sanitizedPhone,
        p_token: token,
        p_today_str: todayStr,
    })
    const tRpcMs = Math.round(performance.now() - tRpcStart)

    if (error || !data) {
        console.error('[QR RPC Error]:', error)
        return { success: false, message: 'Failed to verify check-in. Please try again.' }
    }

    const result = data as CheckInRpcResult

    const isExpired =
        result.code === 'MEMBERSHIP_EXPIRED' ||
        Boolean(result.message?.toLowerCase().includes('membership expired'))

    const isAlreadyCheckedIn =
        result.code === 'ALREADY_CHECKED_IN' ||
        Boolean(result.message?.toLowerCase().includes('already checked in'))

    if (result.success || isAlreadyCheckedIn || isExpired) {
        try {
            const cookieStore = await cookies()
            const payload = JSON.stringify({
                memberId: result.member?.id || '',
                fullName: result.member?.full_name || 'Member',
                phone: result.member?.phone || sanitizedPhone,
            })
            cookieStore.set(`${MEMBER_COOKIE_PREFIX}${gymId}`, payload, {
                maxAge: MEMBER_COOKIE_MAX_AGE,
                path: '/',
                sameSite: 'lax',
                secure: process.env.NODE_ENV === 'production',
                httpOnly: false,
            })
        } catch (cookieErr) {
            console.error('[Check-in Cookie Set Warning]:', cookieErr)
        }
    }

    let tRevalidateMs = 0
    if (result.success) {
        const tRevalidateStart = performance.now()
        revalidatePath('/dashboard')
        revalidatePath('/dashboard/attendance')
        tRevalidateMs = Math.round(performance.now() - tRevalidateStart)
    }

    console.log('[QR check-in Timing ms]', {
        rpcCall: tRpcMs,
        revalidatePath: tRevalidateMs,
        totalServerAction: Math.round(performance.now() - t0),
    })

    return result
}

// 2b. Verify Static QR metadata without exposing gym coordinates or secret token
export async function getStaticCheckInMetadata(
    gymId: string,
    token: string
): Promise<StaticCheckInMetadata> {
    if (!gymId || !token) {
        return {
            valid: false,
            code: 'INVALID_TOKEN',
            message: 'Invalid or missing QR code parameters. Please scan the QR code again.',
        }
    }

    const supabase = createAdminClient()
    const { data: gym, error } = await supabase
        .from('gyms')
        .select('name, logo_url, attendance_mode, latitude, longitude, static_qr_token')
        .eq('id', gymId)
        .maybeSingle()

    if (error || !gym) {
        return {
            valid: false,
            code: 'INVALID_TOKEN',
            message: 'This QR code is not valid. Please scan the latest QR at the gym.',
        }
    }

    if (gym.attendance_mode !== 'static_gps') {
        return {
            valid: false,
            code: 'MODE_DISABLED',
            message: 'This gym is currently using the live rotating QR screen at the front desk.',
            gymName: gym.name ?? undefined,
            gymLogoUrl: gym.logo_url ?? null,
        }
    }

    if (!gym.static_qr_token || gym.static_qr_token !== token) {
        return {
            valid: false,
            code: 'INVALID_TOKEN',
            message: 'This QR code has been replaced. Please scan the latest QR at the gym.',
            gymName: gym.name ?? undefined,
            gymLogoUrl: gym.logo_url ?? null,
        }
    }

    if (gym.latitude === null || gym.longitude === null) {
        return {
            valid: false,
            code: 'LOCATION_NOT_CONFIGURED',
            message: 'Gym GPS location is not configured yet. Please check in at the front desk.',
            gymName: gym.name ?? undefined,
            gymLogoUrl: gym.logo_url ?? null,
        }
    }

    return {
        valid: true,
        code: 'OK',
        gymName: gym.name ?? 'Gym',
        gymLogoUrl: gym.logo_url ?? null,
    }
}

// 2c. Process Static QR + GPS Lock Check-In (Single-hop Postgres RPC with strict Haversine)
export async function processStaticGpsCheckIn({
    gymId,
    token,
    phone,
    latitude,
    longitude,
    accuracy,
}: {
    gymId: string
    token?: string
    phone?: string
    latitude: number
    longitude: number
    accuracy: number
}): Promise<CheckInRpcResult> {
    const t0 = performance.now()
    const supabase = createAdminClient()

    const digitsOnly = phone ? phone.trim().replace(/\D/g, '') : ''
    const sanitizedPhone = digitsOnly.length > 10 ? digitsOnly.slice(-10) : digitsOnly

    if (!token || !gymId) {
        return { success: false, code: 'INVALID_TOKEN', message: 'Invalid request parameters.' }
    }

    if (!isValidLatitude(latitude) || !isValidLongitude(longitude) || !Number.isFinite(accuracy) || accuracy < 0) {
        return {
            success: false,
            code: 'LOCATION_INVALID',
            message: 'Invalid GPS coordinates received. Please enable location and retry.',
        }
    }

    if (accuracy > MAX_GPS_ACCURACY_METERS) {
        return {
            success: false,
            code: 'POOR_ACCURACY',
            accuracyMeters: Math.round(accuracy),
            maxAccuracyMeters: MAX_GPS_ACCURACY_METERS,
            message: `GPS accuracy is too low (±${Math.round(accuracy)}m). Enable Precise Location, move near the entrance, and retry.`,
        }
    }

    if (!sanitizedPhone || sanitizedPhone.length !== 10) {
        return { success: false, code: 'INVALID_PHONE', message: 'Please enter a valid 10-digit mobile number.' }
    }

    const todayStr = getIstTodayIso()

    const tRpcStart = performance.now()
    const { data, error } = await supabase.rpc('process_static_gps_checkin', {
        p_gym_id: gymId,
        p_phone: sanitizedPhone,
        p_token: token,
        p_today_str: todayStr,
        p_latitude: latitude,
        p_longitude: longitude,
        p_accuracy: accuracy,
        p_max_accuracy_meters: MAX_GPS_ACCURACY_METERS,
    })
    const tRpcMs = Math.round(performance.now() - tRpcStart)

    if (error || !data) {
        console.error('[Static GPS RPC Error]:', error)
        return { success: false, message: 'Failed to verify check-in. Please try again.' }
    }

    const result = data as CheckInRpcResult

    const isExpired =
        result.code === 'MEMBERSHIP_EXPIRED' ||
        Boolean(result.message?.toLowerCase().includes('membership expired'))

    const isAlreadyCheckedIn =
        result.code === 'ALREADY_CHECKED_IN' ||
        Boolean(result.message?.toLowerCase().includes('already checked in'))

    if (result.success || isAlreadyCheckedIn || isExpired) {
        try {
            const cookieStore = await cookies()
            const payload = JSON.stringify({
                memberId: result.member?.id || '',
                fullName: result.member?.full_name || 'Member',
                phone: result.member?.phone || sanitizedPhone,
            })
            cookieStore.set(`${MEMBER_COOKIE_PREFIX}${gymId}`, payload, {
                maxAge: MEMBER_COOKIE_MAX_AGE,
                path: '/',
                sameSite: 'lax',
                secure: process.env.NODE_ENV === 'production',
                httpOnly: false,
            })
        } catch (cookieErr) {
            console.error('[Static GPS Check-in Cookie Set Warning]:', cookieErr)
        }
    }

    let tRevalidateMs = 0
    if (result.success) {
        const tRevalidateStart = performance.now()
        revalidatePath('/dashboard')
        revalidatePath('/dashboard/attendance')
        tRevalidateMs = Math.round(performance.now() - tRevalidateStart)
    }

    console.log('[Static GPS check-in Timing ms]', {
        rpcCall: tRpcMs,
        revalidatePath: tRevalidateMs,
        totalServerAction: Math.round(performance.now() - t0),
    })

    return result
}

export async function processManualCheckIn({ gymId, memberId }: { gymId: string; memberId: string }) {
    if (!gymId || !memberId) {
        return { success: false, message: 'Invalid Gym or Member selection.' }
    }

    const auth = await getAuthGymContext()
    if (auth.authStatus === 'auth_timeout' || auth.authStatus === 'context_timeout') {
        return { success: false, message: 'Session verification delayed. Please retry.' }
    }

    const { user, gym, role } = auth
    if (!user || !gym || !role || gym.id !== gymId) {
        return { success: false, message: 'Unauthorized access.' }
    }

    const supabase = createAdminClient()

    const todayStr = getIstTodayIso()
    const startOfDayIso = getIstDateStartIso(todayStr)
    const endOfDayIso = getNextDateStartIso(todayStr)

    // Parallel fetch: Verify Member & Check Duplicate Attendance simultaneously
    const [memberRes, attendanceRes] = await Promise.all([
        supabase
            .from('members')
            .select('id, full_name, status')
            .eq('gym_id', gymId)
            .eq('id', memberId)
            .maybeSingle(),
        supabase
            .from('attendance')
            .select('id')
            .eq('gym_id', gymId)
            .eq('member_id', memberId)
            .gte('check_in_time', startOfDayIso)
            .lt('check_in_time', endOfDayIso)
            .maybeSingle()
    ])

    const member = memberRes.data
    if (memberRes.error || !member || member.status !== 'active') {
        return { success: false, message: 'Member not found or inactive.' }
    }

    if (attendanceRes.data) {
        return { success: false, message: `${member.full_name} is already checked in today!` }
    }

    // Record Attendance Log
    const { error: insertErr } = await supabase
        .from('attendance')
        .insert({
            gym_id: gymId,
            member_id: memberId,
            check_in_time: new Date().toISOString(),
            checkin_method: 'manual',
        })

    if (insertErr) {
        return { success: false, message: 'Failed to record attendance.' }
    }

    revalidatePath('/dashboard')
    revalidatePath('/dashboard/attendance')

    return { success: true, message: `Manual check-in logged for ${member.full_name}` }
}