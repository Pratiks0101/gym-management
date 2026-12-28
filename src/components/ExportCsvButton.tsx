'use client'

import { useState } from 'react'
import { Download, Loader2 } from 'lucide-react'

export default function ExportCsvButton({ resource }: { resource: 'members' | 'plans' }) {
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)

    async function download() {
        setLoading(true)
        setError(null)
        try {
            const response = await fetch(`/api/${resource}/export`, { cache: 'no-store' })
            if (!response.ok) {
                const body = await response.json().catch(() => null)
                throw new Error(typeof body?.error === 'string' ? body.error : 'Export failed. Please try again.')
            }
            const filename = response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1]
            if (!filename) throw new Error('Export response is missing its filename.')
            const url = URL.createObjectURL(await response.blob())
            const link = document.createElement('a')
            link.href = url
            link.download = filename
            link.click()
            URL.revokeObjectURL(url)
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Export failed. Please try again.')
        } finally {
            setLoading(false)
        }
    }

    return (
        <div>
            <button
                type="button"
                onClick={download}
                disabled={loading}
                className="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                {loading ? 'Exporting…' : 'Export CSV'}
            </button>
            {error && <p role="alert" className="mt-1 text-xs text-rose-600 dark:text-rose-400">{error}</p>}
        </div>
    )
}
