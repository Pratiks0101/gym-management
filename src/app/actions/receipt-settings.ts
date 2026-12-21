'use server'

import { revalidatePath } from 'next/cache'
import { getAuthGymContext } from '@/lib/supabase/auth-context'
import { getIstTodayIso } from '@/lib/dates'

export type ReceiptSettingsData = {
    gym_id: string
    is_onboarded: boolean
    gym_name: string
    logo_url: string | null
    show_logo: boolean
    address: string
    phone: string
    gst_number: string | null
    receipt_prefix: string
    footer_note: string
}

export type SaveReceiptSettingsInput = {
    gym_id: string
    gym_name: string
    logo_url?: string | null
    show_logo: boolean
    address: string
    phone: string
    gst_number?: string | null
    receipt_prefix: string
    footer_note: string
}

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/
const DEFAULT_FOOTER_NOTE = 'Thank you for training with us!'

function normalizePrefix(rawPrefix: string): string {
    const cleaned = rawPrefix
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9-]/g, '')
        .replace(/^-+|-+$/g, '')
        .slice(0, 15)

    if (!cleaned) return 'RCP-'
    return `${cleaned}-`
}

function normalizeGst(rawGst?: string | null): string | null {
    if (!rawGst) return null
    const cleaned = rawGst.trim().toUpperCase().replace(/\s+/g, '')
    return cleaned.length > 0 ? cleaned : null
}

function sanitizeLogoUrl(rawUrl?: string | null, fallbackUrl?: string | null): string | null {
    const candidate = rawUrl === undefined ? fallbackUrl : rawUrl
    if (!candidate) return null

    const trimmed = candidate.trim()
    if (!trimmed) return null

    try {
        const parsed = new URL(trimmed)
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            return parsed.toString()
        }
        return fallbackUrl ?? null
    } catch {
        return fallbackUrl ?? null
    }
}

async function requireOwnerReceiptContext(requestedGymId?: string) {
    const auth = await getAuthGymContext()
    if (auth.authStatus === 'auth_timeout' || auth.authStatus === 'context_timeout') {
        return { error: 'Connection delayed while verifying your session. Please retry.' as const }
    }
    const { supabase, user, gym, role } = auth
    if (!user) {
        return { error: 'User not authenticated' as const }
    }
    if (!gym) {
        return { error: 'Gym not found' as const }
    }
    if (role !== 'owner') {
        return { error: 'Unauthorized: Only gym owners can manage receipt settings' as const }
    }
    if (requestedGymId && requestedGymId !== gym.id) {
        return { error: 'Gym not found or you do not have permission to access it' as const }
    }
    return {
        supabase,
        gym,
        isOwner: true as const,
    }
}

export async function getReceiptSettings(): Promise<{
    data: ReceiptSettingsData | null
    error?: string
}> {
    const ctx = await requireOwnerReceiptContext()
    if ('error' in ctx) {
        return { data: null, error: ctx.error }
    }

    const { supabase, gym } = ctx

    const { data: existing, error: settingsError } = await supabase
        .from('receipt_settings')
        .select('gym_id, gym_name, logo_url, show_logo, address, phone, gst_number, receipt_prefix, footer_note')
        .eq('gym_id', gym.id)
        .maybeSingle()

    if (settingsError) {
        console.error('getReceiptSettings settingsError:', settingsError)
        return { data: null, error: 'Failed to fetch receipt settings' }
    }

    const isOnboarded = Boolean(gym.is_onboarded)
    const gymLogoUrl = sanitizeLogoUrl(gym.logo_url ?? null, null)

    if (existing) {
        const syncedLogoUrl = gymLogoUrl ?? sanitizeLogoUrl(existing.logo_url, null)
        return {
            data: {
                gym_id: existing.gym_id,
                is_onboarded: isOnboarded,
                gym_name: existing.gym_name,
                logo_url: syncedLogoUrl,
                show_logo: Boolean(existing.show_logo && syncedLogoUrl),
                address: existing.address ?? '',
                phone: existing.phone ?? '',
                gst_number: normalizeGst(existing.gst_number) ?? null,
                receipt_prefix: normalizePrefix(existing.receipt_prefix || 'RCP-'),
                footer_note: existing.footer_note ?? DEFAULT_FOOTER_NOTE,
            },
        }
    }

    return {
        data: {
            gym_id: gym.id,
            is_onboarded: isOnboarded,
            gym_name: gym.name || '',
            logo_url: gymLogoUrl,
            show_logo: Boolean(gymLogoUrl),
            address: '',
            phone: '',
            gst_number: null,
            receipt_prefix: 'RCP-',
            footer_note: DEFAULT_FOOTER_NOTE,
        },
    }
}

