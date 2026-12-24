'use client'

import { useState } from "react"
import {
    processMemberCheckIn,
    processStaticGpsCheckIn,
    type StaticCheckInMetadata,
} from "@/app/actions/attendance"
import type { AttendanceMode } from "@/lib/attendance-mode"
import { formatIsoToDDMMYYYY } from "@/lib/dates"
import {
    CheckCircle2,
    XCircle,
    AlertTriangle,
    Loader2,
    Dumbbell,
    Phone,
    UserCheck,
    RotateCcw,
    MapPin,
    MapPinOff,
    Navigation,
} from "lucide-react"

export type RememberedMember = {
    memberId: string
    fullName: string
    phone: string
}

const STORAGE_PREFIX = 'gym_remembered_member_'
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30 // 30 days

function maskPhone(phone: string): string {
    const digits = phone.replace(/\D/g, '')
    if (digits.length <= 4) return digits
    return `${'•'.repeat(digits.length - 4)}${digits.slice(-4)}`
}

function isValidRememberedMember(value: unknown): value is RememberedMember {
    if (!value || typeof value !== 'object') return false
    const candidate = value as Record<string, unknown>
    return (
        typeof candidate.phone === 'string' &&
        candidate.phone.length > 0 &&
        typeof candidate.fullName === 'string' &&
        candidate.fullName.length > 0
    )
}

function readMemberFromCookie(key: string): RememberedMember | null {
    if (typeof document === 'undefined' || !document.cookie) return null
    const encodedKey = `${encodeURIComponent(key)}=`
    const parts = document.cookie.split(';')
    for (const rawPart of parts) {
        const part = rawPart.trim()
        if (part.startsWith(encodedKey)) {
            const rawVal = part.slice(encodedKey.length)
            try {
                const decoded = decodeURIComponent(rawVal)
                const parsed: unknown = JSON.parse(decoded)
                if (isValidRememberedMember(parsed)) {
                    return {
                        memberId: typeof parsed.memberId === 'string' ? parsed.memberId : '',
                        fullName: parsed.fullName,
                        phone: parsed.phone,
                    }
                }
            } catch {
                return null
            }
        }
    }
    return null
}

function writeMemberToCookie(key: string, member: RememberedMember) {
    if (typeof document === 'undefined') return
    try {
        const encodedVal = encodeURIComponent(JSON.stringify(member))
        const isHttps = typeof window !== 'undefined' && window.location.protocol === 'https:'
        const secureAttr = isHttps ? '; Secure' : ''
        document.cookie = `${encodeURIComponent(key)}=${encodedVal}; Max-Age=${COOKIE_MAX_AGE_SECONDS}; path=/; SameSite=Lax${secureAttr}`
    } catch {
        // Ignore cookie errors in restricted webviews
    }
}

function readRememberedMember(gymId: string | null): RememberedMember | null {
    if (typeof window === 'undefined' || !gymId) return null
    const key = `${STORAGE_PREFIX}${gymId}`

    try {
        const raw = window.localStorage.getItem(key)
        if (raw) {
            const parsed: unknown = JSON.parse(raw)
            if (isValidRememberedMember(parsed)) {
                return {
                    memberId: typeof parsed.memberId === 'string' ? parsed.memberId : '',
                    fullName: parsed.fullName,
                    phone: parsed.phone,
                }
            }
        }
    } catch {
        // Fallback to cookie if localStorage throws or is blocked
    }

    return readMemberFromCookie(key)
}

function writeRememberedMember(gymId: string | null, member: RememberedMember) {
    if (typeof window === 'undefined' || !gymId) return
    const key = `${STORAGE_PREFIX}${gymId}`

    try {
        window.localStorage.setItem(key, JSON.stringify(member))
    } catch {
        // Ignore storage quota / privacy mode errors
    }

    writeMemberToCookie(key, member)
}

function requestBrowserLocation(): Promise<
    | { ok: true; latitude: number; longitude: number; accuracy: number }
    | { ok: false; kind: 'location_denied' | 'location_timeout' | 'insecure_context'; message: string }
