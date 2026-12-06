import { KpiCardsSkeleton, WidgetSkeleton } from '@/components/dashboard/Skeletons'

export default function Loading() {
    return (
        <div className="space-y-8 max-w-7xl mx-auto p-2 sm:p-6 animate-pulse">
            {/* Page Header + Action Buttons */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
                <div className="space-y-2">
                    <div className="h-8 bg-slate-200 dark:bg-slate-800 rounded-lg w-64 sm:w-80" />
                    <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded-md w-72 sm:w-96" />
                </div>
                <div className="flex items-center gap-3">
                    <div className="h-10 bg-slate-200 dark:bg-slate-800 rounded-lg w-28" />
                    <div className="h-10 bg-slate-200 dark:bg-slate-800 rounded-lg w-36" />
                </div>
            </div>

            {/* 4-Card KPI Row */}
            <KpiCardsSkeleton />

            {/* Main 2:1 Dashboard Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Left Column: Revenue Chart + Attendance & Footfall + Alerts/Dues */}
                <div className="lg:col-span-2 space-y-8">
                    <WidgetSkeleton />

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                        <div className="lg:col-span-5">
                            <WidgetSkeleton />
                        </div>
                        <div className="lg:col-span-7">
                            <WidgetSkeleton />
                        </div>
                    </div>

                    <WidgetSkeleton />
                </div>

                {/* Right Column: Daily Operations Calendar + Recent Transactions */}
                <div className="space-y-8">
                    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-5">
                        <div className="h-5 bg-slate-200 dark:bg-slate-800 rounded w-44" />
                        <div className="h-64 bg-slate-200 dark:bg-slate-800 rounded-xl w-full" />
                        <div className="h-14 bg-slate-200 dark:bg-slate-800 rounded-xl w-full" />
                        <div className="space-y-2">
                            <div className="h-3 bg-slate-200 dark:bg-slate-800 rounded w-28" />
                            <div className="h-9 bg-slate-200 dark:bg-slate-800 rounded-lg w-full" />
                            <div className="h-9 bg-slate-200 dark:bg-slate-800 rounded-lg w-full" />
                        </div>
                    </div>

                    <WidgetSkeleton />
                </div>
            </div>
        </div>
    )
}