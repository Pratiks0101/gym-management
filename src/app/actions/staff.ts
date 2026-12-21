'use server'

import { revalidatePath } from 'next/cache'
import { getAuthGymContext } from '@/lib/supabase/auth-context'
import { createAdminClient } from '@/lib/supabase/admin'

interface CreateTrainerInput {
    fullName: string
    email: string
    phone?: string
    specialization?: string
    password: string
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

async function requireOwnerStaffContext() {
    const auth = await getAuthGymContext()
    if (auth.authStatus === 'auth_timeout' || auth.authStatus === 'context_timeout') {
        return {
            ok: false as const,
            error: 'Connection delayed while verifying your session. Please retry.',
        }
    }

    if (!auth.user || !auth.gym || auth.role !== 'owner') {
        return {
            ok: false as const,
            error: 'Unauthorized: Only gym owners can manage trainer accounts.',
        }
    }

    return { ok: true as const, gymId: auth.gym.id }
}

export async function createTrainerAccount(input: CreateTrainerInput) {
    const ctx = await requireOwnerStaffContext()
    if (!ctx.ok) {
        return { success: false, error: ctx.error }
    }

    const fullName = input.fullName?.trim()
    const email = input.email?.trim().toLowerCase()
    const phone = input.phone?.trim() || null
    const specialization = input.specialization?.trim() || null
    const password = input.password

    if (!fullName || !email || !password || password.length < 6) {
        return {
            success: false,
            error: 'Name, valid email, and a password of at least 6 characters are required.',
        }
    }

    if (!EMAIL_REGEX.test(email)) {
        return {
            success: false,
            error: 'Please enter a valid email address.',
        }
    }

    const adminClient = createAdminClient()

    const { data: createdAuth, error: createAuthError } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
            fullName,
            role: 'trainer',
            gym_id: ctx.gymId,
        },
    })

    if (createAuthError || !createdAuth.user) {
        return {
            success: false,
            error: createAuthError?.message || 'Failed to create trainer account',
        }
    }

    const newUserId = createdAuth.user.id

    const { error: staffInsertError } = await adminClient.from('staff').insert({
        gym_id: ctx.gymId,
        user_id: newUserId,
        full_name: fullName,
        phone,
        role: 'trainer',
        specialization,
        is_active: true,
    })

    if (staffInsertError) {
        await adminClient.auth.admin.deleteUser(newUserId)
        return {
            success: false,
            error: staffInsertError.message || 'Failed to create trainer account',
        }
    }

    revalidatePath('/dashboard/staff')
    return { success: true }
}

export async function toggleTrainerStatus(staffId: string, nextActiveState: boolean) {
    const ctx = await requireOwnerStaffContext()
    if (!ctx.ok) {
        return { success: false, error: ctx.error }
    }

    const adminClient = createAdminClient()
    const { error } = await adminClient
        .from('staff')
        .update({ is_active: nextActiveState })
        .eq('id', staffId)
        .eq('gym_id', ctx.gymId)

    if (error) {
        return { success: false, error: error.message || 'Failed to update trainer status' }
    }

    revalidatePath('/dashboard/staff')
    return { success: true }
}

export async function resetTrainerPassword(staffId: string, newPassword: string) {
    const ctx = await requireOwnerStaffContext()
    if (!ctx.ok) {
        return { success: false, error: ctx.error }
    }

    const trimmedPassword = newPassword?.trim() || ''
    if (!staffId || trimmedPassword.length < 6) {
        return {
            success: false,
            error: 'New password must be at least 6 characters long.',
        }
    }

    const adminClient = createAdminClient()

    const { data: staffRow, error: fetchError } = await adminClient
        .from('staff')
        .select('id, user_id')
        .eq('id', staffId)
        .eq('gym_id', ctx.gymId)
        .maybeSingle()

    if (fetchError || !staffRow || !staffRow.user_id) {
        return {
            success: false,
            error: fetchError?.message || 'Trainer login account not found.',
        }
    }

    const { error: updateAuthError } = await adminClient.auth.admin.updateUserById(
        staffRow.user_id,
        { password: trimmedPassword }
    )

    if (updateAuthError) {
        return {
            success: false,
            error: updateAuthError.message || 'Failed to reset trainer password.',
        }
    }

    revalidatePath('/dashboard/staff')
    return { success: true }
}

export async function deleteTrainerAccount(staffId: string) {
    const ctx = await requireOwnerStaffContext()
    if (!ctx.ok) {
        return { success: false, error: ctx.error }
    }

    if (!staffId) {
        return { success: false, error: 'Invalid staff ID.' }
    }

    const adminClient = createAdminClient()

    const { data: staffRow, error: fetchError } = await adminClient
        .from('staff')
        .select('id, gym_id, user_id')
        .eq('id', staffId)
        .eq('gym_id', ctx.gymId)
        .maybeSingle()

    if (fetchError || !staffRow) {
        return {
            success: false,
            error: fetchError?.message || 'Trainer not found for this gym',
        }
    }

    const { error: deleteStaffError } = await adminClient
        .from('staff')
        .delete()
        .eq('id', staffId)
        .eq('gym_id', ctx.gymId)

    if (deleteStaffError) {
        return { success: false, error: deleteStaffError.message || 'Failed to delete trainer account' }
    }

    if (staffRow.user_id) {
        const { error: deleteAuthError } = await adminClient.auth.admin.deleteUser(staffRow.user_id)

        if (deleteAuthError) {
            return {
                success: false,
                error:
                    'Trainer removed from staff, but failed to delete auth account: ' +
                    deleteAuthError.message,
            }
        }
    }

    revalidatePath('/dashboard/staff')
    return { success: true }
}