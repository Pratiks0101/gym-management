import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import { measureAsync } from '@/lib/performance';
import type { AttendanceMode } from '@/lib/attendance-mode';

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
    attendance_mode?: AttendanceMode | null;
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

function normalizeEmbeddedGym(raw: unknown): GymContextData | null {
    const candidate = Array.isArray(raw) ? raw[0] : raw;
    if (!candidate || typeof candidate !== 'object') return null;
    const row = candidate as Partial<GymContextData>;
    if (typeof row.id !== 'string' || typeof row.name !== 'string') return null;
    return {
        id: row.id,
        name: row.name,
        phone: row.phone ?? null,
        logo_url: row.logo_url ?? null,
        banner_url: row.banner_url ?? null,
        is_onboarded: row.is_onboarded ?? null,
        attendance_mode: row.attendance_mode ?? null,
    };
}

export const getAuthGymContext = cache(async () => {
    return measureAsync('getAuthGymContext', async () => {
        const supabase = await measureAsync('auth-context.createClient', () => createClient());

        let sub: string | null = null;
        try {
            const claimsRes = await measureAsync('auth-context.getClaims', () =>
                withTimeout(supabase.auth.getClaims(), CONTEXT_QUERY_TIMEOUT_MS, 'getClaims')
            );
            const rawSub = claimsRes.data?.claims?.sub;
            if (!claimsRes.error && typeof rawSub === 'string' && rawSub.length > 0) {
                sub = rawSub;
            }
        } catch (err) {
            console.warn('[auth-context.getClaims timeout/error]:', err);
            return {
                supabase,
                user: null,
                ...NULL_CONTEXT,
                authStatus: 'auth_timeout' as AuthContextStatus,
            };
        }

        if (!sub) {
            return {
                supabase,
                user: null,
                ...NULL_CONTEXT,
                authStatus: 'unauthenticated' as AuthContextStatus,
            };
        }

        const [authOutcome, contextOutcome] = await Promise.all([
            measureAsync('auth-context.getUser', () =>
                withTimeout(supabase.auth.getUser(), CONTEXT_QUERY_TIMEOUT_MS, 'getUser')
            ).then(
                (authRes) => ({
                    timedOut: false as const,
                    user: authRes.data.user,
                    error: authRes.error,
                }),
                (err) => {
                    console.warn('[auth-context.getUser timeout/error]:', err);
                    return { timedOut: true as const, user: null, error: null };
                }
            ),
            measureAsync('auth-context.staffAndOwnedGym', () =>
                withTimeout(
                    Promise.all([
                        supabase
                            .from('staff')
                            .select('id, gym_id, role, full_name, gyms(id, name, phone, logo_url, banner_url, is_onboarded, attendance_mode)')
                            .eq('user_id', sub)
                            .eq('is_active', true)
                            .limit(1)
                            .maybeSingle(),
                        supabase
                            .from('gyms')
                            .select('id, name, phone, logo_url, banner_url, is_onboarded, attendance_mode')
                            .eq('owner_id', sub)
                            .limit(1)
                            .maybeSingle(),
                    ]),
                    CONTEXT_QUERY_TIMEOUT_MS,
                    'staffAndOwnedGym'
                )
            ).then(
                ([staffRes, ownedGymRes]) => ({
                    timedOut: false as const,
                    staffMember: staffRes.data,
                    staffError: staffRes.error,
                    ownedGym: ownedGymRes.data,
                    ownedGymError: ownedGymRes.error,
                }),
                (err) => {
                    console.warn('[auth-context.staffAndOwnedGym timeout/error]:', err);
                    return {
                        timedOut: true as const,
                        staffMember: null,
                        staffError: null,
                        ownedGym: null,
                        ownedGymError: null,
                    };
                }
            ),
        ]);

        if (authOutcome.timedOut) {
            return {
                supabase,
                user: null,
                ...NULL_CONTEXT,
                authStatus: 'auth_timeout' as AuthContextStatus,
            };
        }

        if (authOutcome.error || !authOutcome.user || authOutcome.user.id !== sub) {
            if (authOutcome.user && authOutcome.user.id !== sub) {
                console.warn('[auth-context] User ID mismatch between getClaims() and getUser()');
            }
            return {
                supabase,
                user: null,
                ...NULL_CONTEXT,
                authStatus: 'unauthenticated' as AuthContextStatus,
            };
        }

        const user = authOutcome.user;

        if (contextOutcome.timedOut) {
            return {
                supabase,
                user,
                ...NULL_CONTEXT,
                authStatus: 'context_timeout' as AuthContextStatus,
            };
        }

        const { staffMember, staffError, ownedGym, ownedGymError } = contextOutcome;

        if (
            !staffError &&
            staffMember &&
            staffMember.role?.trim().toLowerCase() === 'trainer' &&
            staffMember.gym_id
        ) {
            let trainerGymTimedOut = false;
            const embeddedGym = normalizeEmbeddedGym((staffMember as { gyms?: unknown }).gyms);
            const trainerGym =
                embeddedGym ??
                (!ownedGymError && ownedGym?.id === staffMember.gym_id
                    ? ownedGym
                    : await measureAsync('auth-context.trainerGym', async () => {
                            try {
                                const { data, error } = await withTimeout(
                                    supabase
                                        .from('gyms')
                                        .select('id, name, phone, logo_url, banner_url, is_onboarded, attendance_mode')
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
                        }));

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