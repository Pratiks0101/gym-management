// import { cache, Suspense } from 'react'
// import { createClient } from '@/lib/supabase/server'
// import { getOffers } from '../actions/offers'
// import Link from 'next/link'
// import { Sparkles, UserCheck, QrCode, Users, AlertCircle } from 'lucide-react'
// import { getPendingDues, getSubscriptionAlerts } from '../actions/whatsapp'
// import { getCachedDashboardMetrics } from '../actions/charts'
// import { getMembershipPlans } from '../actions/plans'
// import { getPlanBucket } from '@/lib/plans'
// import { measureAsync } from '@/lib/performance'
// import { safeQueryWithFallback } from '@/lib/resilience'
// import { requireDashboardAuth } from '@/lib/supabase/require-dashboard-auth'

// // UI Components & Skeletons
// import { TodayAttendanceWidget } from '@/components/dashboard/TodayAttendaceWidget'
// import { KpiStatsCards } from '@/components/dashboard/KpiStatsCards'
// import { ExpiringSubscriptionsWidget } from '@/components/dashboard/ExpiringSubscriptionsWidget'
// import { ExpiredMembersWidget } from '@/components/dashboard/ExpiredMembersWidget'
// import { RecentTransactionsWidget } from '@/components/dashboard/RecentTransactionsWidget'
// import { DashboardCharts } from '@/components/dashboard/DashboardCharts'
// import { InteractiveCalendarWidget } from '@/components/dashboard/InteractiveCalendarWidget'
// import { WeeklyAttendanceChart } from '@/components/dashboard/WeeklyAttendanceChart'
// import { PendingDuesCard } from '@/components/dashboard/PendingDuesCard'
// import { KpiCardsSkeleton, WidgetSkeleton } from '@/components/dashboard/Skeletons'
// import { OffersRetryBanner } from '@/components/dashboard/OffersRetryBanner'
// import { getIstTodayIso } from '@/lib/dates'

// const getCachedPendingDues = cache(async (gymId: string) => {
//     return getPendingDues(gymId)
// })

// const getCachedMetrics = cache(async (gymId: string, todayIso: string) => {
//     return getCachedDashboardMetrics(gymId, todayIso)
// })

// type RecentPaymentRow = {
//     id: string
//     amount?: number | null
//     amount_paid?: number | string | null
//     payment_method?: string | null
//     created_at: string
//     members?: { full_name?: string | null } | Array<{ full_name?: string | null }> | null
// }

// const getCachedRecentPayments = cache(async (gymId: string) => {
//     return measureAsync('dashboard.recentPayments', async () => {
//         const supabase = await createClient()
//         const emptyRows: Array<Record<string, unknown>> = []
//         const result = await safeQueryWithFallback({
//             scope: 'dashboard',
//             stage: 'recentPayments',
//             timeoutMs: 4500,
//             fallback: emptyRows,
//             userMessage:
//                 'Recent payments could not be loaded due to a temporary connection delay. Please reload/retry.',
//             userGuidance:
//                 'Reload/retry recent payments widget; other dashboard cards remain unaffected.',
//             run: () =>
//                 supabase
//                     .from('payments')
//                     .select('*, members(full_name)')
//                     .eq('gym_id', gymId)
//                     .order('created_at', { ascending: false })
//                     .limit(5),
//         })

//         return {
//             data: (result.data ?? []) as unknown as RecentPaymentRow[],
//             error: result.error,
//         }
//     })
// })

// // Owner-only KPI Section (includes Monthly Revenue & Total Pending Dues)
// async function OwnerKpiSection({ gymId, todayIso }: { gymId: string; todayIso: string }) {
//     const [metrics, pendingDues] = await Promise.all([
//         getCachedMetrics(gymId, todayIso),
//         getCachedPendingDues(gymId),
//     ])

//     const totalPendingDues = pendingDues.reduce(
//         (sum, sub) => sum + Number(sub.due_amount || 0),
//         0
//     )

