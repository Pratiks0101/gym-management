// 'use server'

// import { cache } from 'react'
// import { revalidatePath } from 'next/cache'
// import { getAuthGymContext } from '@/lib/supabase/auth-context'
// import { getIstTodayIso, parseDDMMYYYYToIso } from '@/lib/dates'
// import { measureAsync } from '@/lib/performance'

// export type GymOffer = {
//     id: string
//     gym_id: string
//     name: string
//     description: string | null
//     special_price: number | null
//     is_active: boolean
//     starts_at: string | null
//     ends_at: string | null
//     created_at: string
//     plan_ids?: string[]
// }

// type AuthGymContext = Awaited<ReturnType<typeof getAuthGymContext>>
// type SupabaseServerClient = AuthGymContext['supabase']

// const OFFERS_QUERY_TIMEOUT_MS = 5000
// const USER_MSG_LOAD_TIMEOUT =
//     'Offers could not be loaded right now due to a temporary connection delay. Please reload this page to try again.'
// const USER_MSG_ACTION_TIMEOUT =
//     'Saving took longer than expected due to a connection delay. Please wait a moment and reload/check the list before retrying.'

// class OffersTimeoutError extends Error {
//     constructor(label: string, timeoutMs: number) {
//         super(`[offers:${label}] Timed out after ${timeoutMs}ms`)
//         this.name = 'OffersTimeoutError'
//     }
// }

// async function withTimeout<T>(promise: PromiseLike<T>, label: string): Promise<T> {
//     let timer: ReturnType<typeof setTimeout> | undefined
//     const timeoutPromise = new Promise<never>((_, reject) => {
//         timer = setTimeout(() => reject(new OffersTimeoutError(label, OFFERS_QUERY_TIMEOUT_MS)), OFFERS_QUERY_TIMEOUT_MS)
//     })
//     return await Promise.race([Promise.resolve(promise), timeoutPromise]).finally(() => {
//         if (timer) clearTimeout(timer)
//     })
// }

// function logOffersStall(stage: string, gymId: string, err: unknown, userAction: string) {
//     const isTimeout = err instanceof OffersTimeoutError
//     const detail = err instanceof Error ? err.message : String(err)
//     const message = `[offers-stall] stage=${stage} gymId=${gymId} timeout=${isTimeout} reason="${detail}" | user_guidance="${userAction}"`

//     if (stage === 'list' && isTimeout) {
//         console.warn(message)
//         return
//     }

//     console.error(message)
// }

// async function runOfferOperation<T>(
//     stage: string,
//     gymId: string,
//     fn: () => PromiseLike<{ data?: T | null; error: { message?: string } | null }>,
//     guidance: string,
//     fallbackError: string
// ): Promise<{ ok: true; data: T | null | undefined } | { ok: false; error: string; timedOut: boolean }> {
//     try {
//         const res = await withTimeout(fn(), stage)
//         if (res.error) {
//             logOffersStall(stage, gymId, res.error.message || 'db error', guidance)
//             return { ok: false, error: USER_MSG_ACTION_TIMEOUT, timedOut: false }
//         }
//         return { ok: true, data: res.data }
//     } catch (err) {
//         const timedOut = err instanceof OffersTimeoutError
//         logOffersStall(stage, gymId, err, guidance)
//         return { ok: false, error: timedOut ? USER_MSG_ACTION_TIMEOUT : fallbackError, timedOut }
//     }
// }

// async function requireGymContext(requireOwner = false) {
//     const auth = await getAuthGymContext()
//     if (auth.authStatus === 'auth_timeout' || auth.authStatus === 'context_timeout') {
//         return { error: 'Connection delayed while verifying your session. Please retry.' as const }
//     }
//     const { supabase, user, gym, role } = auth
//     if (!user) return { error: 'Unauthorized access' as const }
//     if (!gym) return { error: 'Gym not found' as const }
//     if (requireOwner && role !== 'owner') {
//         return { error: 'Unauthorized: Only gym owners can manage offers' as const }
//     }
//     return { supabase, gymId: gym.id }
// }

// function revalidateOfferViews() {
//     revalidatePath('/dashboard')
//     revalidatePath('/dashboard/plans')
//     revalidatePath('/dashboard/members')
// }

