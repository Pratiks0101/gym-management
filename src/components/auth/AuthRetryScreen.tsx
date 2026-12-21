'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { RefreshCw, LogIn } from 'lucide-react'

const RETRY_RESET_MS = 8000

export function AuthRetryScreen({
    message = 'Session or gym details took too long to respond due to a temporary connection stall.',
}: {
    message?: string
}) {
    const router = useRouter()
    const [isPending, startTransition] = useTransition()
    const [isRetrying, setIsRetrying] = useState(false)
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

    const busy = isPending || isRetrying

    useEffect(() => {
        return () => {
            if (timerRef.current) clearTimeout(timerRef.current)
        }
    }, [])

    const handleRetry = () => {
        if (busy) return
        setIsRetrying(true)

        if (timerRef.current) clearTimeout(timerRef.current)
        timerRef.current = setTimeout(() => {
            setIsRetrying(false)
        }, RETRY_RESET_MS)

        startTransition(() => {
            router.refresh()
        })
    }

    return (
        <div className="min-h-[60vh] flex items-center justify-center p-6">
            <div className="max-w-md w-full rounded-2xl border border-amber-200 dark:border-amber-800 bg-white dark:bg-slate-900 p-6 text-center space-y-4 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    Connection Delayed
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300">{message}</p>
                <div className="flex items-center justify-center gap-3 pt-2">
                    <button
                        type="button"
                        onClick={handleRetry}
                        disabled={busy}
                        aria-busy={busy}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed text-white cursor-pointer"
                    >
                        <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
                        {busy ? 'Reloading...' : 'Retry'}
                    </button>
                    <Link
                        href="/login"
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                        <LogIn className="w-4 h-4" />
                        Back to Login
                    </Link>
                </div>
            </div>
        </div>
    )
}