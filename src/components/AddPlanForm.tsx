'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createMembershipPlan } from '@/app/actions/plans'
import { invalidateRenewalCatalogCache } from '@/hooks/useRenewalCatalog'
import { Loader2 } from 'lucide-react'

export function AddPlanForm() {
    const router = useRouter()
    const [loading, setLoading] = useState(false)
    const [errorMsg, setErrorMsg] = useState<string | null>(null)

    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault()
        const form = e.currentTarget
        setLoading(true)
        setErrorMsg(null)

        try {
            const res = await createMembershipPlan(new FormData(form))
            if (!res?.success) {
                setErrorMsg(res?.error || 'Failed to create plan')
                return
            }
            invalidateRenewalCatalogCache()
            form.reset()
            router.refresh()
        } catch (error: unknown) {
            setErrorMsg(error instanceof Error ? error.message : 'Failed to create plan')
        } finally {
            setLoading(false)
        }
    }

    return (
        <form onSubmit={handleSubmit} className="space-y-4">
            {errorMsg && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-300">
                    {errorMsg}
                </div>
            )}

            <div>
                <label htmlFor="name" className="block text-sm font-medium mb-1.5 text-slate-700 dark:text-slate-300">
                    Plan Name
                </label>
                <input
                    type="text"
                    id="name"
                    name="name"
                    placeholder="e.g. Monthly Standard"
                    required
                    className="w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-lg p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:focus:ring-emerald-400"
                />
            </div>

            <div>
                <label htmlFor="price" className="block text-sm font-medium mb-1.5 text-slate-700 dark:text-slate-300">
                    Price (₹)
                </label>
                <input
                    type="number"
                    id="price"
                    name="price"
                    placeholder="1000"
                    required
                    min="0"
                    className="w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-lg p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:focus:ring-emerald-400"
                />
            </div>

            <div>
                <label htmlFor="duration_months" className="block text-sm font-medium mb-1.5 text-slate-700 dark:text-slate-300">
                    Duration (Months)
                </label>
                <input
                    type="number"
                    id="duration_months"
                    name="duration_months"
                    placeholder="1"
                    min="1"
                    required
                    className="w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-lg p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:focus:ring-emerald-400"
                />
            </div>

            <div>
                <label htmlFor="effective_from" className="block text-sm font-medium mb-1.5 text-slate-700 dark:text-slate-300">
                    Effective From (Optional)
                </label>
                <input
                    type="date"
                    id="effective_from"
                    name="effective_from"
                    className="w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:focus:ring-emerald-400"
                />
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Leave blank to activate immediately, or pick a future date to schedule it.
                </p>
            </div>

            <button
                type="submit"
                disabled={loading}
                className="w-full bg-slate-900 dark:bg-emerald-600 text-white font-medium py-2.5 rounded-lg text-sm hover:bg-slate-800 dark:hover:bg-emerald-500 transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
            >
                {loading ? (
                    <>
                        <Loader2 className="w-4 h-4 animate-spin text-white" />
                        <span>Saving Plan...</span>
                    </>
                ) : (
                    <span>Save Plan</span>
                )}
            </button>
        </form>
    )
}