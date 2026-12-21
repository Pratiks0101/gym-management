'use client'

import React, { useState, useRef, useMemo } from "react"
import PhotoUpload from "./PhotoUpload"
import { addMember, type DuplicateMemberMatch } from "@/app/actions/members"
import { PostPaymentDialog, type PostPaymentReceiptData } from "@/components/shared/PostPaymentDialog"
import { formatIsoToDDMMYYYY, getIstTodayIso } from "@/lib/dates"
import { AlertTriangle, Loader2 } from "lucide-react"

type Plan = {
    id: string | number
    plan_name: string
    price: number | string
    duration_months: number
}

export type OfferOption = {
    id: string
    name: string
    special_price: number | null
    is_active?: boolean
    starts_at?: string | null
    ends_at?: string | null
    plan_ids?: string[]
}

type RegisterMemberFormProp = {
    plans: Plan[]
    offers?: OfferOption[]
}

const FIELD_CLS =
    "w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg p-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:opacity-60 disabled:cursor-not-allowed"
const LABEL_CLS = "block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300"

function isOfferValidOnDate(offer: OfferOption, todayIso: string): boolean {
    if (offer.is_active === false || offer.special_price == null) return false
    const startDay = offer.starts_at?.slice(0, 10) ?? null
    const endDay = offer.ends_at?.slice(0, 10) ?? null
    return (!startDay || todayIso >= startDay) && (!endDay || todayIso <= endDay)
}