export async function saveReceiptSettings(input: SaveReceiptSettingsInput): Promise<{
    success: boolean
    data?: ReceiptSettingsData
    error?: string
}> {
    const trimmedName = input.gym_name.trim()
    if (!trimmedName) {
        return { success: false, error: 'Gym name cannot be empty' }
    }

    if (trimmedName.length > 120) {
        return { success: false, error: 'Gym name cannot exceed 120 characters' }
    }

    const normalizedGst = normalizeGst(input.gst_number)
    if (normalizedGst && !GSTIN_REGEX.test(normalizedGst)) {
        return { success: false, error: 'Please enter a valid 15 character GST number or leave it empty' }
    }

    const ctx = await requireOwnerReceiptContext(input.gym_id)
    if ('error' in ctx) {
        return { success: false, error: ctx.error }
    }

    const { supabase, gym } = ctx

    const normalizedPrefix = normalizePrefix(input.receipt_prefix)
    const resolvedLogoUrl = sanitizeLogoUrl(gym.logo_url ?? null, input.logo_url ?? null)
    const trimmedAddress = input.address.trim().slice(0, 300)
    const trimmedPhone = input.phone.trim().slice(0, 30)
    const trimmedFooter = input.footer_note.trim().slice(0, 200) || DEFAULT_FOOTER_NOTE
    const todayIso = getIstTodayIso()

    const payload = {
        gym_id: gym.id,
        gym_name: trimmedName,
        logo_url: resolvedLogoUrl,
        show_logo: Boolean(input.show_logo && resolvedLogoUrl),
        address: trimmedAddress,
        phone: trimmedPhone,
        gst_number: normalizedGst,
        receipt_prefix: normalizedPrefix,
        footer_note: trimmedFooter,
        updated_at: `${todayIso}T00:00:00.000Z`,
    }

    const { data: saved, error: saveError } = await supabase
        .from('receipt_settings')
        .upsert(payload, { onConflict: 'gym_id' })
        .select('gym_id, gym_name, logo_url, show_logo, address, phone, gst_number, receipt_prefix, footer_note')
        .single()

    if (saveError) {
        console.error('saveReceiptSettings saveError:', saveError)
        return { success: false, error: 'Failed to save receipt settings' }
    }

    revalidatePath('/dashboard/receipt-settings')
    revalidatePath('/dashboard/payments')
    return {
        success: true,
        data: {
            gym_id: saved.gym_id,
            is_onboarded: Boolean(gym.is_onboarded),
            gym_name: saved.gym_name,
            logo_url: saved.logo_url,
            show_logo: saved.show_logo,
            address: saved.address ?? '',
            phone: saved.phone ?? '',
            gst_number: saved.gst_number ?? null,
            receipt_prefix: saved.receipt_prefix,
            footer_note: saved.footer_note,
        },
    }
}

export async function activateGymOnboarding(gymId: string): Promise<{
    success: boolean
    error?: string
}> {
    if (!gymId) {
        return { success: false, error: 'Invalid Gym ID' }
    }

    const ctx = await requireOwnerReceiptContext(gymId)
    if ('error' in ctx) {
        return { success: false, error: ctx.error }
    }

    const { supabase, gym } = ctx

    if (!gym.is_onboarded) {
        const { error: updateError } = await supabase
            .from('gyms')
            .update({ is_onboarded: true })
            .eq('id', gym.id)

        if (updateError) {
            console.error('activateGymOnboarding updateError:', updateError)
            return { success: false, error: 'Failed to activate gym onboarding' }
        }
    }

    revalidatePath('/dashboard')
    revalidatePath('/dashboard/members')
    revalidatePath('/dashboard/payments')
    revalidatePath('/dashboard/receipt-settings')

    return { success: true }
}