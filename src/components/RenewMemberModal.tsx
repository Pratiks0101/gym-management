'use client'

import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { renewMemberSubscription } from '@/app/actions/members'
import { addDaysToIso, formatIsoToDDMMYYYY, getIstTodayIso } from '@/lib/dates'
import { getPlanBucket } from '@/lib/plans'
import { PostPaymentDialog, type PostPaymentReceiptData } from '@/components/shared/PostPaymentDialog'
import type { OfferOption } from '@/components/RegisterMemberForm'
import { RefreshCw, Loader2 } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from '@/components/ui/dialog'

type Plan = {
    id: string
    plan_name: string
    price: number
    duration_months: number
    is_active?: boolean | null
    effective_from?: string | null
}

type RenewMemberModalProps = {
    member: {
        id: string
        full_name: string
        phone?: string | null
        subscriptions?: Array<{ end_date: string }>
        valid_till?: string
    }
    plans: Plan[]
    offers?: OfferOption[]
    showText?: boolean
    onSuccess?: (receipt: PostPaymentReceiptData) => void
}

const INPUT_CLS =
    'w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed'
const SUMMARY_INPUT_CLS =
    'w-full p-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed'

function isOfferValidToday(offer: OfferOption, todayIso: string): boolean {
    if (offer.is_active === false || offer.special_price == null) return false
    const start = offer.starts_at?.slice(0, 10) ?? null
    const end = offer.ends_at?.slice(0, 10) ?? null
    return (!start || todayIso >= start) && (!end || todayIso <= end)
}

function getLatestEndDateIso(member: RenewMemberModalProps['member']): string | null {
    const dates = (member.subscriptions ?? [])
        .map((s) => s.end_date?.slice(0, 10))
        .filter((d): d is string => Boolean(d))
        .sort()
    return dates.at(-1) ?? member.valid_till?.slice(0, 10) ?? null
}

