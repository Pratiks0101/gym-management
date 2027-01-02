'use client'

import { useMemo, useState, useTransition } from 'react'
import {
    createExpense,
    deleteExpense,
    updateExpense,
    type ExpenseLogItem,
    type ExpenseMutationInput,
} from '@/app/actions/expenses'
import {
    calculateCombinedPnl,
    EXPENSE_CATEGORIES,
    EXPENSE_PAYMENT_METHODS,
    isExpenseInIstRange,
    type CustomDateRange,
    type ExpenseCategory,
    type ExpensePaymentMethod,
    type PnlPaymentInput,
} from '@/lib/pnl'
import type { PaymentTimeRange } from '@/lib/payment-date-filter'
import { formatIsoToDDMMYYYY } from '@/lib/dates'
import { exportExpensesCsv, exportExpensesPdf } from '@/lib/expenses-export'

type ExpensesClientProps = {
    gymId: string
    gymName: string
    todayIst: string
    initialExpenses: ExpenseLogItem[]
    initialExpensesError: string | null
    initialPayments: PnlPaymentInput[]
    initialPaymentsError: string | null
}

type FormState = {
    amount: string
    category: ExpenseCategory
    payment_method: ExpensePaymentMethod
    expense_date: string // YYYY-MM-DD
    vendor_name: string
    notes: string
}

const TIME_RANGES: Array<{ value: PaymentTimeRange; label: string }> = [
    { value: 'today', label: 'Today' },
    { value: 'week', label: 'This Week' },
    { value: 'month', label: 'This Month' },
    { value: 'all', label: 'All Time' },
    { value: 'custom', label: 'Custom' },
]

function formatInr(amount: number): string {
    return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 2,
    }).format(amount)
}

function makeEmptyForm(todayIst: string): FormState {
    return {
        amount: '',
        category: 'rent',
        payment_method: 'upi',
        expense_date: todayIst,
        vendor_name: '',
        notes: '',
    }
}

