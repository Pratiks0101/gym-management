'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createOffer, toggleOfferStatus, deleteOffer, type GymOffer } from '@/app/actions/offers'
import { invalidateRenewalCatalogCache } from '@/hooks/useRenewalCatalog'
import { formatIsoToDDMMYYYY } from '@/lib/dates'
import { Loader2, Sparkles, Tag, Trash2 } from 'lucide-react'

type PlanOption = {
    id: string
    plan_name: string
    price: number
    duration_months: number
    is_active?: boolean | null
}

type OffersManagerProps = {
    offers: GymOffer[]
    plans: PlanOption[]
    isOwner: boolean
}

export function OffersManager({ offers, plans, isOwner }: OffersManagerProps) {
    const router = useRouter()
    const [creating, setCreating] = useState(false)
    const [busyId, setBusyId] = useState<string | null>(null)
    const [feedbackError, setFeedbackError] = useState<string | null>(null)

    const [name, setName] = useState('')
    const [specialPrice, setSpecialPrice] = useState('')
    const [startsAt, setStartsAt] = useState('')
    const [endsAt, setEndsAt] = useState('')
    const [selectedPlanIds, setSelectedPlanIds] = useState<string[]>([])

    const parsedSpecialPrice = useMemo(() => {
        if (specialPrice.trim() === '') return null
        const n = Number(specialPrice)
        return Number.isFinite(n) && n >= 0 ? n : null
    }, [specialPrice])

    // Suggests plans that comfortably fit the entered special price and flags large mismatches
    const evaluatedPlans = useMemo(() => {
        const list = plans.map((plan) => {
            const basePrice = Number(plan.price || 0)
            let status: 'suggested' | 'mismatch' | 'neutral' = 'neutral'
            let reason = `${plan.duration_months} mo • ₹${basePrice}`

            if (parsedSpecialPrice !== null && basePrice > 0) {
                const ratio = parsedSpecialPrice / basePrice
                if (parsedSpecialPrice <= basePrice && ratio >= 0.6) {
                    status = 'suggested'
                    reason = `Suggested (${plan.duration_months} mo • ₹${basePrice})`
                } else if (parsedSpecialPrice > basePrice) {
                    status = 'mismatch'
                    reason = `Higher than ₹${basePrice} plan`
                } else {
                    status = 'mismatch'
                    reason = `Very low for ₹${basePrice} plan`
                }
            }

            return {
                ...plan,
                basePrice,
                status,
                reason,
            }
        })

        return list.sort((a, b) => {
            if (a.status === 'suggested' && b.status !== 'suggested') return -1
            if (b.status === 'suggested' && a.status !== 'suggested') return 1
            if (a.status === 'mismatch' && b.status !== 'mismatch') return 1
            if (b.status === 'mismatch' && a.status !== 'mismatch') return -1
            return a.basePrice - b.basePrice
        })
    }, [plans, parsedSpecialPrice])

    const suggestedPlanIds = useMemo(
        () => evaluatedPlans.filter((p) => p.status === 'suggested').map((p) => p.id),
        [evaluatedPlans]
    )

    const togglePlanSelection = (planId: string) => {
        setSelectedPlanIds((prev) =>
            prev.includes(planId) ? prev.filter((id) => id !== planId) : [...prev, planId]
        )
    }

    const applySuggestedPlans = () => {
        if (suggestedPlanIds.length > 0) {
            setSelectedPlanIds(suggestedPlanIds)
        }
    }

    const handleCreateOffer = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault()
        if (!isOwner) return

        setFeedbackError(null)
        if (!name.trim()) {
            setFeedbackError('Please enter an offer name.')
            return
        }
        if (parsedSpecialPrice === null) {
            setFeedbackError('Please enter a valid special price.')
            return
        }
        if (selectedPlanIds.length === 0) {
            setFeedbackError('Select at least one plan so the offer is never applied by mistake.')
            return
        }

        setCreating(true)
        const formData = new FormData()
        formData.set('name', name.trim())
        formData.set('special_price', String(parsedSpecialPrice))
        formData.set('starts_at', startsAt)
        formData.set('ends_at', endsAt)
        for (const planId of selectedPlanIds) {
            formData.append('plan_ids', planId)
        }

        try {
            const res = await createOffer(formData)
            if (!res.success) {
                setFeedbackError(res.error || 'Could not create offer')
                return
            }
            invalidateRenewalCatalogCache()
            setName('')
            setSpecialPrice('')
            setStartsAt('')
            setEndsAt('')
            setSelectedPlanIds([])
            router.refresh()
        } catch (error: unknown) {
            setFeedbackError(error instanceof Error ? error.message : 'Failed to create offer')
        } finally {
            setCreating(false)
        }
    }

    const handleToggle = async (offer: GymOffer) => {
        if (!isOwner) return
        setFeedbackError(null)
        setBusyId(offer.id)
        try {
            const res = await toggleOfferStatus(offer.id, offer.is_active)
            if (!res.success) {
                setFeedbackError(res.error || 'Could not update offer status')
                return
            }
            invalidateRenewalCatalogCache()
            router.refresh()
        } catch (error: unknown) {
            setFeedbackError(error instanceof Error ? error.message : 'Failed to update status')
        } finally {
            setBusyId(null)
        }
    }

    const handleDelete = async (offer: GymOffer) => {
        if (!isOwner) return
        const confirmed = window.confirm(
            `Delete offer "${offer.name}"? Past subscriptions and payments will stay unaffected.`
        )
        if (!confirmed) return

        setFeedbackError(null)
        setBusyId(offer.id)
        try {
            const res = await deleteOffer(offer.id)
            if (!res.success) {
                setFeedbackError(res.error || 'Could not delete offer')
                return
            }
            invalidateRenewalCatalogCache()
            router.refresh()
        } catch (error: unknown) {
            setFeedbackError(error instanceof Error ? error.message : 'Failed to delete offer')
        } finally {
            setBusyId(null)
        }
    }

    const visibleOffers = isOwner ? offers : offers.filter((o) => o.is_active)
    const planNameById = new Map(plans.map((p) => [p.id, p.plan_name]))

    return (
        <section className="space-y-5 pt-4 border-t border-slate-200 dark:border-slate-800">
            <div>
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
                    <Tag className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Special Offers</span>
                </h2>
                <p className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm mt-1">
                    Set a special price, pick matching plans, and define validity dates.
                </p>
            </div>

            {feedbackError && (
                <div
                    role="alert"
                    className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs sm:text-sm"
                >
                    {feedbackError}
                </div>
            )}

            <div className={`grid grid-cols-1 ${isOwner ? 'lg:grid-cols-3' : ''} gap-6`}>
                {isOwner && (
                    <div className="bg-white dark:bg-slate-900 p-4 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm h-fit">
                        <h3 className="text-base sm:text-lg font-semibold mb-4 text-slate-900 dark:text-white">
                            Create Offer
                        </h3>

                        <form onSubmit={handleCreateOffer} className="space-y-4">
                            <div>
                                <label
                                    htmlFor="offer_name"
                                    className="block text-sm font-medium mb-1.5 text-slate-700 dark:text-slate-300"
                                >
                                    Offer Name *
                                </label>
                                <input
                                    type="text"
                                    id="offer_name"
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    placeholder="e.g. Winter Offer"
                                    required
                                    disabled={creating}
                                    className="w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label
                                        htmlFor="starts_at"
                                        className="block text-xs font-medium mb-1 text-slate-700 dark:text-slate-300"
                                    >
                                        Start Date
                                    </label>
                                    <input
                                        type="date"
                                        id="starts_at"
                                        value={startsAt}
                                        onChange={(e) => setStartsAt(e.target.value)}
                                        disabled={creating}
                                        className="w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                    />
                                </div>
                                <div>
                                    <label
                                        htmlFor="ends_at"
                                        className="block text-xs font-medium mb-1 text-slate-700 dark:text-slate-300"
                                    >
                                        End Date
                                    </label>
                                    <input
                                        type="date"
                                        id="ends_at"
                                        value={endsAt}
                                        onChange={(e) => setEndsAt(e.target.value)}
                                        disabled={creating}
                                        className="w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                    />
                                </div>
                            </div>

                                                        <div>
                                <label
                                    htmlFor="special_price"
                                    className="block text-sm font-medium mb-1.5 text-slate-700 dark:text-slate-300"
                                >
                                    Special Price (₹) *
                                </label>
                                <input
                                    type="number"
                                    id="special_price"
                                    min="0"
                                    step="1"
                                    value={specialPrice}
                                    onChange={(e) => setSpecialPrice(e.target.value)}
                                    placeholder="e.g. 799"
                                    required
                                    disabled={creating}
                                    className="w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                />
                            </div>

                            <div className="space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                        Applicable Plans * ({selectedPlanIds.length} selected)
                                    </span>
                                    {suggestedPlanIds.length > 0 && (
                                        <button
                                            type="button"
                                            onClick={applySuggestedPlans}
                                            disabled={creating}
                                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                                        >
                                            <Sparkles className="w-3 h-3" />
                                            <span>Use Suggested</span>
                                        </button>
                                    )}
                                </div>

                                {plans.length === 0 ? (
                                    <p className="text-xs text-slate-500 dark:text-slate-400 p-2.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700">
                                        Create a membership plan first.
                                    </p>
                                ) : (
                                    <div className="max-h-48 overflow-y-auto space-y-1.5 p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50">
                                        {evaluatedPlans.map((plan) => {
                                            const checked = selectedPlanIds.includes(plan.id)
                                            return (
                                                <label
                                                    key={plan.id}
                                                    className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-xs cursor-pointer transition-colors ${
                                                        checked
                                                            ? 'bg-emerald-50/90 dark:bg-emerald-950/50 text-slate-900 dark:text-white border border-emerald-200 dark:border-emerald-800/70'
                                                            : 'hover:bg-white dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                                                    }`}
                                                >
                                                    <span className="flex items-center gap-2.5 min-w-0">
                                                        <input
                                                            type="checkbox"
                                                            checked={checked}
                                                            disabled={creating}
                                                            onChange={() => togglePlanSelection(plan.id)}
                                                            className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 shrink-0"
                                                        />
                                                        <span className="font-medium truncate">{plan.plan_name}</span>
                                                    </span>
                                                    <span
                                                        className={`text-[11px] shrink-0 font-medium ${
                                                            plan.status === 'suggested'
                                                                ? 'text-emerald-700 dark:text-emerald-400'
                                                                : plan.status === 'mismatch'
                                                                    ? 'text-amber-700 dark:text-amber-400'
                                                                    : 'text-slate-500 dark:text-slate-400'
                                                        }`}
                                                    >
                                                        {plan.reason}
                                                    </span>
                                                </label>
                                            )
                                        })}
                                    </div>
                                )}
                            </div>

                            <button
                                type="submit"
                                disabled={creating || plans.length === 0}
                                className="w-full bg-slate-900 dark:bg-emerald-600 text-white font-medium py-2.5 rounded-lg text-sm hover:bg-slate-800 dark:hover:bg-emerald-500 transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
                            >
                                {creating ? (
                                    <>
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                        <span>Saving...</span>
                                    </>
                                ) : (
                                    <span>Save Offer</span>
                                )}
                            </button>
                        </form>
                    </div>
                )}

                <div className={isOwner ? 'lg:col-span-2' : 'w-full'}>
                    <h3 className="text-base sm:text-lg font-semibold mb-3 text-slate-900 dark:text-white">
                        {isOwner ? 'Offers' : 'Active Offers'}
                    </h3>

                    {visibleOffers.length === 0 ? (
                        <div className="border border-dashed border-slate-300 dark:border-slate-800 rounded-xl p-6 text-center bg-slate-50 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400 text-sm">
                            No offers created yet.
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {visibleOffers.map((offer) => {
                                const isBusy = busyId === offer.id
                                const mappedPlanNames = (offer.plan_ids || [])
                                    .map((pid) => planNameById.get(pid))
                                    .filter(Boolean)

                                return (
                                    <div
                                        key={offer.id}
                                        className={`bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3 transition-all ${
                                            !offer.is_active ? 'opacity-60 bg-slate-50 dark:bg-slate-900/40' : ''
                                        }`}
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div>
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <h4 className="font-bold text-base text-slate-900 dark:text-white">
                                                        {offer.name}
                                                    </h4>
                                                    {!offer.is_active && (
                                                        <span className="text-[10px] bg-red-100 text-red-600 dark:bg-red-950/80 dark:text-red-400 border border-red-200 dark:border-red-900 px-2 py-0.5 rounded-full font-medium">
                                                            Inactive
                                                        </span>
                                                    )}
                                                </div>
                                                {offer.special_price !== null && (
                                                    <p className="text-xl font-extrabold text-emerald-700 dark:text-emerald-400 mt-1">
                                                        ₹{offer.special_price}
                                                    </p>
                                                )}
                                            </div>
                                        </div>

                                        <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1">
                                            <div>
                                                Plans:{' '}
                                                <span className="font-medium text-slate-700 dark:text-slate-300">
                                                    {mappedPlanNames.length > 0 ? mappedPlanNames.join(', ') : 'None'}
                                                </span>
                                            </div>
                                            {(offer.starts_at || offer.ends_at) && (
                                                <div>
                                                    Dates:{' '}
                                                    <span className="font-medium text-slate-700 dark:text-slate-300">
                                                        {offer.starts_at ? formatIsoToDDMMYYYY(offer.starts_at) : 'Start'}
                                                        {' → '}
                                                        {offer.ends_at ? formatIsoToDDMMYYYY(offer.ends_at) : 'Open'}
                                                    </span>
                                                </div>
                                            )}
                                        </div>

                                        {isOwner && (
                                            <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800 text-xs gap-2">
                                                <button
                                                    type="button"
                                                    disabled={isBusy}
                                                    onClick={() => handleToggle(offer)}
                                                    className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                                                        offer.is_active
                                                            ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400 hover:bg-amber-100 border border-amber-200/60 dark:border-amber-900/50'
                                                            : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 hover:bg-emerald-100 border border-emerald-200/60 dark:border-emerald-900/50'
                                                    }`}
                                                >
                                                    {isBusy ? 'Updating...' : offer.is_active ? 'Mark Inactive' : 'Mark Active'}
                                                </button>

                                                <button
                                                    type="button"
                                                    disabled={isBusy}
                                                    onClick={() => handleDelete(offer)}
                                                    className="px-3 py-1.5 bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400 hover:bg-red-100 border border-red-200/60 dark:border-red-900/50 rounded-md font-medium cursor-pointer transition-colors disabled:opacity-50 flex items-center gap-1"
                                                >
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                    <span>Delete</span>
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                )
                            })}
                        </div>
                    )}
                </div>
            </div>
        </section>
    )
}