//     return (
//         <KpiStatsCards
//             totalActive={metrics.activeMembersCount}
//             totalMonthlyRevenue={metrics.monthlyRevenue}
//             todayCount={metrics.todayAttendanceCount}
//             totalPendingDues={totalPendingDues}
//         />
//     )
// }

// // Trainer Floor KPI Section (Counts only - zero revenue or ledger totals)
// async function TrainerKpiSection({ gymId, todayIso }: { gymId: string; todayIso: string }) {
//     const [metrics, pendingDues] = await Promise.all([
//         getCachedMetrics(gymId, todayIso),
//         getCachedPendingDues(gymId),
//     ])

//     return (
//         <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
//             <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-center justify-between">
//                 <div>
//                     <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Members</p>
//                     <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
//                         {metrics.activeMembersCount}
//                     </p>
//                 </div>
//                 <div className="h-10 w-10 rounded-xl bg-emerald-50 dark:bg-emerald-950 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
//                     <Users className="w-5 h-5" />
//                 </div>
//             </div>

//             <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-center justify-between">
//                 <div>
//                     <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
//                         Today&apos;s Check-ins
//                     </p>
//                     <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
//                         {metrics.todayAttendanceCount}
//                     </p>
//                 </div>
//                 <div className="h-10 w-10 rounded-xl bg-blue-50 dark:bg-blue-950 flex items-center justify-center text-blue-600 dark:text-blue-400">
//                     <UserCheck className="w-5 h-5" />
//                 </div>
//             </div>

//             <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-center justify-between">
//                 <div>
//                     <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
//                         Pending Due Members
//                     </p>
//                     <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
//                         {pendingDues.length}
//                     </p>
//                 </div>
//                 <div className="h-10 w-10 rounded-xl bg-amber-50 dark:bg-amber-950 flex items-center justify-center text-amber-600 dark:text-amber-400">
//                     <AlertCircle className="w-5 h-5" />
//                 </div>
//             </div>
//         </div>
//     )
// }

// // Charts Async Section (Single RPC Fetch)
// async function ChartsSection({
//     gymId,
//     isOwner,
//     todayIso,
// }: {
//     gymId: string
//     isOwner: boolean
//     todayIso: string
// }) {
//     const metrics = await getCachedMetrics(gymId, todayIso)
//     const dynamicExpectedCount = metrics.activeMembersCount > 0 ? metrics.activeMembersCount : 10

//     return (
//         <div className="space-y-8">
//             {isOwner && <DashboardCharts data={metrics.revenueTrend} />}

//             <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 my-6">
//                 <div className="lg:col-span-5">
//                     <TodayAttendanceWidget
//                         todayCount={metrics.todayAttendanceCount}
//                         expectedCount={dynamicExpectedCount}
//                     />
//                 </div>
//                 <div className="lg:col-span-7">
//                     <WeeklyAttendanceChart data={metrics.weeklyAttendanceTrend} />
//                 </div>
//             </div>
//         </div>
//     )
// }

// // Combined subscriptions section (isolated retry banner for offers & expiring/expired alerts)
// async function SubscriptionsAlertSection({
//     gymId,
//     gymName,
//     todayIso,
// }: {
//     gymId: string
//     gymName: string
//     todayIso: string
// }) {
//     const [plansResult, offersResult, alertsResult] = await Promise.all([
//         getMembershipPlans(),
//         getOffers(),
//         getSubscriptionAlerts(gymId),
//     ])

//     const activePlans = (plansResult.data || []).filter(
//         (p) =>
//             getPlanBucket(
//                 { is_active: p.is_active ?? true, effective_from: p.effective_from },
//                 todayIso
//             ) === 'active'
//     )
//     const offersFailed = !offersResult?.success
//     const offers = offersResult?.success ? offersResult.data : []

//     return (
//         <div className="space-y-4">
//             {offersFailed && <OffersRetryBanner message={offersResult?.error || undefined} />}

