export default function StaffLoading() {
    return (
        <div className="p-4 sm:p-6 space-y-6 max-w-7xl mx-auto animate-pulse">
            {/* Page Title & Subtitle */}
            <div className="space-y-2">
                <div className="h-8 bg-slate-200 dark:bg-slate-800 rounded-lg w-52" />
                <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded-md w-80 sm:w-105" />
            </div>

            {/* 3-Column Grid: Add New Trainer Form (1 col) + Gym Staff Cards (2 cols) */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Left: Add New Trainer Card */}
                <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm h-fit space-y-4">
                    <div className="h-5 bg-slate-200 dark:bg-slate-800 rounded w-36" />

                    {Array.from({ length: 5 }).map((_, idx) => (
                        <div key={idx} className="space-y-1.5">
                            <div className="h-3.5 bg-slate-200 dark:bg-slate-800 rounded w-24" />
                            <div className="h-10 bg-slate-200 dark:bg-slate-800 rounded-lg w-full" />
                        </div>
                    ))}

                    <div className="h-10 bg-slate-200 dark:bg-slate-800 rounded-lg w-full mt-2" />
                </div>

                {/* Right: Gym Staff Cards */}
                <div className="lg:col-span-2 space-y-4">
                    <div className="h-5 bg-slate-200 dark:bg-slate-800 rounded w-28" />

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {[0, 1].map((cardIdx) => (
                            <div
                                key={cardIdx}
                                className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4"
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <div className="space-y-2">
                                        <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-32" />
                                        <div className="h-5 bg-slate-200 dark:bg-slate-800 rounded-md w-16" />
                                    </div>
                                    <div className="h-5 bg-slate-200 dark:bg-slate-800 rounded-full w-14" />
                                </div>

                                <div className="space-y-2">
                                    <div className="h-3.5 bg-slate-200 dark:bg-slate-800 rounded w-48" />
                                    <div className="h-3.5 bg-slate-200 dark:bg-slate-800 rounded w-28" />
                                    <div className="h-3.5 bg-slate-200 dark:bg-slate-800 rounded w-36" />
                                    <div className="h-3 bg-slate-200 dark:bg-slate-800 rounded w-32 pt-1" />
                                </div>

                                <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                                    <div className="flex items-center gap-2">
                                        <div className="h-8 bg-slate-200 dark:bg-slate-800 rounded-lg w-24" />
                                        <div className="h-8 bg-slate-200 dark:bg-slate-800 rounded-lg w-28" />
                                    </div>
                                    <div className="h-8 bg-slate-200 dark:bg-slate-800 rounded-lg w-20" />
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    )
}