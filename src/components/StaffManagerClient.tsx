'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ShieldCheck, Phone, Dumbbell, Trash2, Power, Loader2 } from 'lucide-react'
import { toggleTrainerStatus, deleteTrainerAccount } from '@/app/actions/staff'
import { AddTrainerForm } from '@/components/AddTrainerForm'
import { formatIsoToDDMMYYYY } from '@/lib/dates'

export type StaffMemberRow = {
    id: string
    gym_id: string
    user_id: string | null
    full_name: string
    phone: string | null
    role: string
    specialization: string | null
    is_active: boolean
    created_at: string
}

type StaffManagerClientProps = {
    initialStaff: StaffMemberRow[]
}

function formatCreatedDate(isoValue: string): string {
    if (!isoValue) return '-'
    const datePart = isoValue.slice(0, 10)
    if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
        return formatIsoToDDMMYYYY(datePart)
    }
    const parsed = new Date(isoValue)
    if (Number.isNaN(parsed.getTime())) return '-'
    return formatIsoToDDMMYYYY(parsed.toISOString().slice(0, 10))
}

export function StaffManagerClient({ initialStaff }: StaffManagerClientProps) {
    const router = useRouter()
    const [isPending, startTransition] = useTransition()
    const [busyId, setBusyId] = useState<string | null>(null)
    const [actionError, setActionError] = useState<string | null>(null)

    const handleToggle = (staff: StaffMemberRow) => {
        setActionError(null)
        setBusyId(staff.id)

        startTransition(async () => {
            const res = await toggleTrainerStatus(staff.id, !staff.is_active)
            setBusyId(null)
            if (!res.success) {
                setActionError(res.error || 'Failed to update status')
                return
            }
            router.refresh()
        })
    }

    const handleDelete = (staff: StaffMemberRow) => {
        setActionError(null)
        setBusyId(staff.id)

        startTransition(async () => {
            const res = await deleteTrainerAccount(staff.id)
            setBusyId(null)
            if (!res.success) {
                setActionError(res.error || 'Failed to delete trainer account')
                return
            }
            router.refresh()
        })
    }

    return (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm h-fit">
                <h2 className="text-base font-bold text-slate-900 dark:text-white mb-4">
                    Add New Trainer
                </h2>
                <AddTrainerForm />
            </div>

            <div className="lg:col-span-2 space-y-4">
                <div className="flex items-center justify-between">
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                        Gym Staff ({initialStaff.length})
                    </h2>
                </div>

                {actionError && (
                    <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs border border-rose-200 dark:border-rose-900/60">
                        {actionError}
                    </div>
                )}

                {initialStaff.length === 0 ? (
                    <div className="border border-dashed border-slate-300 dark:border-slate-800 rounded-2xl p-8 text-center bg-slate-50 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400 text-sm">
                        No trainers added yet. Create your first trainer login on the left.
                    </div>
                ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {initialStaff.map((member) => {
                            const rowBusy = isPending && busyId === member.id
                            return (
                                <div
                                    key={member.id}
                                    className={`bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4 transition-opacity ${
                                        !member.is_active ? 'opacity-70' : ''
                                    }`}
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div>
                                            <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                                                {member.full_name}
                                            </h3>
                                            <span className="inline-flex items-center gap-1 mt-1 text-[11px] font-semibold capitalize text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 px-2 py-0.5 rounded-md border border-indigo-200/70 dark:border-indigo-800">
                                                <ShieldCheck className="w-3 h-3" />
                                                {member.role || 'trainer'}
                                            </span>
                                        </div>

                                        <span
                                            className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                                                member.is_active
                                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                                                    : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                                            }`}
                                        >
                                            {member.is_active ? 'Active' : 'Inactive'}
                                        </span>
                                    </div>

                                    <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                                        <div className="flex items-center gap-2">
                                            <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                            <span>{member.phone || 'No phone provided'}</span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <Dumbbell className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                            <span>{member.specialization || 'General Floor Trainer'}</span>
                                        </div>
                                        <div className="text-[11px] text-slate-400 pt-0.5">
                                            Added on {formatCreatedDate(member.created_at)}
                                        </div>
                                    </div>

                                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                                        <button
                                            type="button"
                                            disabled={rowBusy}
                                            onClick={() => handleToggle(member)}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-50 transition-colors cursor-pointer"
                                        >
                                            {rowBusy ? (
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            ) : (
                                                <Power className="w-3.5 h-3.5" />
                                            )}
                                            {member.is_active ? 'Deactivate' : 'Activate'}
                                        </button>

                                        <button
                                            type="button"
                                            disabled={rowBusy}
                                            onClick={() => handleDelete(member)}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-rose-200 dark:border-rose-900/70 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-900/70 text-rose-700 dark:text-rose-300 disabled:opacity-50 transition-colors cursor-pointer"
                                        >
                                            <Trash2 className="w-3.5 h-3.5" />
                                            Remove
                                        </button>
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                )}
            </div>
        </div>
    )
}