//             {alertsResult.error ? (
//                 <OffersRetryBanner message={alertsResult.error} />
//             ) : (
//                 <>
//                     <ExpiringSubscriptionsWidget
//                         expiringSoon={alertsResult.expiringSoon}
//                         gymName={gymName}
//                         plans={activePlans}
//                         offers={offers}
//                     />
//                     <ExpiredMembersWidget
//                         expiredMembers={alertsResult.expiredMembers}
//                         gymName={gymName}
//                         plans={activePlans}
//                         offers={offers}
//                     />
//                 </>
//             )}
//         </div>
//     )
// }

// async function PendingDuesSection({
//     gymId,
//     gymName,
//     isOwner,
// }: {
//     gymId: string
//     gymName: string
//     isOwner: boolean
// }) {
//     const pendingDues = await getCachedPendingDues(gymId)
//     const normalizedDues = pendingDues.map((due) => ({
//         ...due,
//         members: due.members
//             ? { ...due.members, photo_url: due.members.photo_url ?? undefined }
//             : undefined,
//     }))
//     return <PendingDuesCard pendingDues={normalizedDues} gymName={gymName} isOwner={isOwner} />
// }

// // Owner-only Recent Payments Section
// async function RecentPaymentsSection({ gymId }: { gymId: string }) {
//     const result = await getCachedRecentPayments(gymId)
//     const normalizedPayments = (result.data || []).map((payment) => ({
//         id: payment.id,
//         amount: payment.amount ?? undefined,
//         amount_paid: payment.amount_paid ?? payment.amount ?? 0,
//         payment_method: payment.payment_method ?? undefined,
//         created_at: payment.created_at,
//         members: Array.isArray(payment.members) ? (payment.members[0] ?? null) : (payment.members ?? null),
//     }))

//     return (
//         <div className="space-y-3">
//             {result.error && <OffersRetryBanner message={result.error} />}
//             <RecentTransactionsWidget recentPayments={normalizedPayments} />
//         </div>
//     )
// }

// // Main Dashboard Page
// export default async function DashboardPage() {
//     const auth = await requireDashboardAuth({
//         metricLabel: 'dashboard.page.auth',
//         timeoutMessage: 'Session or gym details took too long to respond due to a connection issue. Retry to continue.',
//     })

//     if (!auth.ok) return auth.fallback

//     const { gym, role } = auth.ctx

//     const isOwner = role === 'owner'
//     const todayIso = getIstTodayIso()

//     return (
//         <div className="space-y-8 max-w-7xl mx-auto p-2 sm:p-6">
//             <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
//                 <div>
//                     <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
//                         Welcome to {gym?.name || 'Gym'}!{' '}
//                         <Sparkles className="w-6 h-6 text-amber-500 fill-amber-500" />
//                     </h1>
//                     <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
//                         {isOwner
//                             ? "Here is a live snapshot of your gym's operations, revenue, and attendance today."
//                             : 'Manage floor check-ins, member registrations, renewals, and due clearances.'}
//                     </p>
//                 </div>

//                 <div className="flex items-center gap-3">
//                     <Link
//                         href="/dashboard/attendance/display"
//                         className="border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium text-xs sm:text-sm px-4 py-2.5 rounded-lg transition-all flex items-center gap-1.5"
//                     >
//                         <QrCode className="w-4 h-4" />
//                         QR Display
//                     </Link>

//                     <Link
//                         href="/dashboard/members"
//                         className="bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs sm:text-sm px-4 py-2.5 rounded-lg shadow-sm transition-all flex items-center gap-1.5"
//                     >
//                         <UserCheck className="w-4 h-4" />
//                         Quick Registration
//                     </Link>
//                 </div>
//             </div>

//             <Suspense fallback={<KpiCardsSkeleton />}>
//                 {isOwner ? (
//                     <OwnerKpiSection gymId={gym.id} todayIso={todayIso} />
//                 ) : (
//                     <TrainerKpiSection gymId={gym.id} todayIso={todayIso} />
//                 )}
//             </Suspense>

//             <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
//                 <div className="lg:col-span-2 space-y-8">
//                     <Suspense fallback={<WidgetSkeleton />}>
//                         <ChartsSection gymId={gym.id} isOwner={isOwner} todayIso={todayIso} />
//                     </Suspense>

