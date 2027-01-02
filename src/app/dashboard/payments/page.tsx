import { getPaymentLogs } from "@/app/actions/payments"
import { requireDashboardAuth } from "@/lib/supabase/require-dashboard-auth"
import PaymentSort from "@/components/PaymentSort"

export default async function PaymentsPage() {
    const auth = await requireDashboardAuth({
        metricLabel: 'dashboard.payments.page.auth',
        requireRole: 'owner',
        accessDeniedMessage: 'Only gym owners can view payment logs.',
        timeoutMessage: 'Session or gym details took too long to respond due to a connection issue. Retry to continue.',
    })

    if (!auth.ok) return auth.fallback

    const { data: payments = [], error } = await getPaymentLogs()

    if (error) {
        console.error("Payment logs load error:", error)
    }

    const normalizedPayments = payments.map((p) => ({
        ...p,
        staff: Array.isArray(p.staff) ? (p.staff[0] ?? null) : p.staff,
        members: Array.isArray(p.members) ? (p.members[0] ?? null) : p.members,
    }))

    const gymName = auth.ctx.gym.name?.trim() || 'GymChakra'

    return (
        <div className="p-4 sm:p-6 space-y-6 max-w-7xl mx-auto">
            <div>
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                    Payment Logs
                </h1>
                <p className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm mt-0.5">
                    Real-time statement of all incoming membership payments.
                </p>
            </div>

            <PaymentSort gymName={gymName} initialPayments={normalizedPayments} />
        </div>
    )
}