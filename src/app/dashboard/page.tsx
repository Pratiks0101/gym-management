import { Suspense } from 'react'
import { createClient } from '@/lib/supabase/server'
import { getAuthGymContext } from '@/lib/supabase/auth-context'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { Sparkles, UserCheck, QrCode, Users, AlertCircle } from 'lucide-react'
import { getExpiringSubscriptions, getExpiredSubscriptions, getPendingDues } from '../actions/whatsapp'
import { getMonthlyRevenueTrend, getWeeklyAttendanceTrend } from '../actions/charts'
import { getMembershipPlans } from '../actions/plans'

// UI Components & Skeletons
import { TodayAttendanceWidget } from '@/components/dashboard/TodayAttendaceWidget'
import { KpiStatsCards } from '@/components/dashboard/KpiStatsCards'
import { ExpiringSubscriptionsWidget } from '@/components/dashboard/ExpiringSubscriptionsWidget'
import { ExpiredMembersWidget } from '@/components/dashboard/ExpiredMembersWidget'
import { RecentTransactionsWidget } from '@/components/dashboard/RecentTransactionsWidget'
import { DashboardCharts } from '@/components/dashboard/DashboardCharts'
import { InteractiveCalendarWidget } from '@/components/dashboard/InteractiveCalendarWidget'
import { WeeklyAttendanceChart } from '@/components/dashboard/WeeklyAttendanceChart'
import { PendingDuesCard } from '@/components/dashboard/PendingDuesCard'
import { KpiCardsSkeleton, WidgetSkeleton } from '@/components/dashboard/Skeletons'
import { getLocalTodayIso } from '@/lib/dates'

function getDayBoundsIso(isoDate: string) {
    const startIso = new Date(`${isoDate}T00:00:00+05:30`).toISOString()
    const endIso = new Date(`${isoDate}T23:59:59.999+05:30`).toISOString()
    return { startIso, endIso }
}

function getMonthStartIso(isoDate: string) {
    const monthPrefix = isoDate.slice(0, 7)
    return new Date(`${monthPrefix}-01T00:00:00+05:30`).toISOString()
}

// Owner-only KPI Section (includes Monthly Revenue & Total Pending Dues)
async function OwnerKpiSection({ gymId }: { gymId: string }) {
    const supabase = await createClient()

    const todayIso = getLocalTodayIso()
    const { startIso: todayStart } = getDayBoundsIso(todayIso)
    const firstDayOfMonth = getMonthStartIso(todayIso)

    const [
        { count: activeMembersCount },
        { count: todayAttendanceCount },
        { data: monthlyPayments },
        pendingDues
    ] = await Promise.all([
        supabase.from('members').select('*', { count: 'exact', head: true }).eq('gym_id', gymId),
        supabase.from('attendance').select('*', { count: 'exact', head: true }).eq('gym_id', gymId).gte('check_in_time', todayStart),
        supabase.from('payments').select('amount_paid').eq('gym_id', gymId).gte('created_at', firstDayOfMonth),
        getPendingDues(gymId)
    ])

    const totalMonthlyRevenue = monthlyPayments?.reduce((sum, p) => sum + Number(p.amount_paid || 0), 0) || 0
    const totalPendingDues = pendingDues.reduce((sum, sub) => sum + Number(sub.due_amount || 0), 0)

    return (
        <KpiStatsCards 
            totalActive={activeMembersCount || 0} 
            totalMonthlyRevenue={totalMonthlyRevenue} 
            todayCount={todayAttendanceCount || 0} 
            totalPendingDues={totalPendingDues} 
        />
    )
}

// Trainer Floor KPI Section (Counts only - zero revenue or ledger totals)
async function TrainerKpiSection({ gymId }: { gymId: string }) {
    const supabase = await createClient()

    const todayIso = getLocalTodayIso()
    const { startIso: todayStart } = getDayBoundsIso(todayIso)

    const [
        { count: activeMembersCount },
        { count: todayAttendanceCount },
        { count: pendingDuesCount }
    ] = await Promise.all([
        supabase.from('members').select('*', { count: 'exact', head: true }).eq('gym_id', gymId),
        supabase.from('attendance').select('*', { count: 'exact', head: true }).eq('gym_id', gymId).gte('check_in_time', todayStart),
        supabase
            .from('subscriptions')
            .select('*', { count: 'exact', head: true })
            .eq('gym_id', gymId)
            .gt('due_amount', 0)
    ])
    return (
        <div className='grid grid-cols-1 sm:grid-cols-3 gap-4'>
            <div className='rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-center justify-between'>
                <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Members</p>
                    <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">{activeMembersCount || 0}</p>
                </div>
                <div className="h-10 w-10 rounded-xl bg-emerald-50 dark:bg-emerald-950 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                    <Users className="w-5 h-5" />
                </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-center justify-between">
                <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Today&apos;s Check-ins</p>
                    <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">{todayAttendanceCount || 0}</p>
                </div>
                <div className="h-10 w-10 rounded-xl bg-blue-50 dark:bg-blue-950 flex items-center justify-center text-blue-600 dark:text-blue-400">
                    <UserCheck className="w-5 h-5" />
                </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-center justify-between">
                <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Pending Due Members</p>
                    <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">{pendingDuesCount || 0}</p>
                </div>
                <div className="h-10 w-10 rounded-xl bg-amber-50 dark:bg-amber-950 flex items-center justify-center text-amber-600 dark:text-amber-400">
                    <AlertCircle className="w-5 h-5" />
                </div>
            </div>
        </div>
    )
}