export function ExpensesClient({
    gymName,
    todayIst,
    initialExpenses,
    initialExpensesError,
    initialPayments,
    initialPaymentsError,
}: ExpensesClientProps) {
    const [expenses, setExpenses] = useState<ExpenseLogItem[]>(initialExpenses)
    const [timeRange, setTimeRange] = useState<PaymentTimeRange>('month')
    const [customRange, setCustomRange] = useState<CustomDateRange>({
        fromDate: todayIst,
        toDate: todayIst,
    })
    const [categoryFilter, setCategoryFilter] = useState<string>('all')

    const [editingId, setEditingId] = useState<string | null>(null)
    const [form, setForm] = useState<FormState>(() => makeEmptyForm(todayIst))
    const [bannerError, setBannerError] = useState<string | null>(initialExpensesError)
    const [bannerSuccess, setBannerSuccess] = useState<string | null>(null)
    const [isPending, startTransition] = useTransition()

    const pnl = useMemo(
        () =>
            calculateCombinedPnl({
                payments: initialPayments,
                expenses,
                timeRange,
                todayIstIso: todayIst,
                customRange,
            }),
        [initialPayments, expenses, timeRange, todayIst, customRange]
    )

    const visibleExpenses = useMemo(() => {
        return expenses.filter((item) => {
            if (categoryFilter !== 'all' && item.category !== categoryFilter) return false
            return isExpenseInIstRange(item.expense_date, timeRange, todayIst, customRange)
        })
    }, [expenses, categoryFilter, timeRange, todayIst, customRange])

    function startEdit(item: ExpenseLogItem) {
        setBannerError(null)
        setBannerSuccess(null)
        setEditingId(item.id)
        setForm({
            amount: String(item.amount),
            category: item.category,
            payment_method: item.payment_method,
            expense_date: item.expense_date,
            vendor_name: item.vendor_name ?? '',
            notes: item.notes ?? '',
        })
    }

    function cancelEdit() {
        setEditingId(null)
        setForm(makeEmptyForm(todayIst))
    }

    function handleSubmit(e: React.FormEvent) {
        e.preventDefault()
        setBannerError(null)
        setBannerSuccess(null)

        const payload: ExpenseMutationInput = {
            amount: form.amount,
            category: form.category,
            payment_method: form.payment_method,
            expense_date: form.expense_date,
            vendor_name: form.vendor_name || null,
            notes: form.notes || null,
        }

        startTransition(async () => {
            if (editingId) {
                const res = await updateExpense(editingId, payload)
                if (res.error || !res.data) {
                    setBannerError(res.error || 'Could not update expense.')
                    return
                }
                setExpenses((prev) => prev.map((row) => (row.id === editingId ? res.data! : row)))
                setBannerSuccess('Expense updated.')
                cancelEdit()
            } else {
                const res = await createExpense(payload)
                if (res.error || !res.data) {
                    setBannerError(res.error || 'Could not add expense.')
                    return
                }
                setExpenses((prev) => [res.data!, ...prev])
                setBannerSuccess('Expense added.')
                setForm(makeEmptyForm(todayIst))
            }
        })
    }

    function handleDelete(id: string) {
        setBannerError(null)
        setBannerSuccess(null)

        startTransition(async () => {
            const res = await deleteExpense(id)
            if (res.error) {
                setBannerError(res.error)
                return
            }
            setExpenses((prev) => prev.filter((row) => row.id !== id))
            if (editingId === id) cancelEdit()
            setBannerSuccess('Expense deleted.')
        })
    }

    function handleExportCsv() {
        setBannerError(null)
        exportExpensesCsv({
            gymName,
            todayIst,
            timeRange,
            customRange,
            categoryFilter,
            pnl,
            expenses: visibleExpenses,
        })
    }

    function handleExportPdf() {
        setBannerError(null)
        const res = exportExpensesPdf({
            gymName,
            todayIst,
            timeRange,
            customRange,
            categoryFilter,
            pnl,
            expenses: visibleExpenses,
        })
        if (!res.ok && res.error) {
            setBannerError(res.error)
        }
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-semibold">Expenses &amp; P&amp;L</h1>
                    <p className="text-sm text-muted-foreground">
                        {gymName} · Owner-only ledger (IST calendar dates)
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {TIME_RANGES.map((r) => (
                        <button
                            key={r.value}
                            type="button"
                            onClick={() => setTimeRange(r.value)}
                            className={`rounded-md border px-3 py-1.5 text-sm ${
                                timeRange === r.value ? 'bg-foreground text-background' : 'bg-background'
                            }`}
                        >
                            {r.label}
                        </button>
                    ))}
                </div>
            </div>

            {timeRange === 'custom' && (
                <div className="flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm">
                    <label className="flex items-center gap-2">
                        From
                        <input
                            type="date"
                            value={customRange.fromDate}
                            onChange={(e) => setCustomRange((prev) => ({ ...prev, fromDate: e.target.value }))}
                            className="rounded border px-2 py-1"
                        />
                    </label>
                    <label className="flex items-center gap-2">
                        To
                        <input
                            type="date"
                            value={customRange.toDate}
                            onChange={(e) => setCustomRange((prev) => ({ ...prev, toDate: e.target.value }))}
                            className="rounded border px-2 py-1"
                        />
                    </label>
                </div>
            )}

            {initialPaymentsError && (
                <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                    Revenue data warning: {initialPaymentsError}
                </div>
            )}
            {bannerError && (
                <div className="rounded-md border border-red-500/40 bg-red-500/10 p-3 text-sm">
                    {bannerError}
                </div>
            )}
            {bannerSuccess && (
                <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm">
                    {bannerSuccess}
                </div>
            )}

            {/* Combined P&L Summary */}
            <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-lg border p-4">
                    <div className="text-xs text-muted-foreground">Collections (Revenue)</div>
                    <div className="mt-1 text-xl font-semibold">{formatInr(pnl.revenueTotal)}</div>
                    <div className="mt-1 text-xs text-muted-foreground">{pnl.paymentCount} payments</div>
                </div>
                <div className="rounded-lg border p-4">
                    <div className="text-xs text-muted-foreground">Total Expenses</div>
                    <div className="mt-1 text-xl font-semibold">{formatInr(pnl.expenseTotal)}</div>
                    <div className="mt-1 text-xs text-muted-foreground">{pnl.expenseCount} entries</div>
                </div>
                <div className="rounded-lg border p-4">
                    <div className="text-xs text-muted-foreground">Net P&amp;L</div>
                    <div
                        className={`mt-1 text-xl font-semibold ${
                            pnl.netProfit >= 0 ? 'text-emerald-600' : 'text-red-600'
                        }`}
                    >
                        {formatInr(pnl.netProfit)}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                        {pnl.netProfit >= 0 ? 'Net Profit' : 'Net Loss'}
                    </div>
                </div>
            </div>

            {/* Add / Edit Expense Form */}
            <form onSubmit={handleSubmit} className="grid gap-3 rounded-lg border p-4 sm:grid-cols-3">
                <div className="flex items-center justify-between sm:col-span-3">
                    <h2 className="font-medium">{editingId ? 'Edit Expense' : 'Add Expense'}</h2>
                    {editingId && (
                        <button type="button" onClick={cancelEdit} className="text-xs underline">
                            Cancel edit
                        </button>
                    )}
                </div>

                <label className="text-sm">
                    Amount (INR)
                    <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={form.amount}
                        onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))}
                        className="mt-1 w-full rounded border px-3 py-2"
                        placeholder="5000"
                    />
                </label>

                <label className="text-sm">
                    Category
                    <select
                        value={form.category}
                        onChange={(e) => setForm((p) => ({ ...p, category: e.target.value as ExpenseCategory }))}
                        className="mt-1 w-full rounded border px-3 py-2"
                    >
                        {EXPENSE_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                                {c.replace('_', ' ')}
                            </option>
                        ))}
                    </select>
                </label>

                <label className="text-sm">
                    Payment Method
                    <select
                        value={form.payment_method}
                        onChange={(e) =>
                            setForm((p) => ({ ...p, payment_method: e.target.value as ExpensePaymentMethod }))
                        }
                        className="mt-1 w-full rounded border px-3 py-2"
                    >
                        {EXPENSE_PAYMENT_METHODS.map((m) => (
                            <option key={m} value={m}>
                                {m.replace('_', ' ')}
                            </option>
                        ))}
                    </select>
                </label>

                <label className="text-sm">
                    Expense Date (IST)
                    <input
                        type="date"
                        required
                        value={form.expense_date}
                        onChange={(e) => setForm((p) => ({ ...p, expense_date: e.target.value }))}
                        className="mt-1 w-full rounded border px-3 py-2"
                    />
                </label>

                <label className="text-sm">
                    Vendor Name
                    <input
                        type="text"
                        value={form.vendor_name}
                        onChange={(e) => setForm((p) => ({ ...p, vendor_name: e.target.value }))}
                        className="mt-1 w-full rounded border px-3 py-2"
                        placeholder="Electricity Board / Landlord"
                    />
                </label>

                <label className="text-sm">
                    Notes
                    <input
                        type="text"
                        value={form.notes}
                        onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                        className="mt-1 w-full rounded border px-3 py-2"
                        placeholder="Optional note"
                    />
                </label>

                <div className="sm:col-span-3">
                    <button
                        type="submit"
                        disabled={isPending}
                        className="rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-50"
                    >
                        {isPending ? 'Saving...' : editingId ? 'Update Expense' : 'Save Expense'}
                    </button>
                </div>
            </form>

            {/* Expenses Ledger */}
            <div className="rounded-lg border">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b p-3">
                    <span className="text-sm font-medium">Ledger ({visibleExpenses.length})</span>
                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={handleExportCsv}
                            className="rounded border px-2.5 py-1 text-xs font-medium hover:bg-muted"
                        >
                            Export CSV
                        </button>
                        <button
                            type="button"
                            onClick={handleExportPdf}
                            className="rounded border px-2.5 py-1 text-xs font-medium hover:bg-muted"
                        >
                            Export PDF
                        </button>
                        <select
                            value={categoryFilter}
                            onChange={(e) => setCategoryFilter(e.target.value)}
                            className="rounded border px-2 py-1 text-sm"
                        >
                            <option value="all">All categories</option>
                            {EXPENSE_CATEGORIES.map((c) => (
                                <option key={c} value={c}>
                                    {c.replace('_', ' ')}
                                </option>
                            ))}
                        </select>
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                        <thead className="border-b text-xs text-muted-foreground">
                            <tr>
                                <th className="p-3">Date</th>
                                <th className="p-3">Category</th>
                                <th className="p-3">Vendor</th>
                                <th className="p-3">Method</th>
                                <th className="p-3 text-right">Amount</th>
                                <th className="p-3 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {visibleExpenses.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="p-6 text-center text-muted-foreground">
                                        No expenses recorded for this selection.
                                    </td>
                                </tr>
                            ) : (
                                visibleExpenses.map((row) => (
                                    <tr key={row.id} className="border-b last:border-b-0">
                                        <td className="p-3 whitespace-nowrap">
                                            {formatIsoToDDMMYYYY(row.expense_date)}
                                        </td>
                                        <td className="p-3 capitalize">{row.category.replace('_', ' ')}</td>
                                        <td className="p-3">
                                            <div>{row.vendor_name || '—'}</div>
                                            {row.notes && (
                                                <div className="text-xs text-muted-foreground">{row.notes}</div>
                                            )}
                                        </td>
                                        <td className="p-3 uppercase text-xs">{row.payment_method}</td>
                                        <td className="p-3 text-right font-medium">{formatInr(row.amount)}</td>
                                        <td className="p-3 text-right whitespace-nowrap space-x-2">
                                            <button
                                                type="button"
                                                onClick={() => startEdit(row)}
                                                disabled={isPending}
                                                className="rounded border px-2 py-1 text-xs"
                                            >
                                                Edit
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleDelete(row.id)}
                                                disabled={isPending}
                                                className="rounded border border-red-500/40 px-2 py-1 text-xs text-red-600"
                                            >
                                                Delete
                                            </button>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    )
}