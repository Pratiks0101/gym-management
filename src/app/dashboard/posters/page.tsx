import { createClient } from '@/lib/supabase/server'
import { getAuthGymContext } from '@/lib/supabase/auth-context'
import { getOffers, type GymOffer } from '@/app/actions/offers'
import { PosterStudioClient, type ActiveOfferOption } from '@/components/posters/PosterStudioClient'
import { getIstTodayIso } from '@/lib/dates'

type GymRecord = {
    id?: string
    name?: string | null
    phone?: string | null
    logo_url?: string | null
    timings?: string | null
    opening_hours?: string | null
    instagram?: string | null
    instagram_handle?: string | null
}

type ReceiptSettingsRow = {
    gym_name?: string | null
    phone?: string | null
    logo_url?: string | null
    show_logo?: boolean | null
}

function toSafeHttpUrl(raw?: string | null): string | null {
    if (!raw) return null
    const trimmed = raw.trim()
    if (!trimmed) return null
    try {
        const parsed = new URL(trimmed)
        return parsed.protocol === 'http:' || parsed.protocol === 'https:'
            ? parsed.toString()
            : null
    } catch {
        return null
    }
}

function toIstDate(raw: string | null): string | null {
    const trimmed = raw?.trim()
    if (!trimmed) return null
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed

    const parsed = new Date(trimmed)
    return Number.isNaN(parsed.getTime()) ? null : getIstTodayIso(parsed)
}

function getActiveOffers(offers: GymOffer[]): ActiveOfferOption[] {
    const todayIso = getIstTodayIso()
    return offers
        .filter((offer) => {
            if (!offer.is_active) return false
            const startDate = toIstDate(offer.starts_at)
            const endDate = toIstDate(offer.ends_at)
            if (startDate !== null && startDate > todayIso) return false
            if (endDate !== null && endDate < todayIso) return false
            return true
        })
        .map((offer) => ({
            id: offer.id,
            label:
                offer.special_price != null
                    ? `${offer.name} • ₹${offer.special_price}`
                    : offer.name,
            hasPrice: offer.special_price != null,
        }))
}

function applyGymMetadata(
    gym: GymRecord,
    current: { gymName: string; phone: string; timings: string; instagram: string; logoUrl: string | null }
) {
    return {
        gymName: gym.name || current.gymName,
        phone: gym.phone || current.phone,
        timings: gym.timings || gym.opening_hours || current.timings,
        instagram: gym.instagram || gym.instagram_handle || current.instagram,
        logoUrl: toSafeHttpUrl(gym.logo_url) ?? current.logoUrl,
    }
}

export default async function PostersPage() {
    let meta = {
        gymName: 'GymChakra Fitness',
        phone: '',
        timings: 'Morning 6 AM - 11 AM | Evening 4 PM - 10 PM',
        instagram: '',
        logoUrl: null as string | null,
    }

    const auth = await getAuthGymContext()
    const isAuthStalled = auth.authStatus === 'auth_timeout' || auth.authStatus === 'context_timeout'

    let gymId: string | null = auth.gym?.id ?? null
    let queryClient = auth.supabase

    if (auth.gym) {
        meta = applyGymMetadata(auth.gym as GymRecord, meta)
    } else if (!isAuthStalled && auth.user) {
        const supabase = await createClient()
        queryClient = supabase

        const { data: profile } = await supabase
            .from('profiles')
            .select('gym_id')
            .eq('id', auth.user.id)
            .maybeSingle()

        if (profile?.gym_id) {
            gymId = profile.gym_id
            const { data: gym } = await supabase
                .from('gyms')
                .select('id, name, phone, logo_url, timings, opening_hours, instagram, instagram_handle')
                .eq('id', profile.gym_id)
                .maybeSingle<GymRecord>()

            if (gym) {
                meta = applyGymMetadata(gym, meta)
            }
        }
    }

    const [receiptRes, offersRes] = await Promise.all([
        gymId
            ? queryClient
                  .from('receipt_settings')
                  .select('gym_name, phone, logo_url, show_logo')
                  .eq('gym_id', gymId)
                  .maybeSingle<ReceiptSettingsRow>()
            : Promise.resolve({ data: null as ReceiptSettingsRow | null }),
        getOffers(),
    ])

    const receipt = receiptRes?.data ?? null
    if (receipt) {
        if (receipt.gym_name) meta.gymName = receipt.gym_name
        if (receipt.phone) meta.phone = receipt.phone
        const receiptLogo = toSafeHttpUrl(receipt.logo_url)
        if (receipt.show_logo !== false && receiptLogo) {
            meta.logoUrl = meta.logoUrl ?? receiptLogo
        }
    }

    const activeOffers = offersRes.success ? getActiveOffers(offersRes.data) : []

    const activeOfferLine = activeOffers[0]?.label ?? ''
    const activeOfferBadge = activeOffers.some((o) => o.hasPrice)
        ? 'SPECIAL OFFER'
        : activeOffers.length > 0
            ? 'LIMITED OFFER'
            : ''

    const studioKey = `${meta.gymName}|${meta.phone}|${meta.timings}|${meta.instagram}|${meta.logoUrl ?? ''}|${activeOffers.map((o) => o.id).join(',')}`

    return (
        <div className="space-y-6 p-6">
            <div>
                <h1 className="text-2xl font-bold">Festival &amp; Status Posters</h1>
                <p className="text-sm text-muted-foreground">
                    Generate WhatsApp Status and Instagram Story posters with your gym branding.
                </p>
            </div>
            <PosterStudioClient
                key={studioKey}
                defaults={{
                    gymName: meta.gymName,
                    phone: meta.phone,
                    timings: meta.timings,
                    instagram: meta.instagram,
                    logoUrl: meta.logoUrl,
                    activeOfferLine,
                    activeOfferBadge,
                    activeOffers,
                }}
            />
        </div>
    )
}