import {
    isPaymentInDateRange,
    type PaymentTimeRange,
    } from '@/lib/payment-date-filter'

    export type CustomDateRange = {
    fromDate: string
    toDate: string
    }

    export const EXPENSE_CATEGORIES = [
    'rent',
    'salary',
    'electricity',
    'maintenance',
    'equipment',
    'marketing',
    'software',
    'misc',
    ] as const

    export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]

    export const EXPENSE_PAYMENT_METHODS = [
    'upi',
    'cash',
    'card',
    'bank_transfer',
    ] as const

    export type ExpensePaymentMethod = (typeof EXPENSE_PAYMENT_METHODS)[number]

    export type PnlPaymentInput = {
    amount_paid: number | string | null | undefined
    payment_method?: string | null
    created_at: string
    }

    export type PnlExpenseInput = {
    amount: number | string | null | undefined
    category?: string | null
    payment_method?: string | null
    expense_date: string // IST calendar date: YYYY-MM-DD
    }

    export type PnlSummary = {
    revenueTotal: number
    expenseTotal: number
    netProfit: number
    revenueByMethod: Record<string, number>
    expenseByMethod: Record<string, number>
    expenseByCategory: Record<string, number>
    paymentCount: number
    expenseCount: number
    }

    const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

    function toFiniteAmount(value: number | string | null | undefined): number {
    const num = typeof value === 'number' ? value : Number(value ?? 0)
    return Number.isFinite(num) ? num : 0
    }

    export function isExpenseInIstRange(
        expenseDateIso: string,
        timeRange: PaymentTimeRange,
        todayIstIso: string,
        customRange: CustomDateRange
        ): boolean {
        if (timeRange === 'all') return true
        if (!ISO_DATE_RE.test(expenseDateIso)) return false

        // Anchor YYYY-MM-DD IST calendar dates at IST noon so DST/UTC shifts never drift.
        const istAnchoredIso = `${expenseDateIso}T12:00:00+05:30`
        return isPaymentInDateRange(istAnchoredIso, timeRange, todayIstIso, customRange)
    }

    function addToBucket(bucket: Record<string, number>, key: string | null | undefined, amount: number) {
    const normalizedKey = (key || 'other').toLowerCase()
    bucket[normalizedKey] = (bucket[normalizedKey] ?? 0) + amount
    }

    export function calculateCombinedPnl(params: {
    payments: readonly PnlPaymentInput[]
    expenses: readonly PnlExpenseInput[]
    timeRange: PaymentTimeRange
    todayIstIso: string
    customRange?: CustomDateRange
    }): PnlSummary {
    const customRange = params.customRange ?? { fromDate: '', toDate: '' }

    const filteredPayments = params.payments.filter((p) =>
        isPaymentInDateRange(p.created_at, params.timeRange, params.todayIstIso, customRange)
    )

    const filteredExpenses = params.expenses.filter((e) =>
        isExpenseInIstRange(e.expense_date, params.timeRange, params.todayIstIso, customRange)
    )

    const revenueByMethod: Record<string, number> = {}
    const expenseByMethod: Record<string, number> = {}
    const expenseByCategory: Record<string, number> = {}

    let revenueTotal = 0
    for (const p of filteredPayments) {
        const amt = toFiniteAmount(p.amount_paid)
        revenueTotal += amt
        addToBucket(revenueByMethod, p.payment_method, amt)
    }

    let expenseTotal = 0
    for (const e of filteredExpenses) {
        const amt = toFiniteAmount(e.amount)
        expenseTotal += amt
        addToBucket(expenseByMethod, e.payment_method, amt)
        addToBucket(expenseByCategory, e.category, amt)
    }

    return {
        revenueTotal,
        expenseTotal,
        netProfit: revenueTotal - expenseTotal,
        revenueByMethod,
        expenseByMethod,
        expenseByCategory,
        paymentCount: filteredPayments.length,
        expenseCount: filteredExpenses.length,
    }
}