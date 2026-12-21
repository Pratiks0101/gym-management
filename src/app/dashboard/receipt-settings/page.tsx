import { getReceiptSettings } from '@/app/actions/receipt-settings'
import { requireDashboardAuth } from '@/lib/supabase/require-dashboard-auth'
import { ReceiptSettingsForm } from '@/components/ReceiptSettingsForm'

export default async function ReceiptSettingsPage() {
    const auth = await requireDashboardAuth({
        metricLabel: 'dashboard.receipt-settings.page.auth',
        requireRole: 'owner',
        accessDeniedMessage: 'Only gym owners can configure receipt settings.',
        timeoutMessage: 'Session or gym details took too long to respond due to a connection issue. Retry to continue.',
    })

    if (!auth.ok) return auth.fallback

    const { data, error } = await getReceiptSettings()

    return (
        <div className='p-5 sm:p-6 space-y-6 max-w-8xl mx-auto'>
            <div>
                <h1 className='text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white'>
                    Receipt Settings
                </h1>
                <p className='text-slate-500 dark:text-slate-400 text-xs sm:text-sm mt-1'>
                    Configure your gym identity, address, optional GSTIN, and receipt prefix.
                </p>
            </div>

            {error || !data ? (
                <div className='p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-sm border border-rose-200 dark:border-rose-900/60'>
                    {error || "Failed to load receipt settings."}
                </div>
            ) : (
                <ReceiptSettingsForm initialData={data} />
            )}
        </div>
    )
}