//                     <Suspense fallback={<WidgetSkeleton />}>
//                         <SubscriptionsAlertSection gymId={gym.id} gymName={gym.name} todayIso={todayIso} />
//                     </Suspense>

//                     <Suspense fallback={<WidgetSkeleton />}>
//                         <PendingDuesSection gymId={gym.id} gymName={gym.name} isOwner={isOwner} />
//                     </Suspense>
//                 </div>

//                 <div className="space-y-8">
//                     <InteractiveCalendarWidget gymId={gym.id} isOwner={isOwner} />

//                     {isOwner && (
//                         <Suspense fallback={<WidgetSkeleton />}>
//                             <RecentPaymentsSection gymId={gym.id} />
//                         </Suspense>
//                     )}
//                 </div>
//             </div>
//         </div>
//     )
// }

import { cache, Suspense } from 'react'
import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { Sparkles, UserCheck, QrCode, Users, AlertCircle } from 'lucide-react'
import { getPendingDues, getSubscriptionAlerts } from '../actions/whatsapp'
import { getCachedDashboardMetrics } from '../actions/charts'
import { measureAsync } from '@/lib/performance'
import { safeQueryWithFallback } from '@/lib/resilience'
import { requireDashboardAuth } from '@/lib/supabase/require-dashboard-auth'

// UI Components & Skeletons
import { TodayAttendanceWidget } from '@/components/dashboard/TodayAttendaceWidget'
import { KpiStatsCards } from '@/components/dashboard/KpiStatsCards'
import { RecentTransactionsWidget } from '@/components/dashboard/RecentTransactionsWidget'
import { DashboardCharts } from '@/components/dashboard/DashboardCharts'
import { InteractiveCalendarWidget } from '@/components/dashboard/InteractiveCalendarWidget'
import { WeeklyAttendanceChart } from '@/components/dashboard/WeeklyAttendanceChart'
import { PendingDuesCard } from '@/components/dashboard/PendingDuesCard'
import { KpiCardsSkeleton, WidgetSkeleton } from '@/components/dashboard/Skeletons'
import { OffersRetryBanner } from '@/components/dashboard/OffersRetryBanner'
import { SubscriptionsAlertClient } from '@/components/dashboard/SubscriptionsAlertClient'
import { getIstTodayIso } from '@/lib/dates'

const getCachedPendingDues = cache(async (gymId: string) => {
    return getPendingDues(gymId)
})

const getCachedMetrics = cache(async (gymId: string, todayIso: string) => {
    return getCachedDashboardMetrics(gymId, todayIso)
})

type RecentPaymentRow = {
    id: string
    amount?: number | null
    amount_paid?: number | string | null
    payment_method?: string | null
    created_at: string
    members?: { full_name?: string | null } | Array<{ full_name?: string | null }> | null
}

const getCachedRecentPayments = cache(async (gymId: string) => {
    return measureAsync('dashboard.recentPayments', async () => {
        const supabase = await createClient()
        const emptyRows: Array<Record<string, unknown>> = []
        const result = await safeQueryWithFallback({
            scope: 'dashboard',
            stage: 'recentPayments',
            timeoutMs: 4500,
            fallback: emptyRows,
            userMessage:
                'Recent payments could not be loaded due to a temporary connection delay. Please reload/retry.',
            userGuidance:
                'Reload/retry recent payments widget; other dashboard cards remain unaffected.',
            run: () =>
                supabase
                    .from('payments')
                    .select('*, members(full_name)')
                    .eq('gym_id', gymId)
                    .order('created_at', { ascending: false })
                    .limit(5),
        })

        return {
            data: (result.data ?? []) as unknown as RecentPaymentRow[],
            error: result.error,
        }
    })
})

