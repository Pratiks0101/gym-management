import { createElement, type ReactNode } from 'react'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ShieldAlert, ArrowLeft } from 'lucide-react'
import { AuthRetryScreen } from '@/components/auth/AuthRetryScreen'
import { measureAsync } from '@/lib/performance'
import { getAuthGymContext, type GymUserRole } from '@/lib/supabase/auth-context'

export type RequireDashboardAuthOptions = {
    metricLabel?: string
    requireRole?: GymUserRole
    timeoutMessage?: string
    accessDeniedMessage?: string
    dashboardHref?: string
}

type AuthGymContext = Awaited<ReturnType<typeof getAuthGymContext>>

export type DashboardAuthSuccess = {
    ok: true
    ctx: Omit<AuthGymContext, 'user' | 'gym' | 'role'> & {
        user: NonNullable<AuthGymContext['user']>
        gym: NonNullable<AuthGymContext['gym']>
        role: GymUserRole
    }
}

export type DashboardAuthFallback = {
    ok: false
    fallback: ReactNode
}

function AccessDeniedScreen({
    message,
    dashboardHref = '/dashboard',
}: {
    message: string
    dashboardHref?: string
}) {
    return createElement(
        'div',
        { className: 'min-h-[60vh] flex items-center justify-center p-6' },
        createElement(
            'div',
            {
                className:
                    'max-w-md w-full rounded-2xl border border-rose-200 dark:border-rose-900/70 bg-white dark:bg-slate-900 p-6 text-center space-y-4 shadow-sm',
            },
            createElement(
                'div',
                {
                    className:
                        'mx-auto w-11 h-11 rounded-full bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center',
                },
                createElement(ShieldAlert, { className: 'w-5 h-5' })
            ),
            createElement(
                'h2',
                { className: 'text-lg font-bold text-slate-900 dark:text-white' },
                'Access Denied'
            ),
            createElement(
                'p',
                { className: 'text-sm text-slate-600 dark:text-slate-300' },
                message
            ),
            createElement(
                'div',
                { className: 'pt-2 flex justify-center' },
                createElement(
                    Link,
                    {
                        href: dashboardHref,
                        className:
                            'inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 transition-colors',
                    },
                    createElement(ArrowLeft, { className: 'w-4 h-4' }),
                    'Back to Dashboard'
                )
            )
        )
    )
}

export async function requireDashboardAuth(
    options: RequireDashboardAuthOptions = {}
): Promise<DashboardAuthSuccess | DashboardAuthFallback> {
    const {
        metricLabel = 'dashboard.auth',
        requireRole,
        timeoutMessage,
        accessDeniedMessage = 'You do not have permission to view this section.',
        dashboardHref = '/dashboard',
    } = options

    const authContext: AuthGymContext = await measureAsync(metricLabel, () => getAuthGymContext())

    if (authContext.authStatus === 'auth_timeout' || authContext.authStatus === 'context_timeout') {
        return {
            ok: false,
            fallback: createElement(AuthRetryScreen, {
                message:
                    timeoutMessage ??
                    (authContext.authStatus === 'auth_timeout'
                        ? 'Session verification delayed due to a temporary connection stall. Retry to continue.'
                        : 'Gym and staff details delayed due to a temporary connection stall. Retry to continue.'),
            }),
        }
    }

    if (!authContext.user) {
        return redirect('/login')
    }

    if (!authContext.gym || !authContext.role) {
        return redirect('/access-pending')
    }

    if (requireRole && authContext.role !== requireRole) {
        return {
            ok: false,
            fallback: createElement(AccessDeniedScreen, {
                message: accessDeniedMessage,
                dashboardHref,
            }),
        }
    }

    return {
        ok: true,
        ctx: {
            ...authContext,
            user: authContext.user,
            gym: authContext.gym,
            role: authContext.role,
        },
    }
}