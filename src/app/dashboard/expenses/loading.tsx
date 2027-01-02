export default function ExpensesLoading() {
    return (
        <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6" aria-busy="true">
            {/* Header + Filter Pills */}
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-2">
                    <div className="h-8 w-44 animate-pulse rounded-md bg-slate-800/80" />
                    <div className="h-4 w-72 animate-pulse rounded-md bg-slate-800/60" />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <div className="h-9 w-16 animate-pulse rounded-lg bg-slate-800/70" />
                    <div className="h-9 w-24 animate-pulse rounded-lg bg-slate-800/70" />
                    <div className="h-9 w-24 animate-pulse rounded-lg bg-slate-800/70" />
                    <div className="h-9 w-20 animate-pulse rounded-lg bg-slate-800/70" />
                    <div className="h-9 w-20 animate-pulse rounded-lg bg-slate-800/70" />
                </div>
            </div>

            {/* KPI Summary Cards */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {[0, 1, 2].map((idx) => (
                    <div
                        key={idx}
                        className="space-y-2.5 rounded-xl border border-slate-800/80 bg-slate-950/60 p-5"
                    >
                        <div className="h-3.5 w-32 animate-pulse rounded bg-slate-800/70" />
                        <div className="h-7 w-36 animate-pulse rounded bg-slate-800/80" />
                        <div className="h-3 w-20 animate-pulse rounded bg-slate-800/60" />
                    </div>
                ))}
            </div>

            {/* Add Expense Form Card */}
            <div className="space-y-4 rounded-xl border border-slate-800/80 bg-slate-950/60 p-6">
                <div className="h-5 w-28 animate-pulse rounded bg-slate-800/80" />
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    {[0, 1, 2].map((col) => (
                        <div key={col} className="space-y-2">
                            <div className="h-3.5 w-24 animate-pulse rounded bg-slate-800/60" />
                            <div className="h-10 w-full animate-pulse rounded-md bg-slate-800/70" />
                        </div>
                    ))}
                </div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    {[0, 1, 2].map((col) => (
                        <div key={col} className="space-y-2">
                            <div className="h-3.5 w-24 animate-pulse rounded bg-slate-800/60" />
                            <div className="h-10 w-full animate-pulse rounded-md bg-slate-800/70" />
                        </div>
                    ))}
                </div>
                <div className="h-10 w-32 animate-pulse rounded-md bg-slate-800/80" />
            </div>

            {/* Ledger Table Card */}
            <div className="space-y-3 rounded-xl border border-slate-800/80 bg-slate-950/60 p-6">
                <div className="flex items-center justify-between pb-2">
                    <div className="h-5 w-24 animate-pulse rounded bg-slate-800/80" />
                    <div className="h-9 w-36 animate-pulse rounded-md bg-slate-800/70" />
                </div>
                {[0, 1, 2, 3].map((row) => (
                    <div
                        key={row}
                        className="grid grid-cols-7 items-center gap-4 border-t border-slate-800/60 py-3"
                    >
                        <div className="h-4 w-20 animate-pulse rounded bg-slate-800/70" />
                        <div className="h-4 w-16 animate-pulse rounded bg-slate-800/60" />
                        <div className="h-4 w-28 animate-pulse rounded bg-slate-800/60" />
                        <div className="h-4 w-12 animate-pulse rounded bg-slate-800/60" />
                        <div className="h-4 w-20 animate-pulse rounded bg-slate-800/70" />
                        <div className="ml-auto h-7 w-12 animate-pulse rounded-md bg-slate-800/70" />
                        <div className="h-7 w-14 animate-pulse rounded-md bg-slate-800/70" />
                    </div>
                ))}
            </div>
        </div>
    )
}