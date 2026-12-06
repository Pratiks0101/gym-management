'use server'

import { revalidatePath } from 'next/cache'
import { getAuthGymContext } from '@/lib/supabase/auth-context'
import { createAdminClient } from '@/lib/supabase/admin'

interface CreateTrainerInput {
    fullName: string;
    email: string;
    phone?: string;
    specialization?: string;
    password: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function createTrainerAccount(input: CreateTrainerInput) {
    const { gym, role } = await getAuthGymContext();

    if (!gym || role !== 'owner') {
        return {
            success: false,
            error: 'Unauthorized: Only gym owners can create trainer accounts'
        }
    }
    
    const fullName = input.fullName?.trim();
    const email = input.email?.trim().toLowerCase();
    const phone = input.phone?.trim() || null;
    const specialization = input.specialization?.trim() || null;
    const password = input.password;

    if (!fullName || !email || !password || password.length < 6) {
        return {
            success: false,
            error:
            'Name, valid email, and a password of at least 6 characters are required.'
        }
    }

    if (!EMAIL_REGEX.test(email)) {
        return {
            success: false,
            error: 'Please enter a valid email address.'
        }
    }

    const adminClient = createAdminClient();

    // 1. Create Supabase Auth user
    const { data: createdAuth, error: createAuthError } = 
        await adminClient.auth.admin.createUser({
            email: email,
            password: password,
            email_confirm: true,
            user_metadata: {
                fullName: fullName,
                role: 'trainer',
                gym_id: gym.id
            }
        });

    if (createAuthError || !createdAuth.user) {
        return {
            success: false,
            error: createAuthError?.message || 'Failed to create trainer account'
        }
    } 

    const newUserId = createdAuth.user.id;

    // 2. Insert into public.staff using exact columns
    const { error: staffInsertError } = await adminClient
        .from('staff')
        .insert({
            gym_id: gym.id,
            user_id: newUserId,
            full_name: fullName,
            phone: phone,
            role: 'trainer',
            specialization: specialization,
            is_active: true
        });

    // Rollback auth user if staff insert fails
    if (staffInsertError) {
        await adminClient.auth.admin.deleteUser(newUserId);
        return {
            success: false,
            error: staffInsertError.message || 'Failed to create trainer account'
        }
    }

    revalidatePath('/dashboard/staff');
    return { success: true }
}

export async function toggleTrainerStatus(
    staffId: string,
    nextActiveState: boolean
) {
    const { gym, role } = await getAuthGymContext();

    if (!gym || role !== 'owner') {
        return { success: false, error: 'Unauthorized.' }
    }

    const adminClient = createAdminClient();
    const { error } = await adminClient
        .from('staff')
        .update({ is_active: nextActiveState })
        .eq('id', staffId)
        .eq('gym_id', gym.id);

    if (error) {
        return { success: false, error: error.message || 'Failed to update trainer status' }
    }

    revalidatePath('/dashboard/staff');
    return { success: true }
}

export async function resetTrainerPassword(
    staffId: string,
    newPassword: string
) {
    const { gym, role } = await getAuthGymContext();

    if (!gym || role !== 'owner') {
        return { success: false, error: 'Unauthorized: Only gym owners can reset passwords.' }
    }

    const trimmedPassword = newPassword?.trim() || '';
    if (!staffId || trimmedPassword.length < 6) {
        return {
            success: false,
            error: 'New password must be at least 6 characters long.'
        }
    }

    const adminClient = createAdminClient();

    // Verify staff belongs to this gym and get linked auth user_id
    const { data: staffRow, error: fetchError } = await adminClient
        .from('staff')
        .select('id, user_id')
        .eq('id', staffId)
        .eq('gym_id', gym.id)
        .maybeSingle();

    if (fetchError || !staffRow || !staffRow.user_id) {
        return {
            success: false,
            error: fetchError?.message || 'Trainer login account not found.'
        }
    }

    const { error: updateAuthError } = await adminClient.auth.admin.updateUserById(
        staffRow.user_id,
        { password: trimmedPassword }
    );

    if (updateAuthError) {
        return {
            success: false,
            error: updateAuthError.message || 'Failed to reset trainer password.'
        }
    }

    revalidatePath('/dashboard/staff');
    return { success: true }
}

export async function deleteTrainerAccount(staffId: string) {
    const { gym, role } = await getAuthGymContext();

    if (!gym || role !== 'owner') {
        return { success: false, error: 'Unauthorized.' }
    }

    if (!staffId) {
        return { success: false, error: 'Invalid staff ID.' }
    }

    const adminClient = createAdminClient();

    // 1. Fetch staff row first to verify gym ownership and get auth user_id
    const { data: staffRow, error: fetchError } = await adminClient
        .from('staff')
        .select('id, gym_id, user_id')
        .eq('id', staffId)
        .eq('gym_id', gym.id)
        .maybeSingle();

    if (fetchError || !staffRow) {
        return {
            success: false,
            error: fetchError?.message || 'Trainer not found for this gym',
        }
    }

    // 2. Delete staff record from the database
    const { error: deleteStaffError } = await adminClient
        .from('staff')
        .delete()
        .eq('id', staffId)
        .eq('gym_id', gym.id);

    if (deleteStaffError) {
        return { success: false, error: deleteStaffError.message || 'Failed to delete trainer account' }
    }

    // 3. Delete supabase auth login if linked
    if (staffRow.user_id) {
        const { error: deleteAuthError } = 
            await adminClient.auth.admin.deleteUser(staffRow.user_id);

        if (deleteAuthError) {
            return {
                success: false,
                error:
                    'Trainer removed from staff, but failed to delete auth account: ' + 
                    deleteAuthError.message,
            }
        }
    }

    revalidatePath('/dashboard/staff');
    return { success: true };
}