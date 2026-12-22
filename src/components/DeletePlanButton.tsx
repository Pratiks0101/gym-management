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

    const handleDelete = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault()
        const confirmed = window.confirm(
            `Are you sure you want to delete "${planName}"? This action cannot be undone.`
        )
        if (!confirmed) return

        setIsDeleting(true)
        try {
            const res = await deleteMembershipPlan(planId)
            if (!res?.success) {
                const msg =
                    res?.error ||
                    'Cannot delete this plan while subscriptions exist. Mark it inactive instead.'
                if (onError) {
                    onError(msg)
                } else {
                    alert(msg)
                }
                return
            }
            invalidateRenewalCatalogCache()
            router.refresh()
        } catch (error: unknown) {
            const msg = error instanceof Error ? error.message : 'Failed to delete plan'
            if (onError) {
                onError(msg)
            } else {
                alert(msg)
            }
        } finally {
            setIsDeleting(false)
        }
    }

    return (
        <form onSubmit={handleDelete}>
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