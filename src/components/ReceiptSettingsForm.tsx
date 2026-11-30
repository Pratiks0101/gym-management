'use client'

import React, { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Check, Receipt, Save, Sparkles, ShieldCheck, AlertTriangle } from 'lucide-react'
import { saveReceiptSettings, activateGymOnboarding, type ReceiptSettingsData } from '@/app/actions/receipt-settings'
import{ ReceiptTemplate, type ReceiptLineItem } from './shared/ReceiptTemplate'

type ReceiptSettingsFormProps = {
    initialData: ReceiptSettingsData
}

const PREVIEW_ITEMS: ReceiptLineItem[] = [
    {
        qty: 1,
        description: 'Monthly Membership',
        unitCost: 1000,
        amount: 1000,
    },
]

function formatReceiptPrefix(rawPrefix: string): string {
    const cleaned = rawPrefix
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9-]/g, '')
        .replace(/^-+|-+$/g, '')
        .slice(0, 15)

    if (!cleaned) return 'RCP-'
    return `${cleaned}-`
}

export function ReceiptSettingsForm({ initialData }: ReceiptSettingsFormProps) {
    const router = useRouter()
    const [isOnboarded, setIsOnboarded] = useState(Boolean(initialData.is_onboarded))
    const [confirmActivate, setConfirmActivate] = useState(false)
    const [isActivating, startActivating] = useTransition()

    const [gymName, setGymName] = useState(initialData.gym_name)
    const [address, setAddress] = useState(initialData.address)
    const [phone, setPhone] = useState(initialData.phone)
    const [gstNumber, setGstNumber] = useState(initialData.gst_number ?? '')
    const [receiptPrefix, setReceiptPrefix] = useState(initialData.receipt_prefix)
    const [footerNote, setFooterNote] = useState(initialData.footer_note)
    const [showLogo, setShowLogo] = useState(initialData.show_logo)
    const [isPending, startTransition] = useTransition()

    const hasLogoAsset = Boolean(initialData.logo_url)
    const cleanPrefix = formatReceiptPrefix(receiptPrefix)
    const cleanGst = gstNumber.trim().toUpperCase()

    function handleActivateOnboarding() {
        startActivating(async () => {
            const res = await activateGymOnboarding(initialData.gym_id)
            if (!res.success) {
                toast.error(res.error || 'Failed to activate gym onboarding.')
                return
            }
            setIsOnboarded(true)
            setConfirmActivate(false)
            toast.success('Digital receipts activated permanently for your gym.')
            router.refresh()
        })
    }
    
    function handleSubmit(e: React.SubmitEvent<HTMLFormElement>) {
        e.preventDefault()

        startTransition(async () => {
            const res = await saveReceiptSettings({
                gym_id: initialData.gym_id,
                gym_name: gymName,
                logo_url: initialData.logo_url,
                show_logo: showLogo,
                address,
                phone,
                gst_number: cleanGst || null,
                receipt_prefix: cleanPrefix,
                footer_note: footerNote,
            })

            if (!res.success || !res.data) {
                toast.error(res.error || 'Failed to save receipt settings.')
                return
            }

            setGymName(res.data.gym_name)
            setAddress(res.data.address)
            setPhone(res.data.phone)
            setGstNumber(res.data.gst_number ?? '')
            setReceiptPrefix(res.data.receipt_prefix)
            setFooterNote(res.data.footer_note)
            setShowLogo(res.data.show_logo)
            toast.success('Receipt settings saved successfully.')
        })
    }

    return (
        <>
        <div className='space-y-6'>
            {/* {One Time digital receipt activation button} */}
            {isOnboarded ? (
                <div className='flex items-center justify-between gap-4 rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-5 py-3.5'>
                    <div className='flex items-center gap-3'>
                        <ShieldCheck className='w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0' />
                        <div>
                            <p className='text-sm font-bold text-emerald-900 dark:text-emerald-200'>
                                Digital Receipt Active
                            </p>
                            <p className='text-xs text-emerald-700 dark:text-emerald-400'>
                                Receipts and Whatsapp sharing are enabled across registration, renewals, due clearances abd payment logs.
                            </p>
                        </div>
                    </div>
                    <span className='text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-emerald-600 text-white shrink-0'>
                        Active
                    </span>
                </div>
            ) : (
                <div className='rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4'>
                    <div className='space-y-1.5'>
                        <div className='inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300'>
                            <Sparkles className='w-3.5 h-3.5' />
                            One Time Activation
                        </div>
                        <h2 className='text-base font-bold text-slate-900 dark:text-white'>
                            Start Digital Receipt Generation
                        </h2>
                        <p className='text-slate-600 dark:text-slate-400 max-w-2xl'>
                            Enable digital receipt generation and whatsapp sharing for member payments. This is a one-time activation, once turned on it cannot be disabled.
                        </p>
                    </div>

                    <div className='shrink-0'>
                        {!confirmActivate ? (
                            <button
                                type='button'
                                onClick={() => setConfirmActivate(true)}
                                disabled={isActivating}
                                className='inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-white transition-colors cursor-pointer disabled:opacity-50'
                            >
                                <Sparkles className='w-4 h-4' />
                                Activate Digital Receipts
                            </button>
                        ) : (
                            <div className='flex flex-col sm:flex-row sm:items-center gap-2 bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-amber-300 dark:border-amber-800'>
                                <span className='inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 dark:text-amber-300'>
                                    <AlertTriangle className='w-3.5 h-3.5 shrink-0' />
                                    Permanent action. Proceed?
                                </span>
                                <div className='flex items-center gap-2'>
                                    <button
                                        type='button'
                                        onClick={() => setConfirmActivate(false)}
                                        disabled={isActivating}
                                        className='px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer'
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type='button'
                                        onClick={handleActivateOnboarding}
                                        disabled={isActivating}
                                        className='px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer disabled:opacity-50'
                                    >
                                        {isActivating ? 'Activating...' : 'Yes! Enable'}
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
            <div className='grid grid-cols-1 lg:grid-cols-12 gap-6 items-start'>
                <form
                    onSubmit={handleSubmit}
                    className='lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5'
                >
                    <div className='flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4'>
                        <div>
                            <h2 className='text-base font-bold text-slate-900 dark:text-white'>
                                Receipt Details
                            </h2>
                            <p className='text-xs text-slate-500 dark:text-slate-400 mt-0.5'>
                                These details appear on receipts generated after member payments.
                            </p>
                        </div>
                        <Receipt className='w-5 h-5 text-emerald-600 dark:text-emerald-400' />
                    </div>

                    <div className='grid grid-cols-1 sm:grid-cols-2 gap-4'>
                        <div className='sm:col-span-2 space-y-1.5'>
                            <label className='block text-xs font-semibold text-slate-700 dark:text-slate-300'>
                                Gym Name <span className='text-rose-500'>*</span>
                            </label>
                            <input
                                type='text'
                                required
                                value={gymName}
                                onChange={(e) => setGymName(e.target.value)}
                                placeholder='Enter gym name'
                                className='w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500'
                            />
                        </div>

                        <div className='space-y-1.5'>
                            <label className='block text-xs font-semibold text-slate-700 dark:text-slate-300'>
                                Phone Number
                            </label>
                            <input
                                type='tel'
                                value={phone}
                                onChange={(e) => setPhone(e.target.value)}
                                placeholder='Enter phone number'
                                className='w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500'
                            />
                        </div>

                        <div className='space-y-1.5'>
                            <label className='block text-xs font-semibold text-slate-700 dark:text-slate-300'>
                                Receipt Number Prefix
                            </label>
                            <input
                                type='text'
                                value={receiptPrefix}
                                onChange={(e) => setReceiptPrefix(e.target.value)}
                                placeholder='RCP-'
                                className='w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm font-mono uppercase text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500'
                            />
                        </div>

                        <div className='sm:col-span-2 space-y-1.5'>
                            <label className='block text-xs font-semibold text-slate-700 dark:text-slate-300'>
                                GST Number / GSTIN <span className='text-slate-400 font-normal'>(Optional)</span>
                            </label>
                            <input
                                type='text'
                                maxLength={15}
                                value={gstNumber}
                                onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
                                placeholder='Enter GST Number'
                                className='w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm font-mono uppercase text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500'
                            />
                        </div>

                        <div className='sm:col-span-2 space-y-1.5'>
                            <label className='block text-xs font-semibold text-slate-700 dark:text-slate-300'>
                                Gym Address
                            </label>
                            <textarea
                                rows={3}
                                value={address}
                                onChange={(e) => setAddress(e.target.value)}
                                placeholder='Enter Gym Address'
                                className='w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm font-mono text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500'
                            />
                        </div>

                        <div className='sm:col-span-2 flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5'>
                            <div>
                                <p className='text-xs font-semibold text-slate-900 dark:text-slate-200'>
                                    Show Gym Logo on Receipt
                                </p>
                                <p className='text-[11px] text-slate-500 dark:text-slate-400'>
                                    {hasLogoAsset
                                        ? 'Uses your uploaded gym logo in the receipt header'
                                        : 'No gym logo uploaded, initials fallback will be shown'}
                                </p>
                            </div>

                            <button
                                type='button'
                                disabled={!hasLogoAsset}
                                onClick={() => setShowLogo((prev) => !prev)}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-40 cursor-pointer ${
                                    showLogo && hasLogoAsset
                                        ? 'bg-emerald-600 text-white'
                                        : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                }`}
                            >
                                {showLogo && hasLogoAsset && <Check className='h-4 w-4' />}
                                {showLogo && hasLogoAsset ? 'Shown' : 'Hidden'}
                            </button>
                        </div>

                        <div className='sm:col-span-2 space-y-1.5'>
                            <label className='block text-xs font-semibold text-slate-700 dark:text-slate-300'>
                                Footer Note / Terms <span className='text-slate-400 font-normal'>(Optional)</span>
                            </label>
                            <textarea
                                rows={2}
                                value={footerNote}
                                onChange={(e) => setFooterNote(e.target.value)}
                                placeholder='Thank you for staying consistent! Membership fees are non-transferable.'
                                className='w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500 resize-none'
                            />
                        </div>
                    </div>

                    <div className='flex justify-end pt-2'>
                        <button
                            type='submit'
                            disabled={isPending}
                            className='inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50 transition-colors cursor-pointer'
                        >
                            <Save className='w-4 h-4' />
                            {isPending ? 'Saving...' : 'Save Receipt Settings'}
                        </button>
                    </div>
                </form>

                <div className='lg:col-span-5 bg-slate-100 dark:bg-slate-950/70 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3'>
                    <div className='flex items-center justify-between'>
                        <span className='text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400'>
                            Live Receipt Preview
                        </span>
                        <span className='text-[11px] font-mono px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'>
                            Sample Receipt
                        </span>
                    </div>

                    <ReceiptTemplate 
                        gymName={gymName}
                        logoUrl={initialData.logo_url}
                        showLogo={showLogo}
                        address={address}
                        phone={phone}
                        gstNumber={gstNumber}
                        receiptNumber={`${cleanPrefix}202611-001`}
                        receiptDate=""
                        paymentMode="UPI"
                        validUntil=""
                        memberName="Member Name"
                        memberPhone=""
                        memberEmail=""
                        items={PREVIEW_ITEMS}
                        totalAmount={0}
                        notes=""
                        footerBanner={footerNote}
                    />
                </div>
            </div>
        </>
    )
}