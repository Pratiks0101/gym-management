'use client'

import { useState, useEffect, useRef, useCallback, useSyncExternalStore } from "react"
import Link from "next/link"
import { generateDeskToken } from "@/app/actions/attendance"
import { createClient } from "@/lib/supabase/client"
import { QRCodeSVG } from 'qrcode.react'
import { QrCode, CheckCircle2, ShieldCheck, RefreshCw, Camera, MapPin } from "lucide-react"

type Props = {
    gymId: string
    initialToken: string
    showStaticModeNotice?: boolean
    isOwner?: boolean
}

const subscribeToOrigin = () => () => {}

export function DeskDisplayClient({
    gymId,
    initialToken,
    showStaticModeNotice = false,
    isOwner = false,
}: Props) {
    const [token, setToken] = useState<string | null>(initialToken)
    const [timeLeft, setTimeLeft] = useState(10)
    const originUrl = useSyncExternalStore(subscribeToOrigin, () => window.location.origin, () => '')
    const [lastScannedMember, setLastScannedMember] = useState<{
        name: string
        status: string
        validTill: string
    } | null>(null)

    const audioRef = useRef<HTMLAudioElement | null>(null)
    const bannerTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

    const clearBannerTimeout = useCallback(() => {
        if (bannerTimeoutRef.current) {
            clearTimeout(bannerTimeoutRef.current)
            bannerTimeoutRef.current = null
        }
    }, [])

    // Count down and refresh from the timer callback, retrying failed requests.
    useEffect(() => {
        let remaining = 10
        let refreshing = false
        let active = true

        const timer = setInterval(async () => {
            if (remaining > 0) {
                remaining -= 1
                setTimeLeft(remaining)
            }

            if (remaining !== 0 || refreshing || !gymId) return
            refreshing = true
            try {
                const res = await generateDeskToken(gymId)
                if (active && res?.success && res?.token) {
                    setToken(res.token)
                    remaining = 10
                    setTimeLeft(remaining)
                }
            } catch (err) {
                console.error('Error refreshing token:', err)
            } finally {
                refreshing = false
            }
        }, 1000)
        return () => {
            active = false
            clearInterval(timer)
        }
    }, [gymId])

    useEffect(() => {
        if (!gymId) return

        const supabase = createClient()
        const channel = supabase
            .channel('desk-display-attendance')
            .on(
                'postgres_changes',
                {
                    event: 'INSERT',
                    schema: 'public',
                    table: 'attendance',
                    filter: `gym_id=eq.${gymId}`,
                },
                async (payload) => {
                    const { data: member } = await supabase
                        .from('members')
                        .select('full_name, membership_end_date, status')
                        .eq('id', payload.new.member_id)
                        .single()

                    if (member) {
                        setLastScannedMember({
                            name: member.full_name,
                            status: member.status,
                            validTill: member.membership_end_date,
                        })

                        if (audioRef.current) {
                            audioRef.current.play().catch(() => {})
                        }
                        clearBannerTimeout()
                        bannerTimeoutRef.current = setTimeout(() => {
                            setLastScannedMember(null)
                            bannerTimeoutRef.current = null
                        }, 4000)
                    }
                }
            )
            .subscribe()

        return () => {
            clearBannerTimeout()
            supabase.removeChannel(channel)
        }
    }, [gymId, clearBannerTimeout])

    const checkInUrl = token && gymId && originUrl
        ? `${originUrl}/checkin?token=${token}&gym=${gymId}`
        : ''

    return (
        <div className="w-full bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col items-center px-4 py-3.5 sm:px-6 sm:py-5 select-none relative overflow-x-hidden font-sans transition-colors">
            <audio ref={audioRef} src="/sounds/beep.mp3" preload="auto" />

            <div className="w-full max-w-sm sm:max-w-md flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5 sm:pb-3">
                <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-indigo-500/10 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 rounded-xl border border-indigo-500/25 dark:border-indigo-400/30">
                        <QrCode className="w-5 h-5" />
                    </div>
                    <div>
                        <h1 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white tracking-wide">
                            Gym Attendance
                        </h1>
                        <p className="text-xs text-slate-600 dark:text-slate-300">Scan QR with phone camera</p>
                    </div>
                </div>
                <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950/80 border border-emerald-300 dark:border-emerald-700/70 px-2.5 py-1 rounded-full shrink-0">
                    <span className="w-2 h-2 rounded-full bg-emerald-600 dark:bg-emerald-400 animate-pulse" />
                    <span>Live Kiosk</span>
                </div>
            </div>

            {showStaticModeNotice && (
                <div className="mt-3 w-full max-w-sm sm:max-w-md rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 px-3.5 py-2.5 text-left flex items-start gap-2 text-[11px] text-amber-900 dark:text-amber-200">
                    <MapPin className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div>
                        <span>Your gym is currently set to <strong>Static QR + GPS Lock</strong> mode. </span>
                        <Link href="/dashboard/attendance/standee" className="underline font-semibold hover:opacity-80">
                            Open Standee
                        </Link>
                        {isOwner && (
                            <>
                                {' • '}
                                <Link href="/dashboard/settings" className="underline font-semibold hover:opacity-80">
                                    Settings
                                </Link>
                            </>
                        )}
                    </div>
                </div>
            )}

            <div className="mt-4 flex flex-col items-center justify-center w-full max-w-xs sm:max-w-sm space-y-4 sm:space-y-5">
                <div className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-2xl px-3.5 py-2.5 text-center shadow-sm">
                    <div className="flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">
                        <Camera className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                        <span>1. Phone Camera → 2. Point at QR → 3. Tap Link</span>
                    </div>
                    <div className="mt-1.5 flex justify-center">
                        <span className="inline-flex items-center text-[11px] font-medium text-emerald-800 dark:text-emerald-200 bg-emerald-100 dark:bg-emerald-950/90 border border-emerald-300 dark:border-emerald-700/80 px-2.5 py-0.5 rounded-full">
                            No app needed — built-in camera only
                        </span>
                    </div>
                </div>
                    <div className="w-full max-w-sm sm:max-w-md text-center">
                        <p className="text-[11px] text-slate-600 dark:text-slate-300">
                            Tapping the link opens attendance check-in page in your browser
                        </p>
                    </div>

                <div className="relative p-3.5 sm:p-5 bg-white rounded-3xl shadow-md dark:shadow-2xl border border-slate-300 dark:border-4 dark:border-indigo-500/20 flex flex-col items-center">
                    {checkInUrl ? (
                        <>
                            <div className="block sm:hidden">
                                <QRCodeSVG
                                    value={checkInUrl}
                                    size={176}
                                    level="H"
                                />
                            </div>
                            <div className="hidden sm:block">
                                <QRCodeSVG
                                    value={checkInUrl}
                                    size={212}
                                    level="H"
                                />
                            </div>
                        </>
                    ) : (
                        <div className="w-44 h-44 sm:w-52 sm:h-52 flex items-center justify-center text-slate-400">
                            <RefreshCw className="w-8 h-8 animate-spin text-indigo-600" />
                        </div>
                    )}

                    <div className="w-full mt-3 bg-slate-100 rounded-full h-1.5 overflow-hidden">
                        <div
                            className="bg-indigo-600 h-full transition-all duration-1000 ease-linear"
                            style={{ width: `${(timeLeft / 10) * 100}%` }}
                        />
                    </div>
                </div>

                <div className="flex items-center gap-2 text-xs font-medium text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 px-3.5 py-1 rounded-full border border-slate-300 dark:border-slate-700 shadow-xs">
                    <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span>Code rotates every {timeLeft}s</span>
                </div>
            </div>

            {lastScannedMember && (
                <div className="absolute inset-x-4 top-14 sm:top-20 max-w-sm mx-auto bg-emerald-600 text-white p-4 rounded-2xl shadow-2xl border border-emerald-400 animate-in fade-in slide-in-from-top-5 duration-300 flex items-center gap-3.5 z-50">
                    <div className="p-2 bg-white/20 rounded-xl">
                        <CheckCircle2 className="w-8 h-8 text-white" />
                    </div>
                    <div className="flex-1 min-w-0">
                        <p className="text-[11px] uppercase tracking-wider text-emerald-100 font-semibold">
                            Check-in Successful
                        </p>
                        <h3 className="text-base font-bold truncate">{lastScannedMember.name}</h3>
                        <p className="text-xs text-emerald-100">
                            Status: <span className="capitalize font-semibold">{lastScannedMember.status}</span>
                        </p>
                    </div>
                </div>
            )}
        </div>
    )
}