// function normalizeDateToIso(raw: FormDataEntryValue | null): string | null {
//     if (typeof raw !== 'string') return null
//     const val = raw.trim()
//     if (!val) return null
//     if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return `${val}T00:00:00.000Z`
//     if (/^\d{2}\/\d{2}\/\d{4}$/.test(val)) return `${parseDDMMYYYYToIso(val)}T00:00:00.000Z`
//     const parsed = new Date(val)
//     if (Number.isNaN(parsed.getTime())) throw new Error('Invalid offer date')
//     return parsed.toISOString()
// }

// const fetchCachedOffersByGymId = cache(
//     async (
//         supabase: SupabaseServerClient,
//         gymId: string
//     ): Promise<{ offers: GymOffer[]; error: string | null; timedOut?: boolean }> => {
//         try {
//             const [{ data: offers, error }, { data: offerPlans, error: planMapError }] =
//                 await measureAsync('offers.list', () =>
//                     withTimeout(
//                         Promise.all([
//                             supabase
//                                 .from('offers')
//                                 .select('id, gym_id, name, description, special_price, is_active, starts_at, ends_at, created_at')
//                                 .eq('gym_id', gymId)
//                                 .order('created_at', { ascending: false }),
//                             supabase
//                                 .from('offer_plans')
//                                 .select('offer_id, plan_id')
//                                 .eq('gym_id', gymId),
//                         ]),
//                         'list'
//                     )
//                 )

//             if (error) {
//                 logOffersStall('list', gymId, error.message, 'Reload the page and try again.')
//                 return { offers: [], error: USER_MSG_LOAD_TIMEOUT }
//             }

//             const planMap = new Map<string, string[]>()
//             if (!planMapError && offerPlans) {
//                 for (const row of offerPlans) {
//                     const list = planMap.get(row.offer_id) ?? []
//                     list.push(row.plan_id)
//                     planMap.set(row.offer_id, list)
//                 }
//             }

//             return {
//                 offers: (offers || []).map((offer) => ({
//                     ...offer,
//                     special_price: offer.special_price != null ? Number(offer.special_price) : null,
//                     plan_ids: planMap.get(offer.id) ?? [],
//                 })),
//                 error: null,
//             }
//         } catch (err) {
//             const timedOut = err instanceof OffersTimeoutError
//             logOffersStall('list', gymId, err, 'DB/connection stalled; user should reload this page and retry.')
//             return {
//                 offers: [],
//                 error: timedOut ? USER_MSG_LOAD_TIMEOUT : 'Unable to load offers right now. Please refresh the page.',
//                 timedOut,
//             }
//         }
//     }
// )

// export async function getOffers() {
//     const ctx = await requireGymContext()
//     if ('error' in ctx) return { success: false, data: [] as GymOffer[], error: ctx.error }

//     const { offers, error } = await fetchCachedOffersByGymId(ctx.supabase, ctx.gymId)
//     return error ? { success: false, data: [] as GymOffer[], error } : { success: true, data: offers, error: null }
// }

// export async function createOffer(formData: FormData) {
//     const ctx = await requireGymContext(true)
//     if ('error' in ctx) return { success: false, error: ctx.error }

//     const name = String(formData.get('name') || '').trim()
//     const rawPrice = String(formData.get('special_price') || '').trim()
//     const specialPrice = Number(rawPrice)
//     const planIds = Array.from(new Set(formData.getAll('plan_ids').map((v) => String(v).trim()).filter(Boolean)))

//     if (!name) return { success: false, error: 'Offer name is required' }
//     if (!rawPrice || !Number.isFinite(specialPrice) || specialPrice < 0) {
//         return { success: false, error: 'Special price is required and must be a valid amount' }
//     }
//     if (!planIds.length) return { success: false, error: 'Please select at least one applicable plan' }

//     let startsAt: string | null = null
//     let endsAt: string | null = null
//     try {
//         startsAt = normalizeDateToIso(formData.get('starts_at'))
//         endsAt = normalizeDateToIso(formData.get('ends_at'))
//     } catch (err: unknown) {
//         return { success: false, error: err instanceof Error ? err.message : 'Invalid date format' }
//     }

//     if (startsAt && endsAt && new Date(endsAt) < new Date(startsAt)) {
//         return { success: false, error: 'End date cannot be earlier than start date' }
//     }

//     const inserted = await runOfferOperation<{ id: string }>(
//         'create.insert',
//         ctx.gymId,
//         () =>
//             ctx.supabase
//                 .from('offers')
//                 .insert({
//                     gym_id: ctx.gymId,
//                     name,
//                     description: null,
//                     special_price: specialPrice,
//                     is_active: true,
//                     starts_at: startsAt,
//                     ends_at: endsAt,
//                 })
//                 .select('id')
//                 .single(),
//         'Retry creating the offer once.',
//         'Failed to create offer. Please reload the page and try again.'
//     )

