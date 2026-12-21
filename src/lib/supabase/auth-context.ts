import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import { measureAsync } from '@/lib/performance';

export type GymUserRole = 'owner' | 'trainer';
export type AuthContextStatus =
    | 'ok'
    | 'unauthenticated'
    | 'no_gym'
    | 'auth_timeout'
    | 'context_timeout';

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

const CONTEXT_QUERY_TIMEOUT_MS = 5000;

async function withTimeout<T>(promise: PromiseLike<T>, ms: number, label: string): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
            reject(new Error(`[auth-context] ${label} timed out after ${ms}ms`));
        }, ms);
    });

    try {
        return await Promise.race([Promise.resolve(promise), timeoutPromise]);
    } finally {
        if (timer) clearTimeout(timer);
    }
}

export const getAuthGymContext = cache(async () => {
    return measureAsync('getAuthGymContext', async () => {
        const supabase = await measureAsync('auth-context.createClient', () => createClient());

        let user = null;
        let authError: unknown = null;

        try {
            const authRes = await measureAsync('auth-context.getUser', () =>
                withTimeout(supabase.auth.getUser(), CONTEXT_QUERY_TIMEOUT_MS, 'getUser')
            );
            user = authRes.data.user;
            authError = authRes.error;
        } catch (err) {
            console.warn('[auth-context.getUser timeout/error]:', err);
            return {
                supabase,
                user: null,
                ...NULL_CONTEXT,
                authStatus: 'auth_timeout' as AuthContextStatus,
            };
        }

        if (authError || !user) {
            return {
                supabase,
                user: null,
                ...NULL_CONTEXT,
                authStatus: 'unauthenticated' as AuthContextStatus,
            };
        }

        let staffMember: { id: string; gym_id: string | null; role: string | null; full_name: string | null } | null = null;
        let staffError: unknown = null;
        let ownedGym: GymContextData | null = null;
        let ownedGymError: unknown = null;

        try {
            const [staffRes, ownedGymRes] = await measureAsync('auth-context.staffAndOwnedGym', () =>
                withTimeout(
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
                            .maybeSingle(),
                    ]),
                    CONTEXT_QUERY_TIMEOUT_MS,
                    'staffAndOwnedGym'
                )
            );
            staffMember = staffRes.data;
            staffError = staffRes.error;
            ownedGym = ownedGymRes.data;
            ownedGymError = ownedGymRes.error;
        } catch (err) {
            console.warn('[auth-context.staffAndOwnedGym timeout/error]:', err);
            return {
                supabase,
                user,
                ...NULL_CONTEXT,
                authStatus: 'context_timeout' as AuthContextStatus,
            };
        }

        if (
            !staffError &&
            staffMember &&
            staffMember.role?.trim().toLowerCase() === 'trainer' &&
            staffMember.gym_id
        ) {
            let trainerGymTimedOut = false;
            const trainerGym =
                !ownedGymError && ownedGym?.id === staffMember.gym_id
                    ? ownedGym
                    : await measureAsync('auth-context.trainerGym', async () => {
                            try {
                                const { data, error } = await withTimeout(
                                    supabase
                                        .from('gyms')
                                        .select('id, name, phone, logo_url, banner_url, is_onboarded')
                                        .eq('id', staffMember.gym_id!)
                                        .limit(1)
                                        .maybeSingle(),
                                    CONTEXT_QUERY_TIMEOUT_MS,
                                    'trainerGym'
                                );
                                return error ? null : data;
                            } catch (err) {
                                trainerGymTimedOut = true;
                                console.warn('[auth-context.trainerGym timeout/error]:', err);
                                return null;
                            }
                        });

            if (trainerGym) {
                return {
                    supabase,
                    user,
                    gym: trainerGym,
                    role: 'trainer' as GymUserRole,
                    staffId: String(staffMember.id),
                    staffName: staffMember.full_name ? String(staffMember.full_name) : null,
                    authStatus: 'ok' as AuthContextStatus,
                };
            }

            return {
                supabase,
                user,
                ...NULL_CONTEXT,
                authStatus: (trainerGymTimedOut ? 'context_timeout' : 'no_gym') as AuthContextStatus,
            };
        }

        if (!ownedGymError && ownedGym) {
            return {
                supabase,
                user,
                gym: ownedGym,
                role: 'owner' as GymUserRole,
                staffId: null,
                staffName: null,
                authStatus: 'ok' as AuthContextStatus,
            };
        }

        return {
            supabase,
            user,
            ...NULL_CONTEXT,
            authStatus: 'no_gym' as AuthContextStatus,
        };
    });
});