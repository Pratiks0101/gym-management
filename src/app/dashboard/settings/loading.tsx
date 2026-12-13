export default function DashboardSettingsLoading() {
    return (
        <div
            role="status"
            aria-label="Loading settings"
            className="p-5 sm:p-6 space-y-6 max-w-4xl mx-auto animate-pulse"
        >
            {/* Page Header Skeleton */}
            <div className="space-y-2">
                <div className="h-8 w-36 rounded-xl bg-slate-200 dark:bg-slate-800" />
                <div className="h-4 w-72 rounded-lg bg-slate-200/80 dark:bg-slate-800/80" />
            </div>

            {/* Gym Profile Card Skeleton */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-5">
                <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-slate-200 dark:bg-slate-800 shrink-0" />
                        <div className="space-y-1.5">
                            <div className="h-4 w-28 rounded bg-slate-200 dark:bg-slate-800" />
                            <div className="h-3 w-56 rounded bg-slate-200/80 dark:bg-slate-800/80" />
                        </div>
                    </div>
                    <div className="h-6 w-24 rounded-full bg-slate-200 dark:bg-slate-800" />
                </div>

                {/* Gym Name & Contact Phone */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                        <div className="h-3.5 w-20 rounded bg-slate-200 dark:bg-slate-800" />
                        <div className="h-10 w-full rounded-xl bg-slate-200/80 dark:bg-slate-800/80" />
                    </div>
                    <div className="space-y-2">
                        <div className="h-3.5 w-24 rounded bg-slate-200 dark:bg-slate-800" />
                        <div className="h-10 w-full rounded-xl bg-slate-200/80 dark:bg-slate-800/80" />
                    </div>
                </div>

                {/* Gym Branding Previews & Action Buttons */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-4">
                    <div className="space-y-1.5">
                        <div className="h-3.5 w-28 rounded bg-slate-200 dark:bg-slate-800" />
                        <div className="h-3 w-60 rounded bg-slate-200/80 dark:bg-slate-800/80" />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 flex items-center gap-3">
                            <div className="w-12 h-12 rounded-xl bg-slate-200 dark:bg-slate-800 shrink-0" />
                            <div className="space-y-1.5 flex-1">
                                <div className="h-3.5 w-20 rounded bg-slate-200 dark:bg-slate-800" />
                                <div className="h-3 w-16 rounded bg-slate-200/80 dark:bg-slate-800/80" />
                            </div>
                        </div>

                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 flex items-center gap-3">
                            <div className="w-24 h-12 rounded-xl bg-slate-200 dark:bg-slate-800 shrink-0" />
                            <div className="space-y-1.5 flex-1">
                                <div className="h-3.5 w-24 rounded bg-slate-200 dark:bg-slate-800" />
                                <div className="h-3 w-16 rounded bg-slate-200/80 dark:bg-slate-800/80" />
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                        <div className="h-8 w-28 rounded-lg bg-slate-200 dark:bg-slate-800" />
                        <div className="h-8 w-28 rounded-lg bg-slate-200 dark:bg-slate-800" />
                        <div className="h-8 w-32 rounded-lg bg-slate-200 dark:bg-slate-800" />
                    </div>
                </div>

                <div className="pt-2 flex justify-end">
                    <div className="h-9 w-36 rounded-xl bg-slate-200 dark:bg-slate-800" />
                </div>
            </section>

            {/* Account & Security Card Skeleton */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-6">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-slate-200 dark:bg-slate-800 shrink-0" />
                    <div className="space-y-1.5">
                        <div className="h-4 w-36 rounded bg-slate-200 dark:bg-slate-800" />
                        <div className="h-3 w-56 rounded bg-slate-200/80 dark:bg-slate-800/80" />
                    </div>
                </div>

                <div className="space-y-3 pb-6 border-b border-slate-100 dark:border-slate-800">
                    <div className="h-3.5 w-24 rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="flex flex-col sm:flex-row gap-3">
                        <div className="h-10 flex-1 rounded-xl bg-slate-200/80 dark:bg-slate-800/80" />
                        <div className="h-10 w-32 rounded-xl bg-slate-200 dark:bg-slate-800" />
                    </div>
                </div>

                <div className="space-y-3">
                    <div className="h-3.5 w-32 rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="h-10 w-full rounded-xl bg-slate-200/80 dark:bg-slate-800/80" />
                        <div className="h-10 w-full rounded-xl bg-slate-200/80 dark:bg-slate-800/80" />
                    </div>
                    <div className="pt-1 flex justify-end">
                        <div className="h-9 w-36 rounded-xl bg-slate-200 dark:bg-slate-800" />
                    </div>
                </div>
            </section>

            {/* Shortcut Cards Skeleton */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-slate-200 dark:bg-slate-800 shrink-0" />
                    <div className="space-y-1.5 flex-1">
                        <div className="h-4 w-32 rounded bg-slate-200 dark:bg-slate-800" />
                        <div className="h-3 w-48 rounded bg-slate-200/80 dark:bg-slate-800/80" />
                    </div>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-slate-200 dark:bg-slate-800 shrink-0" />
                    <div className="space-y-1.5 flex-1">
                        <div className="h-4 w-32 rounded bg-slate-200 dark:bg-slate-800" />
                        <div className="h-3 w-48 rounded bg-slate-200/80 dark:bg-slate-800/80" />
                    </div>
                </div>
            </div>
        </div>
    )
}