> {
    if (typeof window === 'undefined' || !navigator.geolocation) {
        return Promise.resolve({
            ok: false,
            kind: 'location_timeout',
            message: 'Your browser does not support GPS location checks. Please ask the front desk for manual check-in.',
        })
    }

    if (!window.isSecureContext) {
        return Promise.resolve({
            ok: false,
            kind: 'insecure_context',
            message: 'Location verification requires a secure HTTPS connection.',
        })
    }

    return new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                resolve({
                    ok: true,
                    latitude: pos.coords.latitude,
                    longitude: pos.coords.longitude,
                    accuracy: pos.coords.accuracy,
                })
            },
            (err) => {
                if (err.code === err.PERMISSION_DENIED) {
                    resolve({
                        ok: false,
                        kind: 'location_denied',
                        message: 'Location permission is blocked. Enable Location for this browser to confirm you are inside the gym.',
                    })
                } else if (err.code === err.TIMEOUT) {
                    resolve({
                        ok: false,
                        kind: 'location_timeout',
                        message: 'Could not get a GPS fix in time. Step closer to the gym entrance or a window and retry.',
                    })
                } else {
                    resolve({
                        ok: false,
                        kind: 'location_timeout',
                        message: 'Location is currently unavailable. Turn on GPS / Precise Location and retry.',
                    })
                }
            },
            {
                enableHighAccuracy: true,
                timeout: 12000,
                maximumAge: 0,
            }
        )
    })
}