export default function RenewMemberModal({
    member,
    plans,
    offers = [],
    showText = false,
    onSuccess,
}: RenewMemberModalProps) {
    const router = useRouter()
    const todayIso = useMemo(() => getIstTodayIso(), [])

    const activePlans = useMemo(
        () =>
            plans.filter(
                (p) => getPlanBucket({ is_active: p.is_active ?? true, effective_from: p.effective_from }, todayIso) === 'active'
            ),
        [plans, todayIso]
    )

    const activeValidOffers = useMemo(
        () =>
            offers
                .filter((o) => isOfferValidToday(o, todayIso))
                .sort((a, b) => Number(a.special_price ?? 0) - Number(b.special_price ?? 0)),
        [offers, todayIso]
    )

    const dateMeta = useMemo(() => {
        const latestEnd = getLatestEndDateIso(member)
        if (!latestEnd) {
            return { defaultStart: todayIso, actualRenewal: null as string | null, isExpired: true, isAdvance: false }
        }
        const nextAfterEnd = addDaysToIso(latestEnd, 1)
        if (latestEnd >= todayIso) {
            return { defaultStart: nextAfterEnd, actualRenewal: nextAfterEnd, isExpired: false, isAdvance: nextAfterEnd > todayIso }
        }
        return { defaultStart: todayIso, actualRenewal: nextAfterEnd, isExpired: true, isAdvance: false }
    }, [member, todayIso])

    const [isOpen, setIsOpen] = useState(false)
    const [loading, setLoading] = useState(false)
    const [pricingMode, setPricingMode] = useState<'normal' | 'offer'>('normal')
    const [selectedPlanId, setSelectedPlanId] = useState(activePlans[0]?.id || '')
    const [selectedOfferId, setSelectedOfferId] = useState('')
    const [startDate, setStartDate] = useState(dateMeta.defaultStart)
    const [discount, setDiscount] = useState<number | ''>('')
    const [amountPaid, setAmountPaid] = useState<number | string>(Number(activePlans[0]?.price || 0))
    const [receiptOpen, setReceiptOpen] = useState(false)
    const [receiptData, setReceiptData] = useState<PostPaymentReceiptData | null>(null)

    const selectedOffer = pricingMode === 'offer' ? activeValidOffers.find((o) => o.id === selectedOfferId) || null : null
    const offerLinkedPlans = useMemo(() => {
        if (!selectedOffer?.plan_ids?.length) return []
        const allowed = new Set(selectedOffer.plan_ids.map(String))
        return activePlans.filter((p) => allowed.has(String(p.id)))
    }, [activePlans, selectedOffer])

    const selectedPlan =
        pricingMode === 'offer'
            ? offerLinkedPlans.find((p) => String(p.id) === selectedPlanId) || offerLinkedPlans[0] || null
            : activePlans.find((p) => p.id === selectedPlanId) || activePlans[0] || null

    const effectivePlanId = String(selectedPlan?.id || '')
    const baseRate =
        pricingMode === 'offer' && selectedOffer?.special_price != null
            ? Math.max(0, Number(selectedOffer.special_price))
            : Math.max(0, Number(selectedPlan?.price || 0))

    const numDiscount = discount === '' ? 0 : Math.max(0, Number(discount))
    const finalTotal = Math.max(0, baseRate - numDiscount)
    const numPaid = amountPaid === '' ? 0 : Math.max(0, Number(amountPaid))
    const calculatedDue = Math.max(0, finalTotal - numPaid)

    const resetPayment = (rate: number) => {
        setDiscount('')
        setAmountPaid(rate)
    }

    const handleOpenChange = (open: boolean) => {
        if (open) {
            const initialPlan = activePlans[0]
            setStartDate(dateMeta.defaultStart)
            setPricingMode('normal')
            setSelectedOfferId('')
            if (initialPlan) setSelectedPlanId(initialPlan.id)
            resetPayment(Math.max(0, Number(initialPlan?.price || 0)))
        }
        setIsOpen(open)
    }

    const handleSwitchMode = (mode: 'normal' | 'offer') => {
        setPricingMode(mode)
        if (mode === 'normal') {
            setSelectedOfferId('')
            const fallback = activePlans.find((p) => p.id === selectedPlanId) || activePlans[0]
            if (fallback) setSelectedPlanId(fallback.id)
            resetPayment(Math.max(0, Number(fallback?.price || 0)))
            return
        }
        const firstOffer = activeValidOffers[0]
        if (!firstOffer) {
            setSelectedOfferId('')
            setSelectedPlanId('')
            resetPayment(0)
            return
        }
        setSelectedOfferId(firstOffer.id)
        const allowed = new Set((firstOffer.plan_ids || []).map(String))
        const linked = activePlans.filter((p) => allowed.has(String(p.id)))
        setSelectedPlanId(linked[0] ? String(linked[0].id) : '')
        resetPayment(Math.max(0, Number(firstOffer.special_price ?? 0)))
    }

    const handleOfferChange = (offerId: string) => {
        setSelectedOfferId(offerId)
        const offer = activeValidOffers.find((o) => o.id === offerId)
        if (!offer) return
        const allowed = new Set((offer.plan_ids || []).map(String))
        const linked = activePlans.filter((p) => allowed.has(String(p.id)))
        setSelectedPlanId(linked[0] ? String(linked[0].id) : '')
        resetPayment(Math.max(0, Number(offer.special_price ?? 0)))
    }

    const handleDiscountChange = (valStr: string) => {
        if (valStr === '') {
            setDiscount('')
            setAmountPaid(baseRate)
            return
        }
        const valNum = Math.max(0, Number(valStr))
        setDiscount(valNum)
        setAmountPaid(Math.max(0, baseRate - valNum))
    }

    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault()
        if (!effectivePlanId) {
            alert(pricingMode === 'offer' ? 'Is offer ke saath koi plan linked nahi hai.' : 'Koi active plan available nahi hai.')
            return
        }

        const lockedStart =
            dateMeta.isExpired && dateMeta.actualRenewal
                ? startDate === dateMeta.actualRenewal
                    ? dateMeta.actualRenewal
                    : todayIso
                : dateMeta.defaultStart

        setLoading(true)
        const formData = new FormData()
        formData.append('member_id', member.id)
        formData.append('plan_id', effectivePlanId)
        if (pricingMode === 'offer' && selectedOfferId) formData.append('offer_id', selectedOfferId)
        formData.append('start_date', lockedStart)
        formData.append('total_amount', String(baseRate))
        formData.append('discount', String(numDiscount))
        formData.append('amount_paid', String(numPaid))

        const paymentMethodEl = e.currentTarget.elements.namedItem('payment_method') as HTMLSelectElement | null
        if (paymentMethodEl?.value) formData.append('payment_method', paymentMethodEl.value)
        if (selectedPlan) formData.append('duration_months', String(selectedPlan.duration_months))

        try {
            const result = await renewMemberSubscription(formData)
            setIsOpen(false)
            if (result?.receipt) {
                if (onSuccess) onSuccess(result.receipt)
                else {
                    setReceiptData(result.receipt)
                    setReceiptOpen(true)
                }
            } else {
                alert('Membership renewed successfully!')
                router.refresh()
            }
        } catch (error: unknown) {
            console.error(error)
            alert(error instanceof Error ? error.message : 'Failed to renew membership')
        } finally {
            setLoading(false)
        }
    }

    const activeStartDate =
        dateMeta.isExpired && dateMeta.actualRenewal
            ? startDate === dateMeta.actualRenewal
                ? dateMeta.actualRenewal
                : todayIso
            : dateMeta.defaultStart

    return (
        <>
            <Dialog open={isOpen} onOpenChange={handleOpenChange}>
                <DialogTrigger
                    title="Renew Membership"
                    className="flex items-center gap-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/80 dark:text-indigo-400 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 transition-colors cursor-pointer"
                >
                    <RefreshCw className="w-4 h-4" />
                    {showText && <span>Renew</span>}
                </DialogTrigger>

                <DialogContent className="sm:max-w-lg p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader className="text-left pr-8 pb-2 border-b border-slate-100 dark:border-slate-800">
                        <DialogTitle className="text-xl font-bold text-slate-900 dark:text-white">Renew Membership</DialogTitle>
                        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                            Member: <span className="font-semibold text-slate-800 dark:text-slate-200">{member.full_name}</span>
                        </p>
                    </DialogHeader>

                    {activeValidOffers.length > 0 && (
                        <div className="grid grid-cols-2 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 mt-2">
                        {(['normal', 'offer'] as const).map((mode) => (
                            <button
                            key={mode}
                            type="button"
                            disabled={loading}
                            onClick={() => handleSwitchMode(mode)}
                            className={`py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                                pricingMode === mode
                                ? mode === 'offer'
                                ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                                : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                                }`}
                                >
                                {mode === 'normal' ? 'Normal Plans' : `Offer Rates (${activeValidOffers.length})`}
                            </button>
                        ))}
                        </div>
                    )}

                    <form onSubmit={handleSubmit} className="space-y-4 pt-2 text-left">
                        {pricingMode === 'normal' ? (
                            <div className="space-y-1">
                                <label htmlFor="plan_id" className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                                    Select New Plan *
                                </label>
                                <select
                                    id="plan_id"
                                    name="plan_id"
                                    value={effectivePlanId}
                                    disabled={loading || activePlans.length === 0}
                                    onChange={(e) => {
                                        setSelectedPlanId(e.target.value)
                                        const p = activePlans.find((item) => item.id === e.target.value)
                                        if (p) resetPayment(Math.max(0, Number(p.price || 0)))
                                    }}
                                    className={INPUT_CLS}
                                    required
                                >
                                    {activePlans.length === 0 ? (
                                        <option value="">No active plans available</option>
                                    ) : (
                                        activePlans.map((plan) => (
                                            <option key={plan.id} value={plan.id}>
                                                {plan.plan_name} - ₹{plan.price} ({plan.duration_months} mo)
                                            </option>
                                        ))
                                    )}
                                </select>
                            </div>
                        ) : activeValidOffers.length === 0 ? (
                            <div className="p-3.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400 text-center">
                                No active offers available today. Switch to <strong>Normal Plans</strong> to renew at regular plan rates.
                            </div>
                        ) : (
                            <div className="space-y-2.5">
                                <div className="space-y-1">
                                    <label htmlFor="offer_rate_select" className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                                        Select Offer Rate *
                                    </label>
                                    <select
                                        id="offer_rate_select"
                                        value={selectedOfferId}
                                        disabled={loading}
                                        onChange={(e) => handleOfferChange(e.target.value)}
                                        className={INPUT_CLS}
                                    >
                                        {activeValidOffers.map((offer) => (
                                            <option key={offer.id} value={offer.id}>
                                                {offer.name} — ₹{offer.special_price}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                {offerLinkedPlans.length > 1 ? (
                                    <div className="space-y-1">
                                        <label htmlFor="offer_linked_plan" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                                            Duration / Plan *
                                        </label>
                                        <select
                                            id="offer_linked_plan"
                                            value={effectivePlanId}
                                            disabled={loading}
                                            onChange={(e) => setSelectedPlanId(e.target.value)}
                                            className={INPUT_CLS}
                                        >
                                            {offerLinkedPlans.map((plan) => (
                                                <option key={plan.id} value={plan.id}>
                                                    {plan.plan_name} ({plan.duration_months} mo)
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                ) : offerLinkedPlans.length === 1 ? (
                                    <div className="text-xs text-slate-500 dark:text-slate-400 px-1">
                                        Included duration:{' '}
                                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                                            {offerLinkedPlans[0].plan_name} ({offerLinkedPlans[0].duration_months} mo)
                                        </span>
                                    </div>
                                ) : (
                                    <div className="text-xs text-amber-600 dark:text-amber-400 px-1">
                                        Is offer ke saath koi plan linked nahi hai.
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Locked Start Date */}
                        <div className="space-y-1.5">
                            <div className="flex justify-between items-center">
                                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Renewal Start Date *</span>
                                {dateMeta.isAdvance && (
                                    <span className="text-[10px] font-semibold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                                        Advance Renewal (Locked)
                                    </span>
                                )}
                            </div>

                            {dateMeta.isExpired && dateMeta.actualRenewal ? (
                                <div className="flex flex-wrap items-center gap-2">
                                    {[
                                        { label: 'Today', iso: todayIso },
                                        { label: 'Actual Renewal Date', iso: dateMeta.actualRenewal },
                                    ].map((opt) => (
                                        <button
                                            key={opt.iso}
                                            type="button"
                                            disabled={loading}
                                            onClick={() => setStartDate(opt.iso)}
                                            className={`text-[11px] font-semibold px-3 py-1.5 rounded-lg border transition cursor-pointer ${
                                                activeStartDate === opt.iso
                                                    ? 'bg-indigo-600 text-white border-indigo-600'
                                                    : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                                            }`}
                                        >
                                            {opt.label} ({formatIsoToDDMMYYYY(opt.iso)})
                                        </button>
                                    ))}
                                </div>
                            ) : (
                                <div className="px-3 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 text-slate-800 dark:text-slate-200">
                                    {formatIsoToDDMMYYYY(activeStartDate)} (Locked)
                                </div>
                            )}
                            <input type="hidden" name="start_date" value={activeStartDate} />
                        </div>

                        {effectivePlanId && (
                            <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700/80 space-y-3">
                                <div className="flex items-center justify-between gap-2">
                                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Payment Summary</h3>
                                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                                        {pricingMode === 'offer' && selectedOffer ? `${selectedOffer.name}: ₹${baseRate}` : `Rate: ₹${baseRate}`}
                                    </span>
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label htmlFor="discount" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                                            Discount (₹)
                                        </label>
                                        <input
                                            type="number"
                                            id="discount"
                                            name="discount"
                                            min="0"
                                            disabled={loading}
                                            placeholder="0"
                                            value={discount}
                                            onChange={(e) => handleDiscountChange(e.target.value)}
                                            className={SUMMARY_INPUT_CLS}
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="amount_paid" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                                            Amount Paid *
                                        </label>
                                        <input
                                            type="number"
                                            id="amount_paid"
                                            name="amount_paid"
                                            min="0"
                                            disabled={loading}
                                            placeholder="0"
                                            value={amountPaid}
                                            onChange={(e) => setAmountPaid(e.target.value === '' ? '' : Number(e.target.value))}
                                            className={SUMMARY_INPUT_CLS}
                                            required
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-3 pt-1 items-center">
                                    <div>
                                        <label htmlFor="payment_method" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                                            Payment Method
                                        </label>
                                        <select name="payment_method" id="payment_method" disabled={loading} defaultValue="upi" className={SUMMARY_INPUT_CLS}>
                                            <option value="upi">UPI</option>
                                            <option value="cash">Cash</option>
                                            <option value="card">Card</option>
                                        </select>
                                    </div>
                                    <div className="flex flex-col justify-end text-right space-y-1">
                                        <div className="text-xs font-black text-slate-800 dark:text-slate-200">
                                            Final Total: <span className="font-bold text-slate-900 dark:text-white">₹{finalTotal}</span>
                                        </div>
                                        <div className="text-xs font-black text-slate-600 dark:text-slate-300">
                                            Pending Due:{' '}
                                            <span className={calculatedDue > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}>
                                                ₹{calculatedDue}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        <DialogFooter className="pt-4 flex gap-3 border-t border-slate-100 dark:border-slate-800">
                            <button
                                type="button"
                                onClick={() => setIsOpen(false)}
                                disabled={loading}
                                className="w-1/2 py-2.5 text-sm font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={loading || !effectivePlanId || (pricingMode === 'offer' && activeValidOffers.length === 0)}
                                className="w-1/2 bg-indigo-600 hover:bg-indigo-500 text-white py-2.5 text-sm font-semibold rounded-lg transition-colors disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
                            >
                                {loading ? (
                                    <>
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                        <span>Renewing...</span>
                                    </>
                                ) : (
                                    'Confirm Renewal'
                                )}
                            </button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {!onSuccess && (
                <PostPaymentDialog
                    open={receiptOpen}
                    onClose={() => {
                        setReceiptOpen(false)
                        router.refresh()
                    }}
                    receipt={receiptData}
                    mode="created"
                    isRegistration={false}
                />
            )}
        </>
    )
}