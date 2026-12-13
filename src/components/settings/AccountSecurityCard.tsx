'use client'

import { useState, useTransition } from 'react'
import { Shield, Mail, KeyRound, Eye, EyeOff, Loader2 } from 'lucide-react'
import { updateGymEmail, updateGymPassword } from '@/app/actions/gym-settings'

export function AccountSecurityCard({ currentEmail }: { currentEmail: string }) {
    const [isEmailPending, startEmailTransition] = useTransition()
    const [isPasswordPending, startPasswordTransition] = useTransition()

    const [newEmail, setNewEmail] = useState(currentEmail)
    const [emailStatus, setEmailStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

    const [newPassword, setNewPassword] = useState('')
    const [confirmPassword, setConfirmPassword] = useState('')
    const [showPassword, setShowPassword] = useState(false)
    const [passwordStatus, setPasswordStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

    const handleEmailUpdate = (e: React.SubmitEvent<HTMLFormElement>) => {
        e.preventDefault()
        setEmailStatus(null)

        startEmailTransition(async () => {
            const res = await updateGymEmail(newEmail)
            if (!res.success) {
                setEmailStatus({ type: 'error', text: res.error || 'Failed to update email' })
                return
            }
            setEmailStatus({ type: 'success', text: res.message || 'Verification email sent to ' + newEmail })
        })
    }

    const handlePasswordUpdate = (e: React.SubmitEvent<HTMLFormElement>) => {
        e.preventDefault()
        setPasswordStatus(null)

        startPasswordTransition(async () => {
            const res = await updateGymPassword(newPassword, confirmPassword)
            if (!res.success) {
                setPasswordStatus({ type: 'error', text: res.error || 'Failed to update password' })
                return
            }
            setNewPassword('')
            setConfirmPassword('')
            setPasswordStatus({ type: 'success', text: res.message || 'Password updated successfully' })
        })
    }

    return (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-6">
            <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center border border-indigo-200/70 dark:border-indigo-800">
                    <Shield className="w-5 h-5" />
                </div>
                <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                        Account & Security
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        Manage your owner sign-in email and password.
                    </p>
                </div>
            </div>

            {/* Email Update */}
            <form onSubmit={handleEmailUpdate} className="space-y-3 pb-6 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                    <Mail className="w-4 h-4 text-slate-400" />
                    <span>Login Email</span>
                </div>

                {emailStatus && (
                    <div
                        className={`p-3 rounded-xl text-xs border ${
                            emailStatus.type === 'success'
                                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/60'
                                : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-900/60'
                        }`}
                    >
                        {emailStatus.text}
                    </div>
                )}

                <div className="flex flex-col sm:flex-row gap-3">
                    <input
                        type="email"
                        required
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
                    />
                    <button
                        type="submit"
                        disabled={isEmailPending}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold border border-slate-300 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                        {isEmailPending && <Loader2 className="w-4 h-4 animate-spin" />}
                        Update Email
                    </button>
                </div>
            </form>

            {/* Password Update */}
            <form onSubmit={handlePasswordUpdate} className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                    <KeyRound className="w-4 h-4 text-slate-400" />
                    <span>Change Password</span>
                </div>

                {passwordStatus && (
                    <div
                        className={`p-3 rounded-xl text-xs border ${
                            passwordStatus.type === 'success'
                                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/60'
                                : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-900/60'
                        }`}
                    >
                        {passwordStatus.text}
                    </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="relative">
                        <input
                            type={showPassword ? 'text' : 'password'}
                            required
                            minLength={6}
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            placeholder="New password (min. 6 chars)"
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 pr-10 text-sm text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
                        />
                        <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            className="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                        >
                            {showPassword ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                        </button>
                    </div>

                    <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Confirm new password"
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
                    />
                </div>

                <div className="pt-1 flex justify-end">
                    <button
                        type="submit"
                        disabled={isPasswordPending}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-500 text-white disabled:opacity-50 transition-colors cursor-pointer"
                    >
                        {isPasswordPending && <Loader2 className="w-4 h-4 animate-spin" />}
                        Update Password
                    </button>
                </div>
            </form>
        </section>
    )
}