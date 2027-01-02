'use client'

import { useState, useEffect, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'
import { getIstTodayIso } from '@/lib/dates'
import { CheckCircle2, UserCheck, Clock } from 'lucide-react'
import { formatCheckinMethodLabel } from '@/lib/attendance-mode'

type CheckInLog = {
    id: string
    check_in_time: string | null | undefined
    checkin_method?: string | null
    checkin_distance_meters?: number | null
    checkin_accuracy_meters?: number | null
    members: {
        full_name: string
        phone: string
    } | null
}

type RecentCheckInProps = {
    gymId: string
    initialLogs?: CheckInLog[]
}

const emptyLogs: CheckInLog[] = []

function formatCheckInClock(value: string | null | undefined): string {
    if (!value) return '--:--'
    const parsed = new Date(value)
    if (Number.isNaN(parsed.getTime())) return '--:--'
    return new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
    }).format(parsed)
}

export function RecentCheckIn({ gymId, initialLogs = emptyLogs }: RecentCheckInProps) {
    const [logs, setLogs] = useState<CheckInLog[]>(initialLogs)
    const [loading] = useState(false)
    const [previousInitialLogs, setPreviousInitialLogs] = useState(initialLogs)

    if (previousInitialLogs !== initialLogs) {
        setPreviousInitialLogs(initialLogs)
        setLogs(initialLogs)
    }

    const fetchLogs = useCallback(async () => {
        if (!gymId) return

        const supabase = createClient()
        const istStartOfDay = `${getIstTodayIso()}T00:00:00.000+05:30`

        const { data, error } = await supabase
            .from('attendance')
            .select('id, check_in_time, checkin_method, checkin_distance_meters, checkin_accuracy_meters, members(full_name, phone)')
            .eq('gym_id', gymId)
            .gte('check_in_time', istStartOfDay)
            .order('check_in_time', { ascending: false })
            .limit(10)

        if (!error && data) {
            setLogs(data as unknown as CheckInLog[])
        }
    }, [gymId])

    useEffect(() => {
        if (!gymId) return

        const supabase = createClient()

        const channel = supabase
            .channel(`recent-attendance-${gymId}`)
            .on(
                'postgres_changes',
                {
                    event: 'INSERT',
                    schema: 'public',
                    table: 'attendance',
                },
                (payload) => {
                    if (payload.new && payload.new.gym_id === gymId) {
                        fetchLogs()
                    }
                }
            )
            .subscribe()

        const interval = setInterval(() => {
            fetchLogs()
        }, 5000)

        return () => {
            clearInterval(interval)
            supabase.removeChannel(channel)
        }
    }, [gymId, fetchLogs])

    return (
        <div className="space-y-4">
            <h2 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-emerald-500" /> Recent Check-ins Today
            </h2>

            {loading ? (
                <div className="text-xs text-slate-400 py-6 text-center animate-pulse">
                    Loading live logs...
                </div>
            ) : logs.length === 0 ? (
                <div className="text-xs text-slate-400 italic py-6 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                    Listening for live scans... No check-ins yet today.
                </div>
            ) : (
                <div className="space-y-2 max-h-90 overflow-y-auto pr-1">
                    {logs.map((log) => {
                        const methodLabel = formatCheckinMethodLabel(log.checkin_method)
                        const gpsTitle =
                            log.checkin_method === 'static_gps' &&
                            log.checkin_distance_meters !== null &&
                            log.checkin_distance_meters !== undefined
                                ? `${Math.round(Number(log.checkin_distance_meters))}m from gym${
                                        log.checkin_accuracy_meters !== null && log.checkin_accuracy_meters !== undefined
                                            ? ` • ±${Math.round(Number(log.checkin_accuracy_meters))}m accuracy`
                                            : ''
                                    }`
                                : undefined

                        return (
                            <div
                                key={log.id}
                                className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 rounded-xl flex items-center justify-between gap-2 transition-all duration-300"
                            >
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                                    <div className="min-w-0">
                                        <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                            {log.members?.full_name || 'Member'}
                                        </p>
                                        <p className="text-[10px] text-slate-400">
                                            {log.members?.phone || 'N/A'}
                                        </p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                    {methodLabel && (
                                        <span
                                            title={gpsTitle}
                                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md border ${
                                                log.checkin_method === 'static_gps'
                                                    ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800'
                                                    : log.checkin_method === 'manual'
                                                        ? 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                                                        : 'text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200 dark:border-indigo-800'
                                            }`}
                                        >
                                            {methodLabel}
                                        </span>
                                    )}
                                    <span className="text-[10px] font-medium text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/50 px-2 py-1 rounded-md flex items-center gap-1">
                                        <Clock className="w-3 h-3" />
                                        {formatCheckInClock(log.check_in_time)}
                                    </span>
                                </div>
                            </div>
                        )
                    })}
                </div>
            )}
        </div>
    )
}