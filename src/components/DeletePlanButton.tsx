'use client'

import { deleteMembershipPlan } from '@/app/actions/plans'
import { invalidateRenewalCatalogCache } from '@/hooks/useRenewalCatalog'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'

type DeletePlanButtonProps = {
    planId: string
    planName: string
    onError?: (message: string) => void
}

export function DeletePlanButton({ planId, planName, onError }: DeletePlanButtonProps) {
    const router = useRouter()
    const [isDeleting, setIsDeleting] = useState(false)
    const [errorMsg, setErrorMsg] = useState<string | null>(null)

    const showError = (message: string) => {
        if (onError) {
            onError(message)
        } else {
            setErrorMsg(message)
        }
    }

    const handleDelete = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault()
        const confirmed = window.confirm(
            `Are you sure you want to delete "${planName}"? This action cannot be undone.`
        )
        if (!confirmed) return

        setIsDeleting(true)
        setErrorMsg(null)
        try {
            const res = await deleteMembershipPlan(planId)
            if (!res?.success) {
                showError(res?.error || 'Failed to delete plan')
                return
            }
            invalidateRenewalCatalogCache()
            router.refresh()
        } catch (error: unknown) {
            showError(error instanceof Error ? error.message : 'Failed to delete plan')
        } finally {
            setIsDeleting(false)
        }
    }

    return (
        <form onSubmit={handleDelete} className={errorMsg ? 'flex w-full flex-col items-end gap-2' : undefined}>
            {errorMsg && (
                <div
                    role="alert"
                    className="flex w-full items-start justify-between gap-2 rounded-md border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 px-3 py-2 text-red-700 dark:text-red-300"
                >
                    <span>{errorMsg}</span>
                    <button
                        type="button"
                        onClick={() => setErrorMsg(null)}
                        className="shrink-0 font-semibold underline cursor-pointer"
                    >
                        Dismiss
                    </button>
                </div>
            )}
            <button
                type="submit"
                disabled={isDeleting}
                className="px-3 py-1.5 bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/80 border border-red-200/60 dark:border-red-900/50 rounded-md font-medium cursor-pointer transition-colors disabled:opacity-50 flex items-center gap-1.5"
            >
                {isDeleting ? (
                    <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Deleting...</span>
                    </>
                ) : (
                    <span>Delete</span>
                )}
            </button>
        </form>
    )
}