export default function CheckInClient({
    gymId,
    token,
    mode = 'dynamic_qr',
    staticMeta = null,
    initialRememberedMember,
}: {
    gymId: string | null
    token: string | null
    mode?: AttendanceMode
    staticMeta?: StaticCheckInMetadata | null
    initialRememberedMember: RememberedMember | null
}) {
    const isStaticGps = mode === 'static_gps'
    const [rememberedMember, setRememberedMember] = useState<RememberedMember | null>(
        () => initialRememberedMember ?? readRememberedMember(gymId)
    )
    const [isSwitchingMember, setIsSwitchingMember] = useState(false)

    const [phone, setPhone] = useState('')
    const [status, setStatus] = useState<
        | 'idle'
        | 'locating'
        | 'loading'
        | 'success'
        | 'already_checked_in'
        | 'expired'
        | 'location_denied'
        | 'location_timeout'
        | 'outside_radius'
        | 'poor_accuracy'
        | 'error'
    >('idle')
    const [message, setMessage] = useState('')
    const [memberName, setMemberName] = useState('')
    const [expiredDateFormatted, setExpiredDateFormatted] = useState('')

    const useOneTapFlow = Boolean(rememberedMember && !isSwitchingMember)
    const isBusy = status === 'locating' || status === 'loading'

    async function submitCheckIn(targetPhone: string) {
        const digitsOnly = targetPhone.replace(/\D/g, '')
        const cleanPhone = digitsOnly.length > 10 ? digitsOnly.slice(-10) : digitsOnly

        if (!token || !gymId) {
            setStatus('error')
            setMessage('Invalid or missing QR link parameters. Please rescan the QR code.')
            return
        }

        if (cleanPhone.length !== 10) {
            setStatus('error')
            setMessage('Please enter a valid 10-digit phone number.')
            return
        }

        setExpiredDateFormatted('')

        try {
            let res

            if (isStaticGps) {
                setStatus('locating')
                setMessage('Checking your location inside the gym...')
                const geo = await requestBrowserLocation()
                if (!geo.ok) {
                    setStatus(geo.kind === 'location_denied' ? 'location_denied' : geo.kind === 'location_timeout' ? 'location_timeout' : 'error')
                    setMessage(geo.message)
                    return
                }

                setStatus('loading')
                setMessage('Verifying location and membership...')
                res = await processStaticGpsCheckIn({
                    gymId,
                    token,
                    phone: cleanPhone,
                    latitude: geo.latitude,
                    longitude: geo.longitude,
                    accuracy: geo.accuracy,
                })
            } else {
                setStatus('loading')
                setMessage('Verifying membership...')
                res = await processMemberCheckIn({
                    gymId,
                    phone: cleanPhone,
                    token,
                })
            }

            const resolvedName = res.member?.full_name || rememberedMember?.fullName || 'Member'
            const resolvedPhone = res.member?.phone || cleanPhone
            const resolvedId = res.member?.id || rememberedMember?.memberId || ''

            const isExpired =
                res.code === 'MEMBERSHIP_EXPIRED' ||
                Boolean(res.message?.toLowerCase().includes('membership expired'))

            const isAlreadyCheckedIn =
                res.code === 'ALREADY_CHECKED_IN' ||
                Boolean(res.message?.toLowerCase().includes('already checked in'))

            if (res.success || isAlreadyCheckedIn || isExpired) {
                const updatedMember: RememberedMember = {
                    memberId: resolvedId,
                    fullName: resolvedName,
                    phone: resolvedPhone,
                }
                setRememberedMember(updatedMember)
                setIsSwitchingMember(false)
                writeRememberedMember(gymId, updatedMember)
            }

            if (res.success) {
                setStatus('success')
                setMessage(res.message || 'Check-in successful!')
                setMemberName(resolvedName)
            } else if (isExpired) {
                const formattedExpiry = res.expiredOn ? formatIsoToDDMMYYYY(res.expiredOn) : ''
                setExpiredDateFormatted(formattedExpiry)
                setStatus('expired')
                setMessage(
                    formattedExpiry
                        ? `Your membership expired on ${formattedExpiry}. Please renew your plan at the gym desk to continue.`
                        : (res.message || 'Your membership has expired. Please renew your plan at the gym desk.')
                )
                setMemberName(resolvedName)
            } else if (isAlreadyCheckedIn) {
                setStatus('already_checked_in')
                setMessage(res.message || 'Already checked in today!')
                setMemberName(resolvedName)
            } else if (res.code === 'OUTSIDE_RADIUS') {
                setStatus('outside_radius')
                setMessage(res.message || 'You appear to be outside the gym check-in area.')
                setMemberName('')
            } else if (res.code === 'POOR_ACCURACY') {
                setStatus('poor_accuracy')
                setMessage(res.message || 'GPS accuracy is too low. Enable Precise Location and retry.')
                setMemberName('')
            } else {
                setStatus('error')
                setMessage(res.message || 'Check-in failed!')
                setMemberName(res.member?.full_name || '')
            }
        } catch (err) {
            console.error('Check-in error:', err)
            setStatus('error')
            setMessage('Something went wrong. Please try again.')
        }
    }

    async function handleFormSubmit(e: React.FormEvent) {
        e.preventDefault()
        e.stopPropagation()
        await submitCheckIn(phone)
    }

    async function handleOneTapConfirm() {
        if (!rememberedMember?.phone) return
        await submitCheckIn(rememberedMember.phone)
    }

    if (!token || !gymId) {
        return (
            <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6 text-center font-sans">
                <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl max-w-sm">
                    <XCircle className="w-12 h-12 text-rose-500 mx-auto mb-3" />
                    <h2 className="text-lg font-bold">Invalid QR Code</h2>
                    <p className="text-xs text-slate-400 mt-2">
                        {isStaticGps
                            ? 'Please scan the active QR standee at the gym again.'
                            : 'Please scan the active live QR code from the gym screen again.'}
                    </p>
                </div>
            </div>
        )
    }

    if (isStaticGps && staticMeta && !staticMeta.valid) {
        return (
            <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6 text-center font-sans">
                <div className="bg-slate-900 border border-slate-800 p-6 rounded-3xl max-w-sm space-y-3">
                    <div className="p-3 bg-amber-500/15 text-amber-400 rounded-full w-fit mx-auto border border-amber-500/30">
                        <AlertTriangle className="w-10 h-10" />
                    </div>
                    <h2 className="text-lg font-bold">
                        {staticMeta.code === 'MODE_DISABLED' ? 'QR Standee Paused' : 'QR Standee Inactive'}
                    </h2>
                    {staticMeta.gymName && (
                        <p className="text-xs font-semibold text-slate-300">{staticMeta.gymName}</p>
                    )}
                    <p className="text-xs text-slate-400">
                        {staticMeta.message || 'Please scan the latest QR code at the gym or ask the front desk.'}
                    </p>
                </div>
            </div>
        )
    }

    return (
        <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6 text-center font-sans">
            <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl flex flex-col items-center">
                {isStaticGps && staticMeta?.gymLogoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                        src={staticMeta.gymLogoUrl}
                        alt={staticMeta.gymName || 'Gym'}
                        className="w-14 h-14 rounded-2xl object-cover border border-slate-700 mb-4"
                    />
                ) : (
                    <div className="p-3 bg-indigo-600/20 text-indigo-400 rounded-2xl mb-4 border border-indigo-500/30">
                        <Dumbbell className="w-8 h-8" />
                    </div>
                )}

                <h1 className="text-xl font-bold tracking-tight text-white mb-1">
                    {isStaticGps && staticMeta?.gymName ? staticMeta.gymName : 'Gym Express Check-in'}
                </h1>
                <p className="text-xs text-slate-400 mb-4">
                    {useOneTapFlow
                        ? 'Confirm your check-in with one tap'
                        : 'Enter your registered mobile number to log attendance'}
                </p>

                {isStaticGps && (
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-300 bg-emerald-950/60 border border-emerald-800/70 px-3 py-1 rounded-full mb-5">
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span>Location check required inside the gym</span>
                    </div>
                )}

                {(status === 'idle' || status === 'locating' || status === 'loading') && (
                    useOneTapFlow && rememberedMember ? (
                        <div className="w-full flex flex-col gap-4">
                            <div className="w-full bg-slate-950 border border-slate-800 rounded-2xl p-4 text-left flex items-center justify-between">
                                <div className="min-w-0">
                                    <p className="text-[11px] uppercase tracking-wider text-indigo-400 font-semibold">
                                        Remembered Member
                                    </p>
                                    <p className="text-sm font-bold text-white truncate mt-0.5">
                                        {rememberedMember.fullName}
                                    </p>
                                    <p className="text-xs text-slate-400 mt-0.5">
                                        {maskPhone(rememberedMember.phone)}
                                    </p>
                                </div>
                                <div className="p-2.5 bg-indigo-600/15 text-indigo-400 rounded-xl border border-indigo-500/25 shrink-0">
                                    <UserCheck className="w-5 h-5" />
                                </div>
                            </div>

                            <button
                                type="button"
                                disabled={isBusy}
                                onClick={handleOneTapConfirm}
                                className="w-full bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white font-medium py-3 rounded-2xl text-sm transition-all disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/20 cursor-pointer"
                            >
                                {status === 'locating' ? (
                                    <>
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                        <span>Checking location...</span>
                                    </>
                                ) : status === 'loading' ? (
                                    <>
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                        <span>Verifying...</span>
                                    </>
                                ) : (
                                    <span>{isStaticGps ? 'Verify Location & Check In' : 'Confirm Check-in'}</span>
                                )}
                            </button>

                            <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                    setPhone('')
                                    setIsSwitchingMember(true)
                                }}
                                className="text-xs text-slate-400 hover:text-indigo-400 underline transition-colors cursor-pointer"
                            >
                                Not you? Switch / Enter Number
                            </button>
                        </div>
                    ) : (
                        <form onSubmit={handleFormSubmit} className="w-full flex flex-col gap-4">
                            <div className="relative w-full">
                                <Phone className="w-5 h-5 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                <input
                                    type="tel"
                                    inputMode="numeric"
                                    pattern="[0-9]*"
                                    maxLength={10}
                                    placeholder="Enter 10-digit Phone"
                                    value={phone}
                                    onChange={(e) => {
                                        const val = e.target.value.replace(/\D/g, '')
                                        if (val.length <= 10) setPhone(val)
                                    }}
                                    disabled={isBusy}
                                    className="w-full bg-slate-950 border border-slate-800 focus:border-indigo-500 rounded-2xl py-3 pl-11 pr-4 text-sm text-white placeholder:text-slate-600 outline-none transition-all"
                                />
                            </div>

                            <button
                                type="submit"
                                disabled={isBusy || phone.length !== 10}
                                className="w-full bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white font-medium py-3 rounded-2xl text-sm transition-all disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/20 cursor-pointer"
                            >
                                {status === 'locating' ? (
                                    <>
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                        <span>Checking location...</span>
                                    </>
                                ) : status === 'loading' ? (
                                    <>
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                        <span>Verifying...</span>
                                    </>
                                ) : (
                                    <span>{isStaticGps ? 'Verify Location & Check In' : 'Mark Attendance'}</span>
                                )}
                            </button>

                            {rememberedMember && isSwitchingMember && (
                                <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => {
                                        setIsSwitchingMember(false)
                                        setPhone('')
                                    }}
                                    className="inline-flex items-center justify-center gap-1.5 text-xs text-indigo-400 hover:text-indigo-300 underline transition-colors cursor-pointer"
                                >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    <span>Back to {rememberedMember.fullName}</span>
                                </button>
                            )}
                        </form>
                    )
                )}

                {status === 'location_denied' && (
                    <div className="flex flex-col items-center my-4 animate-in zoom-in-95 duration-300 w-full space-y-3">
                        <div className="p-3 bg-amber-500/20 text-amber-400 rounded-full border border-amber-500/30">
                            <MapPinOff className="w-10 h-10" />
                        </div>
                        <h2 className="text-lg font-bold text-amber-400">Location Permission Needed</h2>
                        <p className="text-xs text-slate-300 bg-slate-800 px-4 py-2.5 rounded-xl border border-slate-700 w-full">
                            {message}
                        </p>
                        <div className="text-[11px] text-slate-400 text-left bg-slate-950/70 border border-slate-800 rounded-xl p-3 w-full space-y-1.5">
                            <p><strong className="text-slate-200">iPhone (Safari):</strong> Settings → Privacy → Location Services → Safari Websites → Allow</p>
                            <p><strong className="text-slate-200">Android (Chrome):</strong> Tap the lock/tune icon in address bar → Permissions → Location → Allow</p>
                        </div>
                        <button
                            type="button"
                            onClick={() => {
                                setStatus('idle')
                                setMessage('')
                            }}
                            className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-medium py-2.5 rounded-2xl text-xs transition-all cursor-pointer"
                        >
                            Try Again
                        </button>
                        <p className="text-[11px] text-slate-500">
                            Still blocked? Ask the front desk for manual check-in.
                        </p>
                    </div>
                )}

                {(status === 'location_timeout' || status === 'poor_accuracy' || status === 'outside_radius') && (
                    <div className="flex flex-col items-center my-4 animate-in zoom-in-95 duration-300 w-full space-y-3">
                        <div className="p-3 bg-amber-500/20 text-amber-400 rounded-full border border-amber-500/30">
                            <Navigation className="w-10 h-10" />
                        </div>
                        <h2 className="text-lg font-bold text-amber-400">
                            {status === 'outside_radius'
                                ? 'Outside Gym Area'
                                : status === 'poor_accuracy'
                                  ? 'Weak GPS Signal'
                                  : 'Location Unavailable'}
                        </h2>
                        <p className="text-xs text-slate-300 bg-slate-800 px-4 py-2.5 rounded-xl border border-slate-700 w-full">
                            {message}
                        </p>
                        <button
                            type="button"
                            onClick={() => {
                                setStatus('idle')
                                setMessage('')
                            }}
                            className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-medium py-2.5 rounded-2xl text-xs transition-all cursor-pointer"
                        >
                            Retry Location Check
                        </button>
                        <p className="text-[11px] text-slate-500">
                            Need help? Ask the front desk for manual check-in.
                        </p>
                    </div>
                )}

                {status === 'success' && (
                    <div className="flex flex-col items-center my-4 animate-in zoom-in-95 duration-300">
                        <div className="p-3 bg-emerald-500/20 text-emerald-400 rounded-full mb-3 border border-emerald-500/30">
                            <CheckCircle2 className="w-12 h-12" />
                        </div>
                        <h2 className="text-xl font-bold text-emerald-400">Welcome!</h2>
                        {memberName && <p className="text-base font-semibold text-white mt-1">{memberName}</p>}
                        <p className="text-xs text-slate-300 mt-2 bg-slate-800 px-3 py-1.5 rounded-full border border-slate-700">
                            {message}
                        </p>
                    </div>
                )}

                {status === 'already_checked_in' && (
                    <div className="flex flex-col items-center my-4 animate-in zoom-in-95 duration-300 w-full">
                        <div className="p-3 bg-amber-500/20 text-amber-400 rounded-full mb-3 border border-amber-500/30">
                            <CheckCircle2 className="w-12 h-12" />
                        </div>
                        <h2 className="text-lg font-bold text-amber-400">Already Checked In</h2>
                        {memberName && (
                            <p className="text-sm font-semibold text-white mt-1">{memberName}</p>
                        )}
                        <p className="text-xs text-slate-300 my-3 bg-slate-800 px-4 py-2 rounded-xl border border-slate-700 w-full">
                            {message}
                        </p>
                        <button
                            type="button"
                            onClick={() => {
                                setPhone('')
                                setIsSwitchingMember(true)
                                setStatus('idle')
                                setMessage('')
                            }}
                            className="text-xs text-indigo-400 underline hover:text-indigo-300 mt-1 cursor-pointer"
                        >
                            Check in another member
                        </button>
                    </div>
                )}

                {status === 'expired' && (
                    <div className="flex flex-col items-center my-4 animate-in zoom-in-95 duration-300 w-full">
                        <div className="p-3 bg-amber-500/20 text-amber-400 rounded-full mb-3 border border-amber-500/30">
                            <AlertTriangle className="w-12 h-12" />
                        </div>
                        <h2 className="text-lg font-bold text-amber-400">Membership Expired</h2>
                        {memberName && (
                            <p className="text-sm font-semibold text-white mt-1">{memberName}</p>
                        )}
                        {expiredDateFormatted && (
                            <span className="mt-2 inline-block text-[11px] font-semibold text-amber-300 bg-amber-950/50 border border-amber-800/70 px-3 py-1 rounded-full">
                                Expired on {expiredDateFormatted}
                            </span>
                        )}
                        <p className="text-xs text-slate-300 my-3 bg-slate-800 px-4 py-2.5 rounded-xl border border-slate-700 w-full">
                            {message}
                        </p>
                        <button
                            type="button"
                            onClick={() => {
                                setPhone('')
                                setIsSwitchingMember(true)
                                setStatus('idle')
                                setMessage('')
                                setExpiredDateFormatted('')
                            }}
                            className="text-xs text-indigo-400 underline hover:text-indigo-300 mt-1 cursor-pointer"
                        >
                            Switch / Enter Another Number
                        </button>
                    </div>
                )}

                {status === 'error' && (
                    <div className="flex flex-col items-center my-4 animate-in zoom-in-95 duration-300 w-full">
                        <div className="p-3 bg-rose-500/20 text-rose-400 rounded-full mb-3 border border-rose-500/30">
                            <XCircle className="w-12 h-12" />
                        </div>
                        <h2 className="text-lg font-bold text-rose-400">Check-in Failed</h2>
                        {memberName && (
                            <p className="text-xs font-semibold text-slate-200 mt-1">{memberName}</p>
                        )}
                        <p className="text-xs text-slate-300 my-3 bg-slate-800 px-4 py-2 rounded-xl border border-slate-700 w-full">
                            {message}
                        </p>
                        <button
                            type="button"
                            onClick={() => {
                                setStatus('idle')
                                setMessage('')
                            }}
                            className="text-xs text-indigo-400 underline hover:text-indigo-300 mt-1 cursor-pointer"
                        >
                            Try again
                        </button>
                    </div>
                )}
            </div>
        </div>
    )
}