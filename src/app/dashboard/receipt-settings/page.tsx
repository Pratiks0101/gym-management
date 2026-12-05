import { getReceiptSettings } from '@/app/actions/receipt-settings'
import { getAuthGymContext } from '@/lib/supabase/auth-context'
import { redirect } from 'next/navigation'
import { ReceiptSettingsForm } from '@/components/ReceiptSettingsForm'

export default async function ReceiptSettingsPage() {
    const { user, gym, role } = await getAuthGymContext()
    if (!user) redirect('/login')
    if (!gym || !role) redirect('/access-pending')
    if (role !== 'owner') redirect('/dashboard')
        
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