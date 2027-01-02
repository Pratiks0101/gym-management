'use client'

import Image from 'next/image'
import { useState, useMemo, type ComponentProps } from 'react'
import { useRouter } from 'next/navigation'
import { Clock, MessageCircle, Search, X } from 'lucide-react'
import { formatIsoToDDMMYYYY } from '@/lib/dates'
import { generateMembershipRenewalReminderLink } from '@/lib/whatsapp'
import type { GymOffer } from '@/app/actions/offers'
import { PostPaymentDialog, type PostPaymentReceiptData } from '../shared/PostPaymentDialog'
import RenewMemberModal from '../RenewMemberModal'

type ExpiringMember = {
    id?: string | number
    full_name?: string | null
    phone?: string | null
    photo_url?: string | null
}

type ExpiringSubscription = {
    id: string | number
    member_id?: string | number
    full_name?: string | null
    phone?: string | null
    end_date: string
    plan_name?: string | null
    members?: ExpiringMember | null
    membership_plans?: { plan_name?: string | null } | null
    plans?: { name?: string | null } | null
}

type ExpiringProps = {
    expiringSoon: ExpiringSubscription[]
    gymName?: string
    plans: ComponentProps<typeof RenewMemberModal>['plans']
    offers?: GymOffer[]
    onBeforeRenew?: () => Promise<void> | void
    isCatalogLoading?: boolean
}

export function ExpiringSubscriptionsWidget({expiringSoon, gymName = 'Test Gym', plans, offers = [], onBeforeRenew, isCatalogLoading = false}: ExpiringProps) {
    const router = useRouter()
    const [searchQuery, setSearchQuery] = useState('')
    const [receiptOpen, setReceiptOpen] = useState(false)
    const [receiptData, setReceiptData] = useState<PostPaymentReceiptData | null>(null)

    const filteredExpiring = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        if (!q) return expiringSoon
        return expiringSoon.filter((sub) => {
            const fullName = (sub.full_name || sub.members?.full_name || '').toLowerCase()
            const phone = sub.phone || sub.members?.phone || ''
            return fullName.includes(q) || phone.includes(q)
        })
    }, [searchQuery, expiringSoon])

    const handleRenewalSuccess = (receipt: PostPaymentReceiptData) => {
        setReceiptData(receipt)
        setReceiptOpen(true)
    }

    const handleReceiptClose = () => {
        setReceiptOpen(false)
        router.refresh()
    }

    return (
        <>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                    <h2 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
                        <Clock className="w-5 h-5 text-amber-500 shrink-0" />
                        <span>Expiring Soon (Next 7 Days)</span>
                    </h2>
                    <span className="text-xs bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-400 font-semibold px-2.5 py-1 rounded-full border border-amber-200 dark:border-amber-800 shrink-0">
                        {expiringSoon.length} Members
                    </span>
                </div>

                {expiringSoon.length === 0 ? (
                    <div className="p-6 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg text-slate-500 dark:text-slate-400 text-sm">
                        No subscriptions expiring in the next 7 days.
                    </div>
                ) : (
                    <div className="space-y-3">
                        {expiringSoon.length > 5 && (
                            <div className="relative">
                                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                                <input
                                    type="text"
                                    placeholder="Search by name or phone..."
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl pl-10 pr-9 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
                                />
                                {searchQuery && (
                                    <button
                                        type="button"
                                        onClick={() => setSearchQuery('')}
                                        aria-label="Clear search"
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                                    >
                                        <X className="w-3.5 h-3.5" />
                                    </button>
                                )}
                            </div>
                        )}

                        <div className="max-h-87.5 overflow-y-auto pr-1 divide-y divide-slate-100 dark:divide-slate-800">
                            {filteredExpiring.length === 0 ? (
                                <p className="text-xs text-slate-400 text-center py-4">No matching members found.</p>
                            ) : (
                                filteredExpiring.map((sub, index) => {
                                    const fullName = sub.full_name || sub.members?.full_name || 'Member'
                                    const phone = sub.phone || sub.members?.phone || ''
                                    const photoUrl = sub.members?.photo_url
                                    const planName = sub.plan_name || sub.membership_plans?.plan_name || sub.plans?.name || 'Standard Plan'
                                    const formattedDate = formatIsoToDDMMYYYY(sub.end_date)
                                    const id = String(sub.members?.id ?? sub.member_id ?? sub.id)
                                    const rowKey = sub.id != null
                                        ? `expiring-${String(sub.id)}-${id}`
                                        : `expiring-${index}-${id || formattedDate}`

                                    const whatsappUrl = generateMembershipRenewalReminderLink({
                                        phone,
                                        memberName: fullName,
                                        planName,
                                        expiryDate: formattedDate,
                                        gymName,
                                    })

                                    return (
                                        <div key={rowKey} className="py-3 flex items-center justify-between gap-2 sm:gap-3">
                                            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                                                {photoUrl ? (
                                                    <Image
                                                        src={photoUrl}
                                                        alt={fullName}
                                                        width={36}
                                                        height={36}
                                                        className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                                                    />
                                                ) : (
                                                    <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 font-bold text-xs flex items-center justify-center text-slate-700 dark:text-slate-300 shrink-0">
                                                        {fullName.slice(0, 2).toUpperCase()}
                                                    </div>
                                                )}
                                                <div className="min-w-0">
                                                    <p className="font-semibold text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                                                        {fullName}
                                                    </p>
                                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                                        {planName}
                                                    </p>
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-2 shrink-0">
                                                <div className="text-right hidden md:block">
                                                    <p className="text-xs font-bold text-amber-600 dark:text-amber-400">
                                                        Expires: {formattedDate}
                                                    </p>
                                                </div>

                                                <div className="flex items-center gap-1.5 shrink-0">
                                                    <a
                                                        href={whatsappUrl}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/80 dark:text-emerald-400 text-xs font-semibold px-2 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 flex items-center gap-1 transition"
                                                        title="Send WhatsApp Reminder"
                                                    >
                                                        <span className="hidden sm:inline">Remind</span>
                                                        <MessageCircle className="w-3.5 h-3.5 fill-emerald-600 dark:fill-emerald-400 text-transparent" />
                                                    </a>

                                                    <RenewMemberModal
                                                        member={{
                                                            ...sub.members,
                                                            id,
                                                            full_name: fullName,
                                                            phone,
                                                            valid_till: sub.end_date,
                                                            subscriptions: [{ end_date: sub.end_date }],
                                                        }}
                                                        plans={plans}
                                                        offers={offers}
                                                        showText={true}
                                                        onSuccess={handleRenewalSuccess}
                                                        onBeforeRenew={onBeforeRenew}
                                                        isCatalogLoading={isCatalogLoading}
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    )
                                })
                            )}
                        </div>
                    </div>
                )}
            </div>

            <PostPaymentDialog
                open={receiptOpen}
                onClose={handleReceiptClose}
                receipt={receiptData}
                mode="created"
                isRegistration={false}
            />
        </>
    )
}