async function OwnerKpiSection({ gymId, todayIso }: { gymId: string; todayIso: string }) {
    const [metrics, pendingDues] = await Promise.all([
        getCachedMetrics(gymId, todayIso),
        getCachedPendingDues(gymId),
    ])

    const totalPendingDues = pendingDues.reduce(
        (sum, sub) => sum + Number(sub.due_amount || 0),
        0
    )

    return (
        <KpiStatsCards
            totalActive={metrics.activeMembersCount}
            totalMonthlyRevenue={metrics.monthlyRevenue}
            todayCount={metrics.todayAttendanceCount}
            totalPendingDues={totalPendingDues}
        />
    )
}

async function TrainerKpiSection({ gymId, todayIso }: { gymId: string; todayIso: string }) {
    const [metrics, pendingDues] = await Promise.all([
        getCachedMetrics(gymId, todayIso),
        getCachedPendingDues(gymId),
    ])

    return (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-center justify-between">
                <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Members</p>
                    <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
                        {metrics.activeMembersCount}
                    </p>
                </div>
                <div className="h-10 w-10 rounded-xl bg-emerald-50 dark:bg-emerald-950 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                    <Users className="w-5 h-5" />
                </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-center justify-between">
                <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Today&apos;s Check-ins
                    </p>
                    <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
                        {metrics.todayAttendanceCount}
                    </p>
                </div>
                <div className="h-10 w-10 rounded-xl bg-blue-50 dark:bg-blue-950 flex items-center justify-center text-blue-600 dark:text-blue-400">
                    <UserCheck className="w-5 h-5" />
                </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-center justify-between">
                <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Pending Due Members
                    </p>
                    <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
                        {pendingDues.length}
                    </p>
                </div>
                <div className="h-10 w-10 rounded-xl bg-amber-50 dark:bg-amber-950 flex items-center justify-center text-amber-600 dark:text-amber-400">
                    <AlertCircle className="w-5 h-5" />
                </div>
            </div>
        </div>
    )
}

async function ChartsSection({
    gymId,
    isOwner,
    todayIso,
}: {
    gymId: string
    isOwner: boolean
    todayIso: string
}) {
    const metrics = await getCachedMetrics(gymId, todayIso)
    const dynamicExpectedCount = metrics.activeMembersCount > 0 ? metrics.activeMembersCount : 10

    return (
        <div className="space-y-8">
            {isOwner && <DashboardCharts data={metrics.revenueTrend} />}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 my-6">
                <div className="lg:col-span-5">
                    <TodayAttendanceWidget
                        todayCount={metrics.todayAttendanceCount}
                        expectedCount={dynamicExpectedCount}
                    />
                </div>
                <div className="lg:col-span-7">
                    <WeeklyAttendanceChart data={metrics.weeklyAttendanceTrend} />
                </div>
            </div>
        </div>
    )
}

async function SubscriptionsAlertSection({
    gymId,
    gymName,
    todayIso,
}: {
    gymId: string
    gymName: string
    todayIso: string
}) {
    const alertsResult = await getSubscriptionAlerts(gymId)

    if (alertsResult.error) {
        return <OffersRetryBanner message={alertsResult.error} />
    }

    return (
        // <div className="space-y-4">
        //     {alertsResult.error ? (
        //         <OffersRetryBanner message={alertsResult.error} />
        //     ) : (
        //         <>
        //             <ExpiringSubscriptionsWidget
        //                 expiringSoon={alertsResult.expiringSoon}
        //                 gymName={gymName}
        //                 plans={[]}
        //                 offers={[]}
        //             />
        //             <ExpiredMembersWidget
        //                 expiredMembers={alertsResult.expiredMembers}
        //                 gymName={gymName}
        //                 plans={[]}
        //                 offers={[]}
        //             />
        //             <RenewalCatalogLoader todayIso={todayIso} onLoaded={() => {}} />
        //         </>
        //     )}
        // </div>
        <SubscriptionsAlertClient
            expiringSoon={alertsResult.expiringSoon}
            expiredMembers={alertsResult.expiredMembers}
            gymName={gymName}
            todayIso={todayIso}
        />
    )
}