//     if (!inserted.ok || !inserted.data) {
//         return { success: false, error: inserted.ok ? USER_MSG_ACTION_TIMEOUT : inserted.error }
//     }

//     const mapped = await runOfferOperation(
//         'create.mapPlans',
//         ctx.gymId,
//         () =>
//             ctx.supabase
//                 .from('offer_plans')
//                 .insert(planIds.map((plan_id) => ({ gym_id: ctx.gymId, offer_id: inserted.data!.id, plan_id }))),
//         'Check if the offer appeared; reload and retry linking plans.',
//         'Offer could not be linked to plans due to a delay. Please reload and try again.'
//     )

//     if (!mapped.ok) {
//         await ctx.supabase.from('offers').delete().eq('id', inserted.data.id).eq('gym_id', ctx.gymId)
//         return { success: false, error: mapped.error }
//     }

//     revalidateOfferViews()
//     return { success: true }
// }

// export async function toggleOfferStatus(offerId: string, currentStatus: boolean) {
//     const ctx = await requireGymContext(true)
//     if ('error' in ctx) return { success: false, error: ctx.error }

//     const cleanId = String(offerId || '').trim()
//     if (!cleanId) return { success: false, error: 'Invalid offer ID' }

//     const res = await runOfferOperation(
//         'toggle',
//         ctx.gymId,
//         () =>
//             ctx.supabase
//                 .from('offers')
//                 .update({ is_active: !currentStatus, updated_at: `${getIstTodayIso()}T00:00:00.000Z` })
//                 .eq('id', cleanId)
//                 .eq('gym_id', ctx.gymId),
//         'Reload the page to verify current offer status.',
//         'Could not update offer status. Please reload and try again.'
//     )

//     if (!res.ok) return { success: false, error: res.error }
//     revalidateOfferViews()
//     return { success: true }
// }

// export async function deleteOffer(offerId: string) {
//     const ctx = await requireGymContext(true)
//     if ('error' in ctx) return { success: false, error: ctx.error }

//     const cleanId = String(offerId || '').trim()
//     if (!cleanId) return { success: false, error: 'Invalid offer ID' }

//     const res = await runOfferOperation(
//         'delete',
//         ctx.gymId,
//         () => ctx.supabase.from('offers').delete().eq('id', cleanId).eq('gym_id', ctx.gymId),
//         'Reload the page to check if the offer still exists.',
//         'Could not delete offer. Please reload and try again.'
//     )

//     if (!res.ok) return { success: false, error: res.error }
//     revalidateOfferViews()
//     return { success: true }
// }

'use server'

import { cache } from 'react'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getAuthGymContext } from '@/lib/supabase/auth-context'
import { getIstTodayIso, parseDDMMYYYYToIso } from '@/lib/dates'
import { measureAsync } from '@/lib/performance'

export type GymOffer = {
    id: string
    gym_id: string
    name: string
    description: string | null
    special_price: number | null
    is_active: boolean
    starts_at: string | null
    ends_at: string | null
    created_at: string
    plan_ids?: string[]
}

const OFFERS_QUERY_TIMEOUT_MS = 5000
const USER_MSG_LOAD_TIMEOUT =
    'Offers could not be loaded right now due to a temporary connection delay. Please reload this page to try again.'
const USER_MSG_ACTION_TIMEOUT =
    'Saving took longer than expected due to a connection delay. Please wait a moment and reload/check the list before retrying.'

class OffersTimeoutError extends Error {
    constructor(label: string, timeoutMs: number) {
        super(`[offers:${label}] Timed out after ${timeoutMs}ms`)
        this.name = 'OffersTimeoutError'
    }
}

async function withTimeout<T>(promise: PromiseLike<T>, label: string): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new OffersTimeoutError(label, OFFERS_QUERY_TIMEOUT_MS)), OFFERS_QUERY_TIMEOUT_MS)
    })
    return await Promise.race([Promise.resolve(promise), timeoutPromise]).finally(() => {
        if (timer) clearTimeout(timer)
    })
}