// Charts Async Section (Optimized Parallel Fetch)
async function ChartsSection({ gymId, isOwner }: { gymId: string, isOwner: boolean }) {
    const USE_DUMMY_DATA = false 
    const supabase = await createClient()

    const [revenueData, weeklyAttendanceData, activeMembersRes] = await Promise.all([
        isOwner ? getMonthlyRevenueTrend(gymId, USE_DUMMY_DATA) : Promise.resolve([]),
        getWeeklyAttendanceTrend(gymId, USE_DUMMY_DATA),
        supabase.from('members').select('*', { count: 'exact', head: true }).eq('gym_id', gymId)
    ])

    const activeMembersCount = activeMembersRes.count || 0
    const lastDayItem = weeklyAttendanceData[weeklyAttendanceData.length - 1] as { total?: number; count?: number } | undefined
    const todayCount = lastDayItem?.total ?? lastDayItem?.count ?? 0
    const dynamicExpectedCount = activeMembersCount > 0 ? activeMembersCount : 10

    return (
        <div className="space-y-8">
            {isOwner && <DashboardCharts data={revenueData} />}
            
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 my-6">
                <div className="lg:col-span-5">
                    <TodayAttendanceWidget todayCount={todayCount} expectedCount={dynamicExpectedCount} />
                </div>
                <div className="lg:col-span-7">
                    <WeeklyAttendanceChart data={weeklyAttendanceData} />
                </div>
            </div>
        </div>
    )
}

// Combined subscriptions section ( avoid duplicate getMembershipPlans() query )
async function SubscriptionsAlertSection({ gymId, gymName }: { gymId: string, gymName: string }) {
    const [expiringSoon, expiredMembers, plansResult] = await Promise.all([
        getExpiringSubscriptions(gymId),
        getExpiredSubscriptions(gymId),
        getMembershipPlans()
    ])

    const activePlans = (plansResult.data || []).filter((p) => p.is_active ?? true)

    return (
        <>
            <ExpiringSubscriptionsWidget expiringSoon={expiringSoon} gymName={gymName} plans={activePlans} />
            <ExpiredMembersWidget expiredMembers={expiredMembers} gymName={gymName} plans={activePlans} />
        </>
    )
}

async function PendingDuesSection({ gymId, gymName }: { gymId: string, gymName: string }) {
    const pendingDues = await getPendingDues(gymId)
    const normalizedDues = pendingDues.map((due) => ({
        ...due,
        members: due.members
            ? { ...due.members, photo_url: due.members.photo_url ?? undefined }
            : undefined,
    }))
    return <PendingDuesCard pendingDues={normalizedDues} gymName={gymName} />
}

// Owner-only Recent Payments Section
async function RecentPaymentsSection({ gymId }: { gymId: string }) {
    const supabase = await createClient()
    const { data: recentPayments } = await supabase
        .from('payments')
        .select('*, members(full_name)')
        .eq('gym_id', gymId)
        .order('created_at', { ascending: false })
        .limit(5)

    return <RecentTransactionsWidget recentPayments={recentPayments || []} />
}

// Main Dashboard Page
export default async function DashboardPage() {
    const { user, gym, role } = await getAuthGymContext()


    if (!user) redirect('/login')
    if (!gym || !role) redirect('/access-pending')

    const isOwner = role === 'owner'

    return (
        <div className="space-y-8 max-w-7xl mx-auto p-2 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
                <div>
                    <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                        Welcome to {gym?.name || 'Gym'}! <Sparkles className="w-6 h-6 text-amber-500 fill-amber-500" />
                    </h1>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                        {isOwner 
                            ? "Here is a live snapshot of your gym's operations, revenue, and attendance today."
                            : "Manage floor check-ins, member registrations, renewals, and due clearances."}
                    </p>
                </div>

                <div className="flex items-center gap-3">
                    <Link
                        href="/dashboard/attendance/display"
                        className='border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium text-xs sm:text-sm px-4 py-2.5 rounded-lg transition-all flex items-center gap-1.5'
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
                    <OwnerKpiSection gymId={gym.id} />
                ) : (
                    <TrainerKpiSection gymId={gym.id} />
                )}
            </Suspense>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="lg:col-span-2 space-y-8">
                    <Suspense fallback={<WidgetSkeleton />}>
                        <ChartsSection gymId={gym.id} isOwner={isOwner} />
                    </Suspense>

                    <Suspense fallback={<WidgetSkeleton />}>
                        <SubscriptionsAlertSection gymId={gym.id} gymName={gym.name} />
                    </Suspense>

                    {isOwner && (
                        <Suspense fallback={<WidgetSkeleton />}>
                            <PendingDuesSection gymId={gym.id} gymName={gym.name} />
                        </Suspense>
                    )}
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