'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
    ShieldCheck,
    Phone,
    Dumbbell,
    Trash2,
    Power,
    Loader2,
    Mail,
    Copy,
    Check,
    KeyRound,
    Eye,
    EyeOff,
    X,
} from 'lucide-react'
import { toggleTrainerStatus, deleteTrainerAccount, resetTrainerPassword } from '@/app/actions/staff'
import { AddTrainerForm } from '@/components/AddTrainerForm'
import { formatIsoToDDMMYYYY } from '@/lib/dates'

export type StaffMemberRow = {
    id: string
    gym_id: string
    user_id: string | null
    full_name: string
    email: string | null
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
    const [actionSuccess, setActionSuccess] = useState<string | null>(null)
    const [copiedEmailId, setCopiedEmailId] = useState<string | null>(null)

    // Inline password reset state
    const [resettingId, setResettingId] = useState<string | null>(null)
    const [newPassword, setNewPassword] = useState('')
    const [showResetPassword, setShowResetPassword] = useState(false)

    const handleCopyEmail = async (staffId: string, email: string) => {
        try {
            await navigator.clipboard.writeText(email)
            setCopiedEmailId(staffId)
            setTimeout(() => setCopiedEmailId((prev) => (prev === staffId ? null : prev)), 2000)
        } catch {
            // Ignore clipboard errors in restricted contexts
        }
    }

    const handleToggle = (staff: StaffMemberRow) => {
        setActionError(null)
        setActionSuccess(null)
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

    const handlePasswordResetSubmit = (staff: StaffMemberRow) => {
        setActionError(null)
        setActionSuccess(null)

        if (newPassword.trim().length < 6) {
            setActionError('Password must be at least 6 characters long.')
            return
        }

        setBusyId(staff.id)
        startTransition(async () => {
            const res = await resetTrainerPassword(staff.id, newPassword)
            setBusyId(null)
            if (!res.success) {
                setActionError(res.error || 'Failed to reset trainer password')
                return
            }
            setResettingId(null)
            setNewPassword('')
            setShowResetPassword(false)
            setActionSuccess(`Password updated for ${staff.full_name}.`)
            router.refresh()
        })
    }

    const handleDelete = (staff: StaffMemberRow) => {
        setActionError(null)
        setActionSuccess(null)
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

                {actionSuccess && (
                    <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs border border-emerald-200 dark:border-emerald-900/60">
                        {actionSuccess}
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
                            const isResettingThis = resettingId === member.id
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
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                                <span className="truncate">
                                                    {member.email || 'No login email'}
                                                </span>
                                            </div>
                                            {member.email && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleCopyEmail(member.id, member.email!)}
                                                    title="Copy login email"
                                                    className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0 cursor-pointer"
                                                >
                                                    {copiedEmailId === member.id ? (
                                                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                                                    ) : (
                                                        <Copy className="w-3.5 h-3.5" />
                                                    )}
                                                </button>
                                            )}
                                        </div>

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

                                    {isResettingThis && (
                                        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5">
                                            <div className="flex items-center justify-between">
                                                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                                                    Set New Password
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setResettingId(null)
                                                        setNewPassword('')
                                                        setShowResetPassword(false)
                                                    }}
                                                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                                                >
                                                    <X className="w-3.5 h-3.5" />
                                                </button>
                                            </div>
                                            <div className="relative">
                                                <input
                                                    type={showResetPassword ? 'text' : 'password'}
                                                    value={newPassword}
                                                    onChange={(e) => setNewPassword(e.target.value)}
                                                    placeholder="Min. 6 characters"
                                                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 pr-9 text-xs text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => setShowResetPassword((prev) => !prev)}
                                                    aria-label={showResetPassword ? 'Hide password' : 'Show password'}
                                                    className="absolute inset-y-0 right-0 flex items-center pr-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                                                >
                                                    {showResetPassword ? (
                                                        <Eye className="w-3.5 h-3.5" />
                                                    ) : (
                                                        <EyeOff className="w-3.5 h-3.5" />
                                                    )}
                                                </button>
                                            </div>
                                            <button
                                                type="button"
                                                disabled={rowBusy}
                                                onClick={() => handlePasswordResetSubmit(member)}
                                                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50 cursor-pointer"
                                            >
                                                {rowBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                                Save Password
                                            </button>
                                        </div>
                                    )}

                                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                                        <div className="flex items-center gap-2">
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

                                            {member.user_id && (
                                                <button
                                                    type="button"
                                                    disabled={rowBusy}
                                                    onClick={() => {
                                                        setActionError(null)
                                                        setActionSuccess(null)
                                                        setShowResetPassword(false)
                                                        setNewPassword('')
                                                        setResettingId((prev) =>
                                                            prev === member.id ? null : member.id
                                                        )
                                                    }}
                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-amber-200 dark:border-amber-900/70 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 dark:hover:bg-amber-900/70 text-amber-700 dark:text-amber-300 disabled:opacity-50 transition-colors cursor-pointer"
                                                >
                                                    <KeyRound className="w-3.5 h-3.5" />
                                                    Reset Password
                                                </button>
                                            )}
                                        </div>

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