function logOffersStall(stage: string, gymId: string, err: unknown, userAction: string) {
    const isTimeout = err instanceof OffersTimeoutError
    const detail = err instanceof Error ? err.message : String(err)
    const message = `[offers-stall] stage=${stage} gymId=${gymId} timeout=${isTimeout} reason="${detail}" | user_guidance="${userAction}"`

    if (stage === 'list' && isTimeout) {
        console.warn(message)
        return
    }

    console.error(message)
}

async function runOfferOperation<T>(
    stage: string,
    gymId: string,
    fn: () => PromiseLike<{ data?: T | null; error: { message?: string } | null }>,
    guidance: string,
    fallbackError: string
): Promise<{ ok: true; data: T | null | undefined } | { ok: false; error: string; timedOut: boolean }> {
    try {
        const res = await withTimeout(fn(), stage)
        if (res.error) {
            logOffersStall(stage, gymId, res.error.message || 'db error', guidance)
            return { ok: false, error: USER_MSG_ACTION_TIMEOUT, timedOut: false }
        }
        return { ok: true, data: res.data }
    } catch (err) {
        const timedOut = err instanceof OffersTimeoutError
        logOffersStall(stage, gymId, err, guidance)
        return { ok: false, error: timedOut ? USER_MSG_ACTION_TIMEOUT : fallbackError, timedOut }
    }
}

async function requireGymContext(requireOwner = false) {
    const auth = await getAuthGymContext()
    if (auth.authStatus === 'auth_timeout' || auth.authStatus === 'context_timeout') {
        return { error: 'Connection delayed while verifying your session. Please retry.' as const }
    }
    const { supabase, user, gym, role } = auth
    if (!user) return { error: 'Unauthorized access' as const }
    if (!gym) return { error: 'Gym not found' as const }
    if (requireOwner && role !== 'owner') {
        return { error: 'Unauthorized: Only gym owners can manage offers' as const }
    }
    return { supabase, gymId: gym.id }
}

function revalidateOfferViews() {
    revalidatePath('/dashboard')
    revalidatePath('/dashboard/plans')
    revalidatePath('/dashboard/members')
}

function normalizeDateToIso(raw: FormDataEntryValue | null): string | null {
    if (typeof raw !== 'string') return null
    const val = raw.trim()
    if (!val) return null
    if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return `${val}T00:00:00.000Z`
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(val)) return `${parseDDMMYYYYToIso(val)}T00:00:00.000Z`
    const parsed = new Date(val)
    if (Number.isNaN(parsed.getTime())) throw new Error('Invalid offer date')
    return parsed.toISOString()
}

const fetchCachedOffersByGymId = cache(
    async (
        gymId: string
    ): Promise<{ offers: GymOffer[]; error: string | null; timedOut?: boolean }> => {
        const supabase = await createClient()
        try {
            const [{ data: offers, error }, { data: offerPlans, error: planMapError }] =
                await measureAsync('offers.list', () =>
                    withTimeout(
                        Promise.all([
                            supabase
                                .from('offers')
                                .select('id, gym_id, name, description, special_price, is_active, starts_at, ends_at, created_at')
                                .eq('gym_id', gymId)
                                .order('created_at', { ascending: false }),
                            supabase
                                .from('offer_plans')
                                .select('offer_id, plan_id')
                                .eq('gym_id', gymId),
                        ]),
                        'list'
                    )
                )

            if (error) {
                logOffersStall('list', gymId, error.message, 'Reload the page and try again.')
                return { offers: [], error: USER_MSG_LOAD_TIMEOUT }
            }

            const planMap = new Map<string, string[]>()
            if (!planMapError && offerPlans) {
                for (const row of offerPlans) {
                    const list = planMap.get(row.offer_id) ?? []
                    list.push(row.plan_id)
                    planMap.set(row.offer_id, list)
                }
            }

            return {
                offers: (offers || []).map((offer) => ({
                    ...offer,
                    special_price: offer.special_price != null ? Number(offer.special_price) : null,
                    plan_ids: planMap.get(offer.id) ?? [],
                })),
                error: null,
            }
        } catch (err) {
            const timedOut = err instanceof OffersTimeoutError
            logOffersStall('list', gymId, err, 'DB/connection stalled; user should reload this page and retry.')
            return {
                offers: [],
                error: timedOut ? USER_MSG_LOAD_TIMEOUT : 'Unable to load offers right now. Please refresh the page.',
                timedOut,
            }
        }
    }
)

