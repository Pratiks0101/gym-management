import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import { measureAsync } from '@/lib/performace'

export type GymUserRole = 'owner' | 'trainer';

export interface GymContextData {
    id: string;
    name: string;
    phone: string | null;
    logo_url: string | null;
    banner_url: string | null;
    is_onboarded: boolean | null;
}

const NULL_CONTEXT = {
    gym: null as GymContextData | null,
    role: null as GymUserRole | null,
    staffId: null as string | null,
    staffName: null as string | null,
};

export const getAuthGymContext = cache(async () => {
    return measureAsync('getAuthGymContext', async () => {
        const supabase = await measureAsync('auth-context.createClient',
            () => createClient()
        );

        const {
            data: { user },
            error: authError,
        } = await measureAsync('auth-context.getUser',
            () => supabase.auth.getUser());

        if (authError || !user) {
            return {
                supabase,
                user: null,
                ...NULL_CONTEXT,
            };
        }

        // 1. Run staff and owned gym queries in parallel
        const [{ data: staffMember, error: staffError }, { data: ownedGym, error: ownedGymError }] = 
            await measureAsync('auth-context.staffAndOwnedGym', () =>
                Promise.all([
                    supabase
                        .from('staff')
                        .select('id, gym_id, role, full_name')
                        .eq('user_id', user.id)
                        .eq('is_active', true)
                        .limit(1)
                        .maybeSingle(),
                    supabase
                        .from('gyms')
                        .select('id, name, phone, logo_url, banner_url, is_onboarded')
                        .eq('owner_id', user.id)
                        .limit(1)
                        .maybeSingle()
                ])
            );
            console.log('[auth-context]',{ userId: user.id, ownedGym, ownedGymError, staffMember, staffError })

        if (
            !staffError &&
            staffMember &&
            staffMember.role?.trim().toLowerCase() === 'trainer' &&
            staffMember.gym_id
        ) {
            const trainerGym =
                !ownedGymError && ownedGym?.id === staffMember.gym_id
                    ? ownedGym
                    : await measureAsync('auth-context.trainerGym', async () => {
                        const { data, error } = await supabase
                            .from('gyms')
                            .select('id, name, phone, logo_url, banner_url, is_onboarded')
                            .eq('id', staffMember.gym_id)
                            .limit(1)
                            .maybeSingle();
                        return error ? null : data;
                    });

            if (trainerGym) {
                return {
                    supabase,
                    user,
                    gym: trainerGym,
                    role: 'trainer' as GymUserRole,
                    staffId: String(staffMember.id),
                    staffName: staffMember.full_name ? String(staffMember.full_name) : null,
                };
            }
            

            // Active trainer hai par assigned gym nahi mila -> access pending / null context
            return {
                supabase,
                user,
                ...NULL_CONTEXT,
            };
        }

        // 2. Otherwise resolve as gym owner if an owned gym exists
        if (!ownedGymError && ownedGym) {
            return {
                supabase,
                user,
                gym: ownedGym,
                role: 'owner' as GymUserRole,
                staffId: null,
                staffName: null,
            };
        }

        // 3. Authenticated user without an active trainer assignment or owned gym
        return {
            supabase,
            user,
            ...NULL_CONTEXT,
        };
    });
})