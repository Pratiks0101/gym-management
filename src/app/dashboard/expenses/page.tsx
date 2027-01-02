import { redirect } from 'next/navigation'
import { requireDashboardAuth } from '@/lib/supabase/require-dashboard-auth'
import { getIstTodayIso } from '@/lib/dates'
import { getExpenses } from '@/app/actions/expenses'
import { getPaymentPnlRows } from '@/app/actions/payments'
import { ExpensesClient } from '@/components/ExpensesClient'

export const dynamic = 'force-dynamic'

export default async function ExpensesPage() {
    const auth = await requireDashboardAuth({ requireRole: 'owner' })

    if (!auth.ok) {
        if (auth.fallback) return auth.fallback
        redirect('/dashboard')
    }

    const ctx = auth.ctx
    const gymId = ctx.gym?.id
    const gymName = ctx.gym?.name || 'Gym'

    if (!gymId) {
        redirect('/dashboard')
    }

    const todayIst = getIstTodayIso()
    const [expensesRes, paymentPnlRes] = await Promise.all([
        getExpenses(),
        getPaymentPnlRows(2000),
    ])

    const initialPayments = paymentPnlRes.data ?? []

    return (
        <ExpensesClient
            gymId={gymId}
            gymName={gymName}
            todayIst={todayIst}
            initialExpenses={expensesRes.data ?? []}
            initialExpensesError={expensesRes.error}
            initialPayments={initialPayments}
            initialPaymentsError={paymentPnlRes.error}
        />
    )
}