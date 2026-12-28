'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Layers, Tag } from 'lucide-react'
import { OffersManager } from '@/components/OffersManager'
import { DeletePlanButton } from '@/components/DeletePlanButton'
import { invalidateRenewalCatalogCache } from '@/hooks/useRenewalCatalog'
import { activatePlanNow, togglePlanStatus } from '@/app/actions/plans'
import { getPlanBucket, type PlanBucket } from '@/lib/plans'
import { getIstTodayIso } from '@/lib/dates'
import type { GymOffer } from '@/app/actions/offers'

type PlanItem = {
    id: string
    plan_name: string
    price: number
    duration_months: number
    is_active?: boolean | null
    effective_from?: string | null
}

type PlansAndOffersTabsProps = {
    plans: PlanItem[]
    offers: GymOffer[]
    isOwner: boolean
    addPlanForm: React.ReactNode
    exportPlanButton: React.ReactNode
}

type PlanFilterTab = 'all' | PlanBucket

export function PlansAndOffersTabs({
    plans,
    offers,
    isOwner,
    addPlanForm,
    exportPlanButton,
}: PlansAndOffersTabsProps) {
    const router = useRouter()
    const [activeTab, setActiveTab] = useState<'plans' | 'offers'>('plans')
    const [planFilter, setPlanFilter] = useState<PlanFilterTab>('active')
    const [actionError, setActionError] = useState<string | null>(null)
    const [busyPlanId, setBusyPlanId] = useState<string | null>(null)
    const [isPending, startTransition] = useTransition()

    const todayIso = getIstTodayIso()

    const counts = useMemo(() => {
        const result = { all: 0, active: 0, scheduled: 0, inactive: 0 }
        for (const plan of plans) {
            const bucket = getPlanBucket(
                { is_active: plan.is_active ?? true, effective_from: plan.effective_from },
                todayIso
            )
            if (!isOwner && bucket === 'inactive') continue
            result.all += 1
            result[bucket] += 1
        }
        return result
    }, [plans, isOwner, todayIso])

    const visiblePlans = useMemo(() => {
        return plans.filter((plan) => {
            const bucket = getPlanBucket(
                { is_active: plan.is_active ?? true, effective_from: plan.effective_from },
                todayIso
            )
            if (!isOwner && bucket === 'inactive') return false
            if (planFilter === 'all') return true
            return bucket === planFilter
        })
    }, [plans, isOwner, planFilter, todayIso])

    const handleTogglePlan = (plan: PlanItem) => {
        const isActive = plan.is_active ?? true
        setActionError(null)
        setBusyPlanId(plan.id)
        startTransition(async () => {
            try {
                const res = await togglePlanStatus(plan.id, isActive)
                if (!res?.success) {
                    setActionError(res?.error || 'Failed to update plan status')
                    return
                }
                invalidateRenewalCatalogCache()
                router.refresh()
            } finally {
                setBusyPlanId(null)
            }
        })
    }

    const handleActivateNow = (plan: PlanItem) => {
        setActionError(null)
        setBusyPlanId(plan.id)
        startTransition(async () => {
            try {
                const res = await activatePlanNow(plan.id)
                if (!res?.success) {
                    setActionError(res?.error || 'Failed to activate plan')
                    return
                }
                invalidateRenewalCatalogCache()
                router.refresh()
            } finally {
                setBusyPlanId(null)
            }
        })
    }

    return (
        <div className="space-y-6">
            {/* Top Segmented Tab Switcher */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                        {activeTab === 'plans' ? 'Membership Plans' : 'Special Offers'}
                    </h1>
                    <p className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm mt-1">
                        {activeTab === 'plans'
                            ? 'Manage pricing packages and subscription durations for your gym.'
                            : 'Create special-price offers and link them to matching membership plans.'}
                    </p>
                </div>

                <div
                    role="tablist"
                    aria-label="Plans and Offers switcher"
                    className="inline-grid grid-cols-2 w-full sm:w-auto bg-slate-100 dark:bg-slate-800/90 p-1 rounded-xl border border-slate-200 dark:border-slate-700 shrink-0"
                >
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'plans'}
                        onClick={() => setActiveTab('plans')}
                        className={`flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-all cursor-pointer ${
                            activeTab === 'plans'
                                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs border border-slate-200/60 dark:border-slate-700'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                    >
                        <Layers className="w-4 h-4" />
                        <span>Membership Plans</span>
                    </button>

                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'offers'}
                        onClick={() => setActiveTab('offers')}
                        className={`flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-all cursor-pointer ${
                            activeTab === 'offers'
                                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs border border-slate-200/60 dark:border-slate-700'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                    >
                        <Tag className="w-4 h-4" />
                        <span>Special Offers</span>
                    </button>
                </div>
            </div>

            {activeTab === 'plans' ? (
                <div className={`grid grid-cols-1 ${isOwner ? 'lg:grid-cols-3' : ''} gap-6 sm:gap-8`}>
                    {isOwner && (
                        <div className="bg-white dark:bg-slate-900 p-4 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm h-fit">
                            <h2 className="text-lg font-semibold mb-4 text-slate-900 dark:text-white">
                                Add new plan
                            </h2>
                            {addPlanForm}
                        </div>
                    )}

                    <div className={isOwner ? 'lg:col-span-2' : 'w-full'}>
                        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                                {isOwner ? 'Membership Plans' : 'Active Plans'}
                            </h2>

                            <div className="flex w-full flex-col items-stretch gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-1.5">
                                {exportPlanButton && <div className="w-full sm:contents">{exportPlanButton}</div>}
                                <div className="flex items-center gap-2 overflow-x-auto sm:contents">
                                    {(
                                        [
                                            { key: 'active', label: `Active (${counts.active})` },
                                            { key: 'scheduled', label: `Scheduled (${counts.scheduled})` },
                                            ...(isOwner
                                                ? [{ key: 'inactive' as const, label: `Inactive (${counts.inactive})` }]
                                                : []),
                                            { key: 'all', label: `All (${counts.all})` },
                                        ] as const
                                    ).map((tab) => (
                                        <button
                                            key={tab.key}
                                            type="button"
                                            onClick={() => setPlanFilter(tab.key)}
                                            className={`shrink-0 whitespace-nowrap sm:shrink sm:whitespace-normal px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                                                planFilter === tab.key
                                                    ? 'bg-slate-900 text-white dark:bg-emerald-600 border-transparent'
                                                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                                            }`}
                                        >
                                            {tab.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>

                        {actionError && (
                            <div className="mb-4 rounded-lg border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-300">
                                {actionError}
                            </div>
                        )}

                        {visiblePlans.length === 0 ? (
                            <div className="border border-dashed border-slate-300 dark:border-slate-800 rounded-xl p-8 text-center bg-slate-50 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400 text-sm">
                                {planFilter !== 'active'
                                    ? 'No plans in this view.'
                                    : isOwner
                                        ? 'No active plans right now. Add a new plan or check Inactive/All.'
                                        : 'No active plans right now. Check Scheduled/All.'}
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                {visiblePlans.map((plan) => {
                                    const isActive = plan.is_active ?? true
                                    const bucket = getPlanBucket(
                                        { is_active: isActive, effective_from: plan.effective_from },
                                        todayIso
                                    )
                                    const isBusy = isPending && busyPlanId === plan.id

                                    return (
                                        <div
                                            key={plan.id}
                                            className={`bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4 transition-all ${
                                                bucket === 'inactive'
                                                    ? 'opacity-60 bg-slate-50 dark:bg-slate-900/40'
                                                    : ''
                                            }`}
                                        >
                                            <div className="flex justify-between items-start gap-2">
                                                <div>
                                                    <h3 className="font-bold text-base sm:text-lg text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                                                        <span>{plan.plan_name}</span>
                                                        {bucket === 'scheduled' && (
                                                            <span className="text-[10px] bg-amber-100 text-amber-700 dark:bg-amber-950/80 dark:text-amber-300 border border-amber-200 dark:border-amber-800 px-2 py-0.5 rounded-full font-medium">
                                                                Scheduled ({plan.effective_from})
                                                            </span>
                                                        )}
                                                        {bucket === 'inactive' && (
                                                            <span className="text-[10px] bg-red-100 text-red-600 dark:bg-red-950/80 dark:text-red-400 border border-red-200 dark:border-red-900 px-2 py-0.5 rounded-full font-medium">
                                                                Inactive
                                                            </span>
                                                        )}
                                                    </h3>
                                                    <p className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
                                                        ₹{plan.price}
                                                    </p>
                                                </div>
                                                <span className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-semibold px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700 shrink-0">
                                                    {plan.duration_months} Month{plan.duration_months > 1 ? 's' : ''}
                                                </span>
                                            </div>

                                            {isOwner && (
                                                <div className="flex flex-wrap items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800 text-xs gap-2">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        {bucket === 'scheduled' && (
                                                            <button
                                                                type="button"
                                                                disabled={isBusy}
                                                                onClick={() => handleActivateNow(plan)}
                                                                className="px-3 py-1.5 rounded-md font-medium bg-emerald-600 text-white hover:bg-emerald-500 transition-colors cursor-pointer disabled:opacity-50"
                                                            >
                                                                {isBusy ? 'Activating...' : 'Activate Now'}
                                                            </button>
                                                        )}

                                                        <button
                                                            type="button"
                                                            disabled={isBusy}
                                                            onClick={() => handleTogglePlan(plan)}
                                                            className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                                                                isActive
                                                                    ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-900/80 border border-amber-200/60 dark:border-amber-900/50'
                                                                    : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/80 border border-emerald-200/60 dark:border-emerald-900/50'
                                                            }`}
                                                        >
                                                            {isBusy
                                                                ? 'Updating...'
                                                                : isActive
                                                                    ? 'Mark Inactive'
                                                                    : 'Mark Active'}
                                                        </button>
                                                    </div>

                                                    <DeletePlanButton planId={plan.id} planName={plan.plan_name} />
                                                </div>
                                            )}
                                        </div>
                                    )
                                })}
                            </div>
                        )}
                    </div>
                </div>
            ) : (
                <OffersManager
                    offers={offers}
                    plans={plans.map((p) => ({
                        id: String(p.id),
                        plan_name: p.plan_name,
                        price: Number(p.price),
                        duration_months: Number(p.duration_months),
                        is_active: p.is_active,
                    }))}
                    isOwner={isOwner}
                />
            )}
        </div>
    )
}