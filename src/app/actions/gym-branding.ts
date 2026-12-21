'use server'

import { getAuthGymContext } from '@/lib/supabase/auth-context'
import { revalidatePath } from 'next/cache'

const BUCKET_NAME = 'member-photos'
const MAX_SIZE_BYTES = 2 * 1024 * 1024 // 2MB

function extractStoragePathFromUrl(publicUrl: string | null) {
    if (!publicUrl) return null
    const marker = `/${BUCKET_NAME}/`
    const index = publicUrl.indexOf(marker)
    if (index === -1) return null
    return publicUrl.substring(index + marker.length)
}

async function requireOwnerGymContext() {
    const auth = await getAuthGymContext()
    if (auth.authStatus === 'auth_timeout' || auth.authStatus === 'context_timeout') {
        throw new Error('Session verification delayed due to a connection stall. Please retry.')
    }
    const { supabase, user, gym, role } = auth
    if (!user) {
        throw new Error('User not authenticated')
    }
    if (!gym) {
        throw new Error('Gym profile not found for the logged-in user')
    }
    if (role !== 'owner') {
        throw new Error('Unauthorized: Only gym owners can manage branding')
    }
    return { supabase, user, gym, isOwner: true }
}

export async function uploadGymBranding(formData: FormData) {
    try {
        const { supabase, gym } = await requireOwnerGymContext()

        const kind = formData.get('kind') as 'logo' | 'banner' | null
        const file = formData.get('file') as File | null

        if (!kind || (kind !== 'logo' && kind !== 'banner')) {
            return { error: 'Invalid branding type' }
        }
        if (!file || file.size === 0 || file.name === undefined) {
            return { error: 'Please select an image file to upload' }
        }
        if (!file.type.startsWith('image/')) {
            return { error: 'Only image files are allowed' }
        }
        if (file.size > MAX_SIZE_BYTES) {
            return { error: 'File size exceeds the maximum limit of 2MB' }
        }

        const { data: gymData, error: gymError } = await supabase
            .from('gyms')
            .select('id, name, logo_url, banner_url')
            .eq('id', gym.id)
            .single()

        if (gymError || !gymData) {
            return { error: 'Gym profile not found for the logged-in user' }
        }

        const fileExtension = file.name.split('.').pop()?.toLowerCase() || 'png'
        const filePath = `${gymData.id}/branding/${kind}-${Date.now()}.${fileExtension}`

        const arrayBuffer = await file.arrayBuffer()
        const buffer = Buffer.from(arrayBuffer)

        const { data: uploadData, error: uploadError } = await supabase.storage
            .from(BUCKET_NAME)
            .upload(filePath, buffer, {
                contentType: file.type || 'image/jpeg',
                cacheControl: '3600',
                upsert: false,
            })

        if (uploadError || !uploadData) {
            console.error('[uploadGymBranding] upload failed:', {
                gymId: gymData.id,
                filePath,
                error: uploadError,
            })
            return { error: uploadError?.message || 'Failed to upload the image' }
        }

        const { data: publicUrlData } = supabase.storage
            .from(BUCKET_NAME)
            .getPublicUrl(uploadData.path)

        const columnName = kind === 'logo' ? 'logo_url' : 'banner_url'
        const oldUrl = kind === 'logo' ? gymData.logo_url : gymData.banner_url

        const { error: updateError } = await supabase
            .from('gyms')
            .update({ [columnName]: publicUrlData.publicUrl })
            .eq('id', gymData.id)

        if (updateError) {
            return { error: updateError.message }
        }

        const oldFilePath = extractStoragePathFromUrl(oldUrl)
        if (oldFilePath && oldFilePath !== uploadData.path) {
            await supabase.storage.from(BUCKET_NAME).remove([oldFilePath])
        }

        if (kind === 'logo') {
            const { error: receiptSyncError } = await supabase
                .from('receipt_settings')
                .upsert(
                    {
                        gym_id: gymData.id,
                        gym_name: gymData.name || gym.name || 'Gym',
                        logo_url: publicUrlData.publicUrl,
                        show_logo: true,
                    },
                    { onConflict: 'gym_id' }
                )

            if (receiptSyncError) {
                console.error('[uploadGymBranding] receipt_settings sync failed:', receiptSyncError)
            }
        }

        revalidatePath('/dashboard')
        revalidatePath('/dashboard/settings')
        revalidatePath('/dashboard/receipt-settings')
        return { publicUrl: publicUrlData.publicUrl, kind }
    } catch (err: unknown) {
        return { error: err instanceof Error ? err.message : 'Failed to upload branding' }
    }
}

export async function deleteGymBranding(formData: FormData) {
    try {
        const { supabase, gym } = await requireOwnerGymContext()

        const kind = formData.get('kind') as 'logo' | 'banner'
        if (kind !== 'logo' && kind !== 'banner') {
            return { error: 'Invalid branding type' }
        }

        const { data: gymData, error: gymError } = await supabase
            .from('gyms')
            .select('id, logo_url, banner_url')
            .eq('id', gym.id)
            .single()

        if (gymError || !gymData) {
            return { error: gymError?.message || 'Gym not found' }
        }

        const columnName = kind === 'logo' ? 'logo_url' : 'banner_url'
        const oldUrl = kind === 'logo' ? gymData.logo_url : gymData.banner_url
        const oldFilePath = extractStoragePathFromUrl(oldUrl)

        if (oldFilePath) {
            const { error: removeError } = await supabase.storage
                .from(BUCKET_NAME)
                .remove([oldFilePath])

            if (removeError) {
                return { error: removeError.message || 'Failed to delete image from storage' }
            }
        }

        const { error: updateError } = await supabase
            .from('gyms')
            .update({ [columnName]: null })
            .eq('id', gymData.id)

        if (updateError) {
            return { error: updateError.message }
        }

        if (kind === 'logo') {
            const { error: receiptSyncError } = await supabase
                .from('receipt_settings')
                .update({ logo_url: null, show_logo: false })
                .eq('gym_id', gymData.id)

            if (receiptSyncError) {
                console.error('[deleteGymBranding] receipt_settings sync failed:', receiptSyncError)
            }
        }

        revalidatePath('/dashboard')
        revalidatePath('/dashboard/settings')
        revalidatePath('/dashboard/receipt-settings')
        return { kind, removed: true }
    } catch (err: unknown) {
        return { error: err instanceof Error ? err.message : 'Unauthorized' }
    }
}