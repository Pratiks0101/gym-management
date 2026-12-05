import { getPaymentLogs } from "@/app/actions/payments"
import { getAuthGymContext } from "@/lib/supabase/auth-context"
import PaymentSort from "@/components/PaymentSort" 
import { redirect } from "next/navigation"

export default async function PaymentsPage() {
    const { user, gym, role } = await getAuthGymContext()
    if (!user) redirect('/login')
    if (!gym || !role) redirect('/access-pending')
    if (role !== 'owner') redirect('/dashboard')

    const { data: payments = [], error } = await getPaymentLogs()

    if (error) {
        console.error("Payment logs load error:", error)
    }

    const normalizedPayments = payments.map((p) => ({
        ...p,
        staff: Array.isArray(p.staff) ? (p.staff[0] ?? null) : p.staff,
        members: Array.isArray(p.members) ? (p.members[0] ?? null) : p.members,
    }))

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


            <PaymentSort initialPayments={normalizedPayments} />
        </div>
    )
}