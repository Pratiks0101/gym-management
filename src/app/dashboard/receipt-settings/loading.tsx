export default function ReceiptSettingsLoading() {
    return (
        <div className="space-y-6 animate-pulse">
            {/* Page Header */}
            <div className="space-y-2">
                <div className="h-7 w-44 rounded-lg bg-slate-200 dark:bg-slate-800" />
                <div className="h-4 w-80 max-w-full rounded bg-slate-200/80 dark:bg-slate-800/80" />
            </div>

            {/* Status Banner ("Digital Receipt Active") */}
            <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <div className="flex items-center gap-3">
                    <div className="h-8 w-8 rounded-lg bg-slate-200 dark:bg-slate-800 shrink-0" />
                    <div className="space-y-1.5">
                        <div className="h-4 w-36 rounded bg-slate-200 dark:bg-slate-800" />
                        <div className="h-3 w-72 max-w-full rounded bg-slate-200/80 dark:bg-slate-800/80" />
                    </div>
                </div>
                <div className="h-6 w-16 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
            </div>

            {/* Main 2-Column Content: Receipt Details Form + Live Receipt Preview */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left: Receipt Details Card */}
                <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
                    <div className="space-y-1.5">
                        <div className="h-5 w-32 rounded bg-slate-200 dark:bg-slate-800" />
                        <div className="h-3.5 w-64 rounded bg-slate-200/80 dark:bg-slate-800/80" />
                    </div>

                    {/* Gym Name */}
                    <div className="space-y-2">
                        <div className="h-3.5 w-24 rounded bg-slate-200 dark:bg-slate-800" />
                        <div className="h-10 w-full rounded-lg bg-slate-200/70 dark:bg-slate-800/70" />
                    </div>

                    {/* Phone Number & Receipt Number Prefix */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <div className="h-3.5 w-28 rounded bg-slate-200 dark:bg-slate-800" />
                            <div className="h-10 w-full rounded-lg bg-slate-200/70 dark:bg-slate-800/70" />
                        </div>
                        <div className="space-y-2">
                            <div className="h-3.5 w-36 rounded bg-slate-200 dark:bg-slate-800" />
                            <div className="h-10 w-full rounded-lg bg-slate-200/70 dark:bg-slate-800/70" />
                        </div>
                    </div>

                    {/* GST Number */}
                    <div className="space-y-2">
                        <div className="h-3.5 w-40 rounded bg-slate-200 dark:bg-slate-800" />
                        <div className="h-10 w-full rounded-lg bg-slate-200/70 dark:bg-slate-800/70" />
                    </div>

                    {/* Gym Address */}
                    <div className="space-y-2">
                        <div className="h-3.5 w-28 rounded bg-slate-200 dark:bg-slate-800" />
                        <div className="h-24 w-full rounded-lg bg-slate-200/70 dark:bg-slate-800/70" />
                    </div>

                    {/* Show Gym Logo Toggle Row */}
                    <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5">
                        <div className="space-y-1.5">
                            <div className="h-4 w-40 rounded bg-slate-200 dark:bg-slate-800" />
                            <div className="h-3 w-56 rounded bg-slate-200/80 dark:bg-slate-800/80" />
                        </div>
                        <div className="h-8 w-20 rounded-lg bg-slate-200 dark:bg-slate-800 shrink-0" />
                    </div>

                    {/* Footer Note */}
                    <div className="space-y-2">
                        <div className="h-3.5 w-44 rounded bg-slate-200 dark:bg-slate-800" />
                        <div className="h-14 w-full rounded-lg bg-slate-200/70 dark:bg-slate-800/70" />
                    </div>

                    {/* Save Button */}
                    <div className="flex justify-end pt-2">
                        <div className="h-10 w-40 rounded-xl bg-slate-200 dark:bg-slate-800" />
                    </div>
                </div>

                {/* Right: Live Receipt Preview Card */}
                <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                    <div className="flex items-center justify-between">
                        <div className="h-3.5 w-36 rounded bg-slate-200 dark:bg-slate-800" />
                        <div className="h-6 w-24 rounded-md bg-slate-200/80 dark:bg-slate-800/80" />
                    </div>

                    {/* Receipt Paper Skeleton */}
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-4">
                        <div className="flex items-start justify-between gap-4">
                            <div className="space-y-2">
                                <div className="h-4 w-20 rounded bg-slate-200 dark:bg-slate-800" />
                                <div className="h-10 w-14 rounded bg-slate-200/80 dark:bg-slate-800/80" />
                            </div>
                            <div className="space-y-1.5 text-right">
                                <div className="h-4 w-32 ml-auto rounded bg-slate-200 dark:bg-slate-800" />
                                <div className="h-3 w-40 ml-auto rounded bg-slate-200/70 dark:bg-slate-800/70" />
                                <div className="h-3 w-24 ml-auto rounded bg-slate-200/70 dark:bg-slate-800/70" />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200/80 dark:border-slate-800">
                            <div className="space-y-2">
                                <div className="h-6 w-full rounded bg-slate-200/70 dark:bg-slate-800/70" />
                                <div className="h-6 w-full rounded bg-slate-200/70 dark:bg-slate-800/70" />
                            </div>
                            <div className="space-y-2">
                                <div className="h-6 w-full rounded bg-slate-200/70 dark:bg-slate-800/70" />
                                <div className="h-6 w-full rounded bg-slate-200/70 dark:bg-slate-800/70" />
                            </div>
                        </div>

                        <div className="h-24 w-full rounded-lg bg-slate-200/70 dark:bg-slate-800/70" />

                        <div className="grid grid-cols-2 gap-3">
                            <div className="h-14 w-full rounded-lg bg-slate-200/70 dark:bg-slate-800/70" />
                            <div className="h-14 w-full rounded-lg bg-slate-200/70 dark:bg-slate-800/70" />
                        </div>

                        <div className="h-8 w-full rounded-md bg-slate-200/80 dark:bg-slate-800/80" />
                    </div>
                </div>
            </div>
        </div>
    )
}