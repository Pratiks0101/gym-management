'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'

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

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const DEFAULT_FOOTER_NOTE = "Thank you for training with us!"

function normalizePrefix(rawPrefix: string): string {
    const cleaned = rawPrefix
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9-]/g, '')
        .replace(/^-+|-+$/g, '')
        .slice(0, 15)

        if(!cleaned) return "RCP-"
        return `${cleaned}-`
}

function normalizeGst(rawGst?: string | null): string | null {
    if (!rawGst) return null
    const cleaned = rawGst
        .trim()
        .toUpperCase()
        .replace(/\s+/g, '')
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

export async function getReceiptSettings(): Promise<{
    data: ReceiptSettingsData | null
    error?: string
}> {
    const supabase = await createClient()
    const { 
        data: { user },
    } = await supabase.auth.getUser()
    
    if (!user) {
        return { data: null, error: 'User not authenticated' }
    }

    const { data: gym, error: gymError } = await supabase
        .from('gyms')
        .select('id, name, logo_url, is_onboarded')
        .eq('owner_id', user.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
        
    if (gymError) {
        console.error("getReceiptSettings gymError:", gymError)
        return { data: null, error: 'Failed to fetch gym data' }
    }

    if (!gym) {
        return { data: null, error: 'Gym not found' }
    }

    const { data: existing, error: settingsError } = await supabase
        .from('receipt_settings')
        .select('gym_id, gym_name, logo_url, show_logo, address, phone, gst_number, receipt_prefix, footer_note')
        .eq('gym_id', gym.id)
        .maybeSingle()

    if (settingsError) {
        console.error("getReceiptSettings settingsError:", settingsError)
        return { data: null, error: 'Failed to fetch receipt settings' }
    }

    const isOnboarded = Boolean(gym.is_onboarded)

    if (existing) {
        return {
            data: {
                gym_id: existing.gym_id,
                is_onboarded: isOnboarded,
                gym_name: existing.gym_name,
                logo_url: sanitizeLogoUrl(existing.logo_url, gym.logo_url ?? null),
                show_logo: existing.show_logo,
                address: existing.address ?? "",
                phone: existing.phone ?? "",
                gst_number: (normalizeGst(existing.gst_number) ?? null),
                receipt_prefix: normalizePrefix(existing.receipt_prefix || "RCP-"),
                footer_note: existing.footer_note ?? DEFAULT_FOOTER_NOTE,
            },
        }
    }

    const defaultLogo = sanitizeLogoUrl(gym.logo_url ?? null, null)

    return {
        data: {
            gym_id: gym.id,
            is_onboarded: isOnboarded,
            gym_name: gym.name || "",
            logo_url: defaultLogo,
            show_logo: Boolean(defaultLogo),
            address: "",
            phone: "",
            gst_number: null,
            receipt_prefix: "RCP-",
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
        return { success: false, error: 'Gym name cannot be empty'}
    }

    if (trimmedName.length > 120) {
        return { success: false, error: 'Gym name cannot exceed 120 characters' }
    }

    const normalizedGst = normalizeGst(input.gst_number)
    if (normalizedGst && !GSTIN_REGEX.test(normalizedGst)) {
        return { success: false, error: 'Please enter a valid 15 character GST number or leave it empty' }
    }

    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
        return { success: false, error: 'User not authenticated' }
    }

    const { data: gym, error: gymError } = await supabase
        .from('gyms')
        .select('id, logo_url, is_onboarded')
        .eq('id', input.gym_id)
        .eq('owner_id', user.id)
        .maybeSingle()

    if (gymError) {
        console.error("saveReceiptSettings gymError:", gymError)
        return { success: false, error: 'Unable to verify gym ownership' }
}

    if (!gym) {
        return { success: false, error: 'Gym not found or you do not have permission to access it' }
    }

    const normalizedPrefix = normalizePrefix(input.receipt_prefix)
    const resolvedLogoUrl = sanitizeLogoUrl(input.logo_url, gym.logo_url ?? null)
    const trimmedAddress = input.address.trim().slice(0, 300)
    const trimmedPhone = input.phone.trim().slice(0, 30)
    const trimmedFooter = input.footer_note.trim().slice(0, 200) || DEFAULT_FOOTER_NOTE

    const payload = {
        gym_id: gym.id,
        gym_name: trimmedName,
        logo_url: resolvedLogoUrl,
        show_logo: Boolean(input.show_logo && resolvedLogoUrl),
        address: trimmedAddress,
        phone: trimmedPhone,
        gst_number: normalizeGst(input.gst_number),
        receipt_prefix: normalizedPrefix,
        footer_note: trimmedFooter,
        updated_at: new Date().toISOString()
    }

    const { data: saved, error: saveError } = await supabase
        .from('receipt_settings')
        .upsert(payload, { onConflict: 'gym_id' })
        .select('gym_id, gym_name, logo_url, show_logo, address, phone, gst_number, receipt_prefix, footer_note')
        .single()

    if (saveError) {
        console.error("saveReceiptSettings saveError:", saveError)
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
            address: saved.address ?? "",
            phone: saved.phone ?? "",
            gst_number: saved.gst_number ?? null,
            receipt_prefix: saved.receipt_prefix,
            footer_note: saved.footer_note,
        }
    }
}

export async function activateGymOnboarding(gymId: string): Promise<{
    success: boolean
    error?: string
}> {
    if (!gymId) {
        return { success: false, error: 'Invalid Gym ID' }
    }

    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
        return { success: false, error: 'Unauthorized' }
    }

    const { data: gym, error: gymError } = await supabase
        .from('gyms')
        .select('id, is_onboarded')
        .eq('id', gymId)
        .eq('owner_id', user.id)
        .maybeSingle()

    if (gymError) {
        console.error("activateGymOnboarding gymError:", gymError)
        return { success: false, error: 'Failed to fetch gym details' }
    }

    if (!gym) {
        return { success: false, error: 'Gym not found' }
    }

    if ( !gym.is_onboarded) {
        const { error: updateError } = await supabase
            .from('gyms')
            .update({ is_onboarded: true })
            .eq('id', gymId)
            .eq('owner_id', user.id)

        if (updateError) {
            console.error("activateGymOnboarding updateError:", updateError)
            return { success: false, error: 'Failed to activate gym onboarding' }
        }
    }

    revalidatePath('/dashboard')
    revalidatePath('/dashboard/members')
    revalidatePath('/dashboard/payments')
    revalidatePath('/dashboard/receipt-settings')

    return { success: true }
}