async function PendingDuesSection({
    gymId,
    gymName,
    isOwner,
}: {
    gymId: string
    gymName: string
    isOwner: boolean
}) {
    const pendingDues = await getCachedPendingDues(gymId)
    const normalizedDues = pendingDues.map((due) => ({
        ...due,
        members: due.members
            ? { ...due.members, photo_url: due.members.photo_url ?? undefined }
            : undefined,
    }))
    return <PendingDuesCard pendingDues={normalizedDues} gymName={gymName} isOwner={isOwner} />
}

async function RecentPaymentsSection({ gymId }: { gymId: string }) {
    const result = await getCachedRecentPayments(gymId)
    const normalizedPayments = (result.data || []).map((payment) => ({
        id: payment.id,
        amount: payment.amount ?? undefined,
        amount_paid: payment.amount_paid ?? payment.amount ?? 0,
        payment_method: payment.payment_method ?? undefined,
        created_at: payment.created_at,
        members: Array.isArray(payment.members) ? (payment.members[0] ?? null) : (payment.members ?? null),
    }))

    return (
        <div className="space-y-3">
            {result.error && <OffersRetryBanner message={result.error} />}
            <RecentTransactionsWidget recentPayments={normalizedPayments} />
        </div>
    )
}

export default async function DashboardPage() {
    const auth = await requireDashboardAuth({
        metricLabel: 'dashboard.page.auth',
        timeoutMessage: 'Session or gym details took too long to respond due to a connection issue. Retry to continue.',
    })

    if (!auth.ok) return auth.fallback

    const { gym, role } = auth.ctx

    const isOwner = role === 'owner'
    const todayIso = getIstTodayIso()

    return (
        <div className="space-y-8 max-w-7xl mx-auto p-2 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
                <div>
                    <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                        Welcome to {gym?.name || 'Gym'}!{' '}
                        <Sparkles className="w-6 h-6 text-amber-500 fill-amber-500" />
                    </h1>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                        {isOwner
                            ? "Here is a live snapshot of your gym's operations, revenue, and attendance today."
                            : 'Manage floor check-ins, member registrations, renewals, and due clearances.'}
                    </p>
                </div>

                <div className="flex items-center gap-3">
                    <Link
                        href="/dashboard/attendance/display"
                        className="border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium text-xs sm:text-sm px-4 py-2.5 rounded-lg transition-all flex items-center gap-1.5"
                    >
                        <QrCode className="w-4 h-4" />
                        QR Display
                    </Link>

                    <Link
                        href="/dashboard/members"
                        className="bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs sm:text-sm px-4 py-2.5 rounded-lg shadow-sm transition-all flex items-center gap-1.5"
                    >
                        <UserCheck className="w-4 h-4" />
                        Quick Registration
                    </Link>
                </div>
            </div>

            <Suspense fallback={<KpiCardsSkeleton />}>
                {isOwner ? (
                    <OwnerKpiSection gymId={gym.id} todayIso={todayIso} />
                ) : (
                    <TrainerKpiSection gymId={gym.id} todayIso={todayIso} />
                )}
            </Suspense>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="lg:col-span-2 space-y-8">
                    <Suspense fallback={<WidgetSkeleton />}>
                        <ChartsSection gymId={gym.id} isOwner={isOwner} todayIso={todayIso} />
                    </Suspense>

                    <Suspense fallback={<WidgetSkeleton />}>
                        <SubscriptionsAlertSection gymId={gym.id} gymName={gym.name} todayIso={todayIso} />
                    </Suspense>

                    <Suspense fallback={<WidgetSkeleton />}>
                        <PendingDuesSection gymId={gym.id} gymName={gym.name} isOwner={isOwner} />
                    </Suspense>
                </div>

                <div className="space-y-8">
                    <InteractiveCalendarWidget gymId={gym.id} isOwner={isOwner} />

                    {isOwner && (
                        <Suspense fallback={<WidgetSkeleton />}>
                            <RecentPaymentsSection gymId={gym.id} />
                        </Suspense>
                    )}
                </div>
            </div>
        </div>
    )
}