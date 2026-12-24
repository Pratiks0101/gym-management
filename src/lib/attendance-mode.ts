export type AttendanceMode = 'dynamic_qr' | 'static_gps'

export const MIN_CHECKIN_RADIUS_METERS = 25
export const MAX_CHECKIN_RADIUS_METERS = 500
export const DEFAULT_CHECKIN_RADIUS_METERS = 100
export const MAX_GPS_ACCURACY_METERS = 100
export const OWNER_PIN_WARNING_ACCURACY_METERS = 50

export const CHECKIN_RADIUS_PRESETS = [50, 100, 150, 200] as const

export const STATIC_QR_MIN_TOKEN_LENGTH = 32

export type GymAttendanceConfig = {
    attendance_mode: AttendanceMode
    latitude: number | null
    longitude: number | null
    checkin_radius_meters: number
    static_qr_token: string | null
    static_qr_rotated_at: string | null
}

export function normalizeAttendanceMode(value: unknown): AttendanceMode {
    return value === 'static_gps' ? 'static_gps' : 'dynamic_qr'
}

export function isValidLatitude(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value) && value >= -90 && value <= 90
}

export function isValidLongitude(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value) && value >= -180 && value <= 180
}

export function isValidRadiusMeters(value: unknown): value is number {
    return (
        typeof value === 'number' &&
        Number.isInteger(value) &&
        value >= MIN_CHECKIN_RADIUS_METERS &&
        value <= MAX_CHECKIN_RADIUS_METERS
    )
}

export function isValidStaticQrToken(value: unknown): value is string {
    return typeof value === 'string' && value.trim().length >= STATIC_QR_MIN_TOKEN_LENGTH
}

export function buildStaticCheckInUrl(origin: string, gymId: string, token: string): string {
    const url = new URL('/checkin', origin)
    url.searchParams.set('gym', gymId)
    url.searchParams.set('token', token)
    url.searchParams.set('mode', 'static')
    return url.toString()
}

export function formatCheckinMethodLabel(method: string | null | undefined): string | null {
    if (method === 'static_gps') return 'GPS'
    if (method === 'dynamic_qr') return 'QR'
    if (method === 'manual') return 'Manual'
    return null
}
