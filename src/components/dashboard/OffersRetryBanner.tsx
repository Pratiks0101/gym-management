'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { invalidateRenewalCatalogCache } from '@/hooks/useRenewalCatalog'
import { useRouter } from 'next/navigation'
import { AlertTriangle, RefreshCw } from 'lucide-react'

type OffersRetryBannerProps = {
    title?: string
    message?: string
}

const RETRY_RESET_MS = 8000

export function OffersRetryBanner({
    title,
    message = 'Offers could not be loaded right now due to a temporary connection delay. Please reload this page to try again.',
}: OffersRetryBannerProps) {
    const router = useRouter()
    const [isPending, startTransition] = useTransition()
    const [isReloading, setIsReloading] = useState(false)
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

    const busy = isPending || isReloading

    useEffect(() => {
        return () => {
            if (timerRef.current) clearTimeout(timerRef.current)
        }
    }, [])

    const handleRetry = () => {
        if (busy) return
        invalidateRenewalCatalogCache()
        setIsReloading(true)

        if (timerRef.current) clearTimeout(timerRef.current)
        timerRef.current = setTimeout(() => {
            setIsReloading(false)
        }, RETRY_RESET_MS)
        startTransition(() => {
            router.refresh()
        })
    }

    return (
        <div
            role="alert"
            className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/40 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
            <div className="flex items-start sm:items-center gap-2.5 text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5 sm:mt-0" />
                <p className="text-xs sm:text-sm font-medium">
                    {title ? <span className="font-semibold">{title}: </span> : null}
                    {message}
                </p>
            </div>

            <button
                type="button"
                onClick={handleRetry}
                disabled={busy}
                aria-busy={busy}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-500 disabled:opacity-60 disabled:cursor-not-allowed text-white transition-colors shrink-0 cursor-pointer"
            >
                <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                {busy ? 'Reloading...' : 'Reload / Retry'}
            </button>
        </div>
    )
}