export default function RegisterMemberForm({ plans, offers = [] }: RegisterMemberFormProp) {
    const [selectedFile, setSelectedFile] = useState<File | null>(null)
    const [loading, setLoading] = useState(false)
    const [uploadKey, setUploadKey] = useState(0)
    const [pricingMode, setPricingMode] = useState<'normal' | 'offer'>('normal')
    const [selectedPlanId, setSelectedPlanId] = useState("")
    const [selectedOfferId, setSelectedOfferId] = useState("")
    const [discount, setDiscount] = useState<number | string>("")
    const [amountPaidOverride, setAmountPaidOverride] = useState<number | string | null>(null)
    const [receiptOpen, setReceiptOpen] = useState(false)
    const [receiptData, setReceiptData] = useState<PostPaymentReceiptData | null>(null)
    const [duplicateWarning, setDuplicateWarning] = useState<{
        message: string
        matches: DuplicateMemberMatch[]
    } | null>(null)

    const nameInputRef = useRef<HTMLInputElement>(null)
    const formRef = useRef<HTMLFormElement>(null)
    const todayIso = getIstTodayIso()

    const activeValidOffers = useMemo(
        () =>
            offers
                .filter((o) => isOfferValidOnDate(o, todayIso))
                .sort((a, b) => Number(a.special_price ?? 0) - Number(b.special_price ?? 0)),
        [offers, todayIso]
    )

    const selectedOffer = useMemo(
        () => (pricingMode === 'offer' ? activeValidOffers.find((o) => o.id === selectedOfferId) || null : null),
        [pricingMode, activeValidOffers, selectedOfferId]
    )

    const offerLinkedPlans = useMemo(() => {
        if (!selectedOffer?.plan_ids?.length) return []
        const allowedIds = new Set(selectedOffer.plan_ids.map(String))
        return plans.filter((p) => allowedIds.has(String(p.id)))
    }, [plans, selectedOffer])

    const foundPlan = useMemo(
        () => plans.find((p) => String(p.id) === selectedPlanId) || null,
        [plans, selectedPlanId]
    )

    const regularPlanPrice = Math.max(0, Number(foundPlan?.price || 0))
    const baseRate = selectedOffer ? Math.max(0, Number(selectedOffer.special_price ?? regularPlanPrice)) : regularPlanPrice
    const hasSelection = pricingMode === 'offer' ? Boolean(selectedOffer && selectedPlanId) : Boolean(selectedPlanId)
    const numDiscount = Math.min(baseRate, Math.max(0, Number(discount || 0)))
    const finalTotal = Math.max(0, baseRate - numDiscount)
    const amountPaid = hasSelection ? (amountPaidOverride ?? finalTotal) : ""
    const numPaid = amountPaid === "" ? 0 : Math.max(0, Number(amountPaid))
    const calculatedDue = Math.max(0, finalTotal - numPaid)

    const syncPlanForOffer = (offer: OfferOption | undefined) => {
        if (!offer?.plan_ids?.length) return setSelectedPlanId("")
        const allowedIds = new Set(offer.plan_ids.map(String))
        const linked = plans.filter((p) => allowedIds.has(String(p.id)))
        setSelectedPlanId(linked[0] ? String(linked[0].id) : "")
    }

    const handleSwitchMode = (nextMode: 'normal' | 'offer') => {
        setPricingMode(nextMode)
        setDiscount("")
        setAmountPaidOverride(null)
        if (nextMode === 'normal') {
            setSelectedOfferId("")
            setSelectedPlanId("")
            return
        }
        const firstOffer = activeValidOffers[0]
        setSelectedOfferId(firstOffer?.id || "")
        syncPlanForOffer(firstOffer)
    }

    const handleOfferChange = (offerId: string) => {
        setSelectedOfferId(offerId)
        setDiscount("")
        setAmountPaidOverride(null)
        syncPlanForOffer(activeValidOffers.find((o) => o.id === offerId))
    }

    const handleDiscountChange = (valStr: string) => {
        setAmountPaidOverride(null)
        if (valStr === '') return setDiscount('')
        const parsed = Math.max(0, Number(valStr))
        setDiscount(Number.isFinite(parsed) ? Math.min(baseRate, parsed) : 0)
    }

    const resetFormAndFocus = () => {
        formRef.current?.reset()
        setSelectedFile(null)
        setPricingMode('normal')
        setSelectedPlanId("")
        setSelectedOfferId("")
        setDiscount("")
        setAmountPaidOverride(null)
        setDuplicateWarning(null)
        setUploadKey((prev) => prev + 1)
        setTimeout(() => nameInputRef.current?.focus(), 100)
    }

    const clearDuplicateOnEdit = () => {
        if (duplicateWarning) setDuplicateWarning(null)
    }

    const submitRegistration = async (forceDuplicate: boolean) => {
        const form = formRef.current
        if (!form) return
        if (pricingMode === 'offer' && !selectedPlanId) {
            alert('Is offer ke saath koi plan linked nahi hai.')
            return
        }

        setLoading(true)
        setDuplicateWarning(null)

        const formData = new FormData(form)
        formData.set('plan_id', selectedPlanId)
        if (pricingMode === 'offer' && selectedOfferId) formData.set('offer_id', selectedOfferId)
        else formData.delete('offer_id')
        if (selectedFile) formData.append('avatar_file', selectedFile)
        if (forceDuplicate) formData.set('confirm_duplicate', 'true')

        try {
            const t0 = performance.now()
            const result = await addMember(formData)
            console.log(`addMember API call took ${(performance.now() - t0).toFixed(0)} ms`)

            if (!result.success && result.duplicateWarning) {
                setDuplicateWarning({ message: result.message, matches: result.matches })
                return
            }
            if (result.success) {
                if (result.receipt) {
                    setReceiptData(result.receipt)
                    setReceiptOpen(true)
                } else {
                    resetFormAndFocus()
                    alert('Member registered successfully!')
                }
            }
        } catch (error: unknown) {
            console.error(error)
            alert(error instanceof Error ? error.message : 'Failed to register member')
        } finally {
            setLoading(false)
        }
    }

    return (
        <>
            <form ref={formRef} onSubmit={(e) => { e.preventDefault(); void submitRegistration(false) }} className="space-y-4">
                <PhotoUpload key={uploadKey} disabled={loading} onImageSelected={setSelectedFile} />

                <div>
                    <label htmlFor="full_name" className={LABEL_CLS}>Full Name *</label>
                    <input type="text" id="full_name" name="full_name" ref={nameInputRef} disabled={loading} placeholder="Enter Full Name" required onChange={clearDuplicateOnEdit} className={FIELD_CLS} />
                </div>

                <div>
                    <label htmlFor="phone" className={LABEL_CLS}>Phone Number *</label>
                    <input type="tel" id="phone" name="phone" disabled={loading} placeholder="Enter Phone Number" required onChange={clearDuplicateOnEdit} className={FIELD_CLS} />
                </div>

                <div className="grid grid-cols-3 gap-3">
                    <div className="col-span-2">
                        <label htmlFor="email" className={LABEL_CLS}>Email (Optional)</label>
                        <input type="email" id="email" name="email" disabled={loading} placeholder="xyzabc@gmail.com" className={FIELD_CLS} />
                    </div>
                    <div>
                        <label htmlFor="gender" className={LABEL_CLS}>Gender</label>
                        <select name="gender" id="gender" disabled={loading} className={FIELD_CLS}>
                            <option value="male">Male</option>
                            <option value="female">Female</option>
                            <option value="other">Other</option>
                        </select>
                    </div>
                </div>

                {activeValidOffers.length > 0 && (
                    <div className="grid grid-cols-2 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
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

                {pricingMode === 'normal' || activeValidOffers.length === 0 ? (
                    <div>
                        <label htmlFor="plan_id" className={LABEL_CLS}>Select Plan *</label>
                        <select
                            name="plan_id"
                            id="plan_id"
                            value={selectedPlanId}
                            disabled={loading}
                            onChange={(e) => { setSelectedPlanId(e.target.value); setDiscount(""); setAmountPaidOverride(null) }}
                            required
                            className={FIELD_CLS}
                        >
                            <option value="">Select a plan...</option>
                            {plans.map((plan) => (
                                <option key={plan.id} value={plan.id}>{plan.plan_name} - ₹{plan.price} ({plan.duration_months} mo)</option>
                            ))}
                        </select>
                    </div>
                ) : (
                    <div className="space-y-3">
                        <div>
                            <label htmlFor="offer_id" className={LABEL_CLS}>Select Offer Rate *</label>
                            <select name="offer_id" id="offer_id" value={selectedOfferId} disabled={loading} onChange={(e) => handleOfferChange(e.target.value)} required className={FIELD_CLS}>
                                {activeValidOffers.map((offer) => (
                                    <option key={offer.id} value={offer.id}>{offer.name} - ₹{offer.special_price}</option>
                                ))}
                            </select>
                        </div>

                        {offerLinkedPlans.length > 1 ? (
                            <div>
                                <label htmlFor="offer_linked_plan_id" className="block text-xs font-medium mb-1 text-slate-600 dark:text-slate-400">Duration / Plan *</label>
                                <select id="offer_linked_plan_id" value={selectedPlanId} disabled={loading} onChange={(e) => setSelectedPlanId(e.target.value)} required className={FIELD_CLS}>
                                    {offerLinkedPlans.map((plan) => (
                                        <option key={plan.id} value={plan.id}>{plan.plan_name} ({plan.duration_months} mo)</option>
                                    ))}
                                </select>
                            </div>
                        ) : offerLinkedPlans.length === 1 ? (
                            <div className="text-xs text-slate-500 dark:text-slate-400 px-1">
                                Included duration: <span className="font-semibold text-slate-800 dark:text-slate-200">{offerLinkedPlans[0].plan_name} ({offerLinkedPlans[0].duration_months} mo)</span>
                            </div>
                        ) : (
                            <div className="text-xs text-amber-600 dark:text-amber-400 px-1">Is offer ke saath koi plan linked nahi hai.</div>
                        )}
                    </div>
                )}

                <div>
                    <label htmlFor="start_date" className={LABEL_CLS}>Joining Date</label>
                    <input type="date" id="start_date" name="start_date" disabled={loading} defaultValue={todayIso} className={FIELD_CLS} />
                </div>

                {hasSelection && (
                    <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700/80 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Payment Summary</h3>
                            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                                {selectedOffer ? `${selectedOffer.name}: ₹${baseRate}` : `Rate: ₹${baseRate}`}
                            </span>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label htmlFor="discount" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Discount (₹)</label>
                                <input type="number" name="discount" id="discount" min="0" max={baseRate} disabled={loading} placeholder="0" value={discount} onChange={(e) => handleDiscountChange(e.target.value)} className={FIELD_CLS} />
                            </div>
                            <div>
                                <label htmlFor="amount_paid" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1 shrink-0">Amount Paid (₹) *</label>
                                <input
                                    type="number"
                                    name="amount_paid"
                                    id="amount_paid"
                                    min="0"
                                    disabled={loading}
                                    placeholder="0"
                                    value={amountPaid}
                                    onChange={(e) => {
                                        if (e.target.value === "") return setAmountPaidOverride("")
                                        const parsed = Math.max(0, Number(e.target.value))
                                        setAmountPaidOverride(Number.isFinite(parsed) ? parsed : 0)
                                    }}
                                    className={FIELD_CLS}
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3 pt-1">
                            <div>
                                <label htmlFor="payment_method" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Payment Method</label>
                                <select name="payment_method" id="payment_method" disabled={loading} defaultValue="upi" className={FIELD_CLS}>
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
                                    Pending Due:{" "}
                                    <span className={`font-bold ${calculatedDue > 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                                        ₹{calculatedDue}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {duplicateWarning && (
                    <div role="alert" className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 space-y-3">
                        <div className="flex items-start gap-2.5">
                            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                            <div className="space-y-1 text-xs sm:text-sm">
                                <p className="font-bold text-amber-950 dark:text-amber-100">Possible Duplicate Member</p>
                                <p className="text-amber-900 dark:text-amber-200">{duplicateWarning.message}</p>
                            </div>
                        </div>

                        <div className="space-y-2">
                            {duplicateWarning.matches.map((match) => (
                                <div key={match.id} className="px-3 py-2 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-amber-200 dark:border-amber-800/70 text-xs flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <span className="font-semibold text-slate-900 dark:text-white">{match.full_name}</span>
                                        <span className="text-slate-500 dark:text-slate-400"> • {match.phone}</span>
                                    </div>
                                    <div className="text-slate-700 dark:text-slate-300">
                                        {match.latestSubscription ? (
                                            <span>
                                                Sub: <strong className="capitalize">{match.latestSubscription.status || '-'}</strong> • Valid Till:{" "}
                                                <strong>{match.latestSubscription.end_date ? formatIsoToDDMMYYYY(match.latestSubscription.end_date) : '-'}</strong>
                                            </span>
                                        ) : (
                                            <span>Member: <strong className="capitalize">{match.status || 'active'}</strong></span>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                            <button type="button" disabled={loading} onClick={() => setDuplicateWarning(null)} className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-amber-400 dark:border-amber-600 text-amber-950 dark:text-amber-100 hover:bg-amber-100/70 dark:hover:bg-amber-900/50 transition-colors cursor-pointer disabled:opacity-50">
                                Cancel / Review
                            </button>
                            <button type="button" disabled={loading} onClick={() => void submitRegistration(true)} className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-white transition-colors cursor-pointer disabled:opacity-50">
                                Add Anyway
                            </button>
                        </div>
                    </div>
                )}

                <button
                    type="submit"
                    disabled={loading}
                    className="w-full flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold py-2.5 rounded-lg text-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
                >
                    {loading ? <><Loader2 className="w-4 h-4 animate-spin" /><span>Registering...</span></> : <span>Register Member</span>}
                </button>
            </form>

            <PostPaymentDialog open={receiptOpen} onClose={() => { setReceiptOpen(false); resetFormAndFocus() }} receipt={receiptData} mode="created" isRegistration={true} />
        </>
    )
}