export async function getOffers() {
    const ctx = await requireGymContext()
    if ('error' in ctx) return { success: false, data: [] as GymOffer[], error: ctx.error }

    const { offers, error } = await fetchCachedOffersByGymId(ctx.gymId)
    return error ? { success: false, data: [] as GymOffer[], error } : { success: true, data: offers, error: null }
}

export async function createOffer(formData: FormData) {
    const ctx = await requireGymContext(true)
    if ('error' in ctx) return { success: false, error: ctx.error }

    const name = String(formData.get('name') || '').trim()
    const rawPrice = String(formData.get('special_price') || '').trim()
    const specialPrice = Number(rawPrice)
    const planIds = Array.from(new Set(formData.getAll('plan_ids').map((v) => String(v).trim()).filter(Boolean)))

    if (!name) return { success: false, error: 'Offer name is required' }
    if (!rawPrice || !Number.isFinite(specialPrice) || specialPrice < 0) {
        return { success: false, error: 'Special price is required and must be a valid amount' }
    }
    if (!planIds.length) return { success: false, error: 'Please select at least one applicable plan' }

    let startsAt: string | null = null
    let endsAt: string | null = null
    try {
        startsAt = normalizeDateToIso(formData.get('starts_at'))
        endsAt = normalizeDateToIso(formData.get('ends_at'))
    } catch (err: unknown) {
        return { success: false, error: err instanceof Error ? err.message : 'Invalid date format' }
    }

    if (startsAt && endsAt && new Date(endsAt) < new Date(startsAt)) {
        return { success: false, error: 'End date cannot be earlier than start date' }
    }

    const inserted = await runOfferOperation<{ id: string }>(
        'create.insert',
        ctx.gymId,
        () =>
            ctx.supabase
                .from('offers')
                .insert({
                    gym_id: ctx.gymId,
                    name,
                    description: null,
                    special_price: specialPrice,
                    is_active: true,
                    starts_at: startsAt,
                    ends_at: endsAt,
                })
                .select('id')
                .single(),
        'Retry creating the offer once.',
        'Failed to create offer. Please reload the page and try again.'
    )

    if (!inserted.ok || !inserted.data) {
        return { success: false, error: inserted.ok ? USER_MSG_ACTION_TIMEOUT : inserted.error }
    }

    const mapped = await runOfferOperation(
        'create.mapPlans',
        ctx.gymId,
        () =>
            ctx.supabase
                .from('offer_plans')
                .insert(planIds.map((plan_id) => ({ gym_id: ctx.gymId, offer_id: inserted.data!.id, plan_id }))),
        'Check if the offer appeared; reload and retry linking plans.',
        'Offer could not be linked to plans due to a delay. Please reload and try again.'
    )

    if (!mapped.ok) {
        await ctx.supabase.from('offers').delete().eq('id', inserted.data.id).eq('gym_id', ctx.gymId)
        return { success: false, error: mapped.error }
    }

    revalidateOfferViews()
    return { success: true }
}

export async function toggleOfferStatus(offerId: string, currentStatus: boolean) {
    const ctx = await requireGymContext(true)
    if ('error' in ctx) return { success: false, error: ctx.error }

    const cleanId = String(offerId || '').trim()
    if (!cleanId) return { success: false, error: 'Invalid offer ID' }

    const res = await runOfferOperation(
        'toggle',
        ctx.gymId,
        () =>
            ctx.supabase
                .from('offers')
                .update({ is_active: !currentStatus, updated_at: `${getIstTodayIso()}T00:00:00.000Z` })
                .eq('id', cleanId)
                .eq('gym_id', ctx.gymId),
        'Reload the page to verify current offer status.',
        'Could not update offer status. Please reload and try again.'
    )

    if (!res.ok) return { success: false, error: res.error }
    revalidateOfferViews()
    return { success: true }
}

export async function deleteOffer(offerId: string) {
    const ctx = await requireGymContext(true)
    if ('error' in ctx) return { success: false, error: ctx.error }

    const cleanId = String(offerId || '').trim()
    if (!cleanId) return { success: false, error: 'Invalid offer ID' }

    const res = await runOfferOperation(
        'delete',
        ctx.gymId,
        () => ctx.supabase.from('offers').delete().eq('id', cleanId).eq('gym_id', ctx.gymId),
        'Reload the page to check if the offer still exists.',
        'Could not delete offer. Please reload and try again.'
    )

    if (!res.ok) return { success: false, error: res.error }
    revalidateOfferViews()
    return { success: true }
}