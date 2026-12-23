import { createClient } from '@/lib/supabase/server'
import { getAuthGymContext } from '@/lib/supabase/auth-context'
import { getOffers, type GymOffer } from '@/app/actions/offers'
import { PosterStudioClient, type ActiveOfferOption } from '@/components/posters/PosterStudioClient'

type GymRecord = {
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

function parseOfferBoundary(raw: string | null, isEnd: boolean): number | null {
    if (!raw) return null
    const trimmed = raw.trim()
    if (!trimmed) return null

    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
        const suffix = isEnd ? 'T23:59:59.999+05:30' : 'T00:00:00.000+05:30'
        const ts = new Date(`${trimmed}${suffix}`).getTime()
        return Number.isNaN(ts) ? null : ts
    }

    const ts = new Date(trimmed).getTime()
    return Number.isNaN(ts) ? null : ts
}

function getActiveOffers(offers: GymOffer[]): ActiveOfferOption[] {
    const now = Date.now()
    return offers
        .filter((offer) => {
            if (!offer.is_active) return false
            const startsAt = parseOfferBoundary(offer.starts_at, false)
            const endsAt = parseOfferBoundary(offer.ends_at, true)
            if (startsAt !== null && startsAt > now) return false
            if (endsAt !== null && endsAt < now) return false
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

export default async function PostersPage() {
    let gymName = 'GymChakra Fitness'
    let phone = ''
    let timings = 'Morning 6 AM - 11 AM | Evening 4 PM - 10 PM'
    let instagram = ''
    let logoUrl: string | null = null

    const auth = await getAuthGymContext()

    if (auth.gym) {
        const gym = auth.gym as GymRecord
        if (gym.name) gymName = gym.name
        if (gym.phone) phone = gym.phone
        if (gym.timings || gym.opening_hours) {
            timings = gym.timings || gym.opening_hours || timings
        }
        if (gym.instagram || gym.instagram_handle) {
            instagram = gym.instagram || gym.instagram_handle || ''
        }
        logoUrl = toSafeHttpUrl(gym.logo_url)

        const { data: receipt } = await auth.supabase
            .from('receipt_settings')
            .select('gym_name, phone, logo_url, show_logo')
            .eq('gym_id', auth.gym.id)
            .maybeSingle<ReceiptSettingsRow>()

        if (receipt) {
            if (receipt.gym_name) gymName = receipt.gym_name
            if (receipt.phone) phone = receipt.phone
            const receiptLogo = toSafeHttpUrl(receipt.logo_url)
            if (receipt.show_logo !== false && receiptLogo) {
                logoUrl = logoUrl ?? receiptLogo
            }
        }
    } else {
        const supabase = await createClient()
        const {
            data: { user },
        } = await supabase.auth.getUser()

        if (user) {
            const { data: profile } = await supabase
                .from('profiles')
                .select('gym_id')
                .eq('id', user.id)
                .maybeSingle()

            if (profile?.gym_id) {
                const { data: gym } = await supabase
                    .from('gyms')
                    .select('*')
                    .eq('id', profile.gym_id)
                    .maybeSingle<GymRecord>()

                if (gym?.name) gymName = gym.name
                if (gym?.phone) phone = gym.phone
                if (gym?.timings || gym?.opening_hours) {
                    timings = gym.timings || gym.opening_hours || timings
                }
                if (gym?.instagram || gym?.instagram_handle) {
                    instagram = gym.instagram || gym.instagram_handle || ''
                }
                logoUrl = toSafeHttpUrl(gym?.logo_url)

                const { data: receipt } = await supabase
                    .from('receipt_settings')
                    .select('gym_name, phone, logo_url, show_logo')
                    .eq('gym_id', profile.gym_id)
                    .maybeSingle<ReceiptSettingsRow>()

                if (receipt) {
                    if (receipt.gym_name) gymName = receipt.gym_name
                    if (receipt.phone) phone = receipt.phone
                    const receiptLogo = toSafeHttpUrl(receipt.logo_url)
                    if (receipt.show_logo !== false && receiptLogo) {
                        logoUrl = logoUrl ?? receiptLogo
                    }
                }
            }
        }
    }

    const offersRes = await getOffers()
    const activeOffers = offersRes.success ? getActiveOffers(offersRes.data) : []

    const activeOfferLine = activeOffers[0]?.label ?? ''
    const activeOfferBadge = activeOffers.some((o) => o.hasPrice)
        ? 'SPECIAL OFFER'
        : activeOffers.length > 0
          ? 'LIMITED OFFER'
          : ''

    const studioKey = `${gymName}|${phone}|${timings}|${instagram}|${logoUrl ?? ''}|${activeOffers.map((o) => o.id).join(',')}`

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
                    gymName,
                    phone,
                    timings,
                    instagram,
                    logoUrl,
                    activeOfferLine,
                    activeOfferBadge,
                    activeOffers,
                }}
            />
        </div>
    )
}