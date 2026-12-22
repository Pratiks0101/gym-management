'use client'

import { useCallback, useEffect, useState } from 'react'
import { getMembershipPlans } from '@/app/actions/plans'
import { getOffers, type GymOffer } from '@/app/actions/offers'
import { getPlanBucket } from '@/lib/plans'

export type RenewalPlan = {
    id: string
    name?: string
    is_active?: boolean | null
    effective_from?: string | null
    [key: string]: unknown
}

type CatalogSnapshot = {
    todayIso: string
    plans: RenewalPlan[]
    offers: GymOffer[]
    fetchedAt: number
    generation: number
}

const CATALOG_TTL_MS = 60_000
const CATALOG_CHANNEL_NAME = 'gymchakra_renewal_catalog_v1'

let cachedSnapshot: CatalogSnapshot | null = null
let inFlightPromise: Promise<{ plans: RenewalPlan[]; offers: GymOffer[]; error: string | null }> | null = null
let inFlightKey: string | null = null
let cacheGeneration = 0
let catalogChannel: BroadcastChannel | null = null

function getCatalogChannel() {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null
    if (!catalogChannel) {
        catalogChannel = new BroadcastChannel(CATALOG_CHANNEL_NAME)
    }
    return catalogChannel
}

export function invalidateRenewalCatalogCache(broadcast = true) {
    cachedSnapshot = null
    inFlightPromise = null
    inFlightKey = null
    cacheGeneration += 1
    if (broadcast) {
        getCatalogChannel()?.postMessage({ type: 'invalidate', generation: cacheGeneration })
    }
}

function hasValidSnapshot(todayIso: string) {
    return (
        cachedSnapshot !== null &&
        cachedSnapshot.todayIso === todayIso &&
        cachedSnapshot.generation === cacheGeneration &&
        Date.now() - cachedSnapshot.fetchedAt < CATALOG_TTL_MS
    )
}

async function fetchCatalogOnce(todayIso: string, force = false) {
    const requestKey = `${todayIso}:${cacheGeneration}`

    if (!force && hasValidSnapshot(todayIso)) {
        return {
            plans: cachedSnapshot!.plans,
            offers: cachedSnapshot!.offers,
            error: null,
        }
    }

    if (!force && inFlightPromise && inFlightKey === requestKey) {
        return inFlightPromise
    }

    const targetGeneration = cacheGeneration
    inFlightKey = requestKey

    const runFetch = async () => {
        try {
            const [plansRes, offersRes] = await Promise.all([getMembershipPlans(), getOffers()])

            const offersOk = Boolean(offersRes?.success)
            const plansOk = Boolean(plansRes && plansRes.success !== false && Array.isArray(plansRes.data))

            if (!offersOk || !plansOk) {
                return {
                    plans: cachedSnapshot?.plans ?? [],
                    offers: cachedSnapshot?.offers ?? [],
                    error:
                        (!offersOk && offersRes?.error) ||
                        (plansRes && 'error' in plansRes && typeof plansRes.error === 'string' ? plansRes.error : null) ||
                        'Could not load plans & offers. Retry to continue.',
                }
            }

            const activePlans = ((plansRes?.data || []) as RenewalPlan[]).filter(
                (p) =>
                    getPlanBucket(
                        {
                            is_active: p.is_active ?? true,
                            effective_from: p.effective_from,
                        },
                        todayIso
                    ) === 'active'
            )

            const offers = offersRes.data ?? []
            cachedSnapshot = {
                todayIso,
                plans: activePlans,
                offers,
                fetchedAt: Date.now(),
                generation: targetGeneration,
            }

            return { plans: activePlans, offers, error: null }
        } catch {
            return {
                plans: cachedSnapshot?.plans ?? [],
                offers: cachedSnapshot?.offers ?? [],
                error: 'Temporary delay while loading plans & offers. Please retry.',
            }
        } finally {
            if (inFlightKey === requestKey) {
                inFlightPromise = null
                inFlightKey = null
            }
        }
    }

    inFlightPromise = runFetch()
    return inFlightPromise
}

export function useRenewalCatalog(todayIso: string) {
    const [plans, setPlans] = useState<RenewalPlan[]>(() =>
        cachedSnapshot?.todayIso === todayIso ? cachedSnapshot.plans : []
    )
    const [offers, setOffers] = useState<GymOffer[]>(() =>
        cachedSnapshot?.todayIso === todayIso ? cachedSnapshot.offers : []
    )
    const [seenGeneration, setSeenGeneration] = useState<number>(() =>
        cachedSnapshot?.todayIso === todayIso ? cachedSnapshot.generation : cacheGeneration
    )
    const [isLoading, setIsLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)

    useEffect(() => {
        const channel = getCatalogChannel()
        if (!channel) return

        const onMessage = (event: MessageEvent<{ type?: string; generation?: number }>) => {
            if (event.data?.type !== 'invalidate') return
            if (typeof event.data.generation === 'number' && event.data.generation > cacheGeneration) {
                cacheGeneration = event.data.generation
            } else {
                cacheGeneration += 1
            }
            cachedSnapshot = null
            inFlightPromise = null
            inFlightKey = null
            setPlans([])
            setOffers([])
            setError(null)
        }

        channel.addEventListener('message', onMessage)
        return () => channel.removeEventListener('message', onMessage)
    }, [])

    const needsForceRefresh = seenGeneration !== cacheGeneration

    const ensureCatalogLoaded = useCallback(
        async (force = false) => {
            const shouldForce = force || needsForceRefresh
            if (!shouldForce && hasValidSnapshot(todayIso)) {
                setPlans(cachedSnapshot!.plans)
                setOffers(cachedSnapshot!.offers)
                setSeenGeneration(cachedSnapshot!.generation)
                setError(null)
                return
            }

            setIsLoading(true)
            setError(null)
            try {
                const res = await fetchCatalogOnce(todayIso, shouldForce)
                setPlans(res.plans)
                setOffers(res.offers)
                setSeenGeneration(cacheGeneration)
                setError(res.error)
            } finally {
                setIsLoading(false)
            }
        },
        [todayIso, needsForceRefresh]
    )

    const refreshCatalog = useCallback(() => ensureCatalogLoaded(true), [ensureCatalogLoaded])

    return {
        plans,
        offers,
        isLoading,
        error,
        needsForceRefresh,
        ensureCatalogLoaded,
        refreshCatalog,
    }
}