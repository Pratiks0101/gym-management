'use client'

import Link from 'next/link'
import { Receipt, Users, ArrowRight } from 'lucide-react'
import { GymProfileCard, type GymProfileData } from './GymProfileCard'
import { AttendanceModeCard } from './AttendanceModeCard'
import { AccountSecurityCard } from './AccountSecurityCard'
import type { GymAttendanceConfig } from '@/lib/attendance-mode'

export function SettingsClient({
    gym,
    userEmail,
    attendanceConfig,
}: {
    gym: GymProfileData
    userEmail: string
    attendanceConfig: GymAttendanceConfig
}) {
    return (
        <div className="space-y-6">
            <GymProfileCard gym={gym} />
            <AttendanceModeCard initialConfig={attendanceConfig} />
            <AccountSecurityCard currentEmail={userEmail} />

            {/* Dedicated Modules Shortcut Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Link
                    href="/dashboard/receipt-settings"
                    className="group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-500/60 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3 transition-colors"
                >
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400 flex items-center justify-center">
                            <Receipt className="w-4 h-4" />
                        </div>
                        <div>
                            <p className="text-sm font-bold text-slate-900 dark:text-white">
                                Receipt Settings
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                GSTIN, prefix, notes & live template preview
                            </p>
                        </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors" />
                </Link>

                <Link
                    href="/dashboard/staff"
                    className="group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-500/60 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3 transition-colors"
                >
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                            <Users className="w-4 h-4" />
                        </div>
                        <div>
                            <p className="text-sm font-bold text-slate-900 dark:text-white">
                                Staff & Trainers
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                Trainer accounts, active status & passwords
                            </p>
                        </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors" />
                </Link>
            </div>
        </div>
    )
}