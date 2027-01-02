import { toCsv, type CsvCell } from './csv'
import { formatIsoToDDMMYYYY } from './dates'
import type { ExpenseLogItem } from '../app/actions/expenses'
import type { CustomDateRange } from './pnl'
import type { PaymentTimeRange } from './payment-date-filter'

export type ExpensesPnlSummary = {
    revenueTotal: number
    expenseTotal: number
    netProfit: number
    paymentCount: number
    expenseCount: number
}

export type ExportExpensesParams = {
    gymName: string
    todayIst: string
    timeRange: PaymentTimeRange
    customRange: CustomDateRange
    categoryFilter: string
    pnl: ExpensesPnlSummary
    expenses: ExpenseLogItem[]
}

function buildRangeLabel(timeRange: PaymentTimeRange, customRange: CustomDateRange): string {
    if (timeRange === 'custom') {
        return `Custom (${formatIsoToDDMMYYYY(customRange.fromDate)} to ${formatIsoToDDMMYYYY(customRange.toDate)})`
    }
    const labels: Record<PaymentTimeRange, string> = {
        today: 'Today',
        week: 'This Week',
        month: 'This Month',
        all: 'All Time',
        custom: 'Custom',
    }
    return labels[timeRange]
}

function buildFileSlug(timeRange: PaymentTimeRange, customRange: CustomDateRange, todayIst: string): string {
    if (timeRange === 'custom') {
        return `gymchakra-pnl-custom-${customRange.fromDate}-to-${customRange.toDate}`
    }
    return `gymchakra-pnl-${timeRange}-${todayIst}`
}

function formatAmount(amount: number): string {
    return new Intl.NumberFormat('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(amount)
}

function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
}

export function exportExpensesCsv(params: ExportExpensesParams): void {
    const { gymName, todayIst, timeRange, customRange, categoryFilter, pnl, expenses } = params
    const rangeLabel = buildRangeLabel(timeRange, customRange)

    const rows: CsvCell[][] = [
        ['Gym', gymName],
        ['Period (IST)', rangeLabel],
        ['Category Filter', categoryFilter === 'all' ? 'All categories' : categoryFilter],
        ['Generated On (IST)', formatIsoToDDMMYYYY(todayIst)],
        [],
        ['Metric', 'Count / Notes', 'Amount (INR)'],
        ['Collections (Revenue)', `${pnl.paymentCount} payments`, pnl.revenueTotal.toFixed(2)],
        ['Total Expenses', `${pnl.expenseCount} entries`, pnl.expenseTotal.toFixed(2)],
        ['Net P&L', pnl.netProfit >= 0 ? 'Net Profit' : 'Net Loss', pnl.netProfit.toFixed(2)],
        [],
        ['Date (IST)', 'Category', 'Vendor', 'Method', 'Notes', 'Amount (INR)'],
        ...expenses.map((row): CsvCell[] => [
            formatIsoToDDMMYYYY(row.expense_date),
            row.category.replace('_', ' '),
            row.vendor_name ?? '',
            String(row.payment_method ?? '').toUpperCase(),
            row.notes ?? '',
            Number(row.amount || 0).toFixed(2),
        ]),
    ]

    const csv = toCsv(rows)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${buildFileSlug(timeRange, customRange, todayIst)}.csv`
    link.click()
    URL.revokeObjectURL(url)
}

export function exportExpensesPdf(params: ExportExpensesParams): { ok: boolean; error?: string } {
    const { gymName, todayIst, timeRange, customRange, categoryFilter, pnl, expenses } = params
    const rangeLabel = buildRangeLabel(timeRange, customRange)

    const printWindow = window.open('', '_blank', 'width=960,height=720')
    if (!printWindow) {
        return { ok: false, error: 'Pop-up blocked. Allow pop-ups to export the P&L PDF.' }
    }

    const ledgerRowsHtml =
        expenses.length === 0
            ? `<tr><td colspan="6" class="empty">No expenses recorded for this selection.</td></tr>`
            : expenses
                  .map(
                      (row) => `
                        <tr>
                            <td>${escapeHtml(formatIsoToDDMMYYYY(row.expense_date))}</td>
                            <td class="cap">${escapeHtml(row.category.replace('_', ' '))}</td>
                            <td>
                                <div>${escapeHtml(row.vendor_name || '—')}</div>
                                ${row.notes ? `<div class="note">${escapeHtml(row.notes)}</div>` : ''}
                            </td>
                            <td class="upper">${escapeHtml(row.payment_method)}</td>
                            <td class="num">₹${escapeHtml(formatAmount(Number(row.amount || 0)))}</td>
                            <td>${escapeHtml(row.notes ? 'With note' : '—')}</td>
                        </tr>`
                  )
                  .join('')

    const netColor = pnl.netProfit >= 0 ? '#059669' : '#dc2626'
    const netLabel = pnl.netProfit >= 0 ? 'Net Profit' : 'Net Loss'

    printWindow.document.open()
    printWindow.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(gymName)} — Expenses & P&L</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 28px; }
    h1 { margin: 0; font-size: 22px; }
    .meta { margin-top: 4px; color: #475569; font-size: 13px; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 20px 0; }
    .card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px; }
    .label { font-size: 11px; color: #64748b; text-transform: uppercase; }
    .val { font-size: 18px; font-weight: 700; margin-top: 4px; }
    .sub { font-size: 11px; color: #64748b; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 8px; text-align: left; vertical-align: top; }
    th { background: #f8fafc; font-size: 11px; color: #475569; }
    .num { text-align: right; font-variant-numeric: tabular-nums; font-weight: 600; }
    .cap { text-transform: capitalize; }
    .upper { text-transform: uppercase; font-size: 11px; }
    .note { color: #64748b; font-size: 11px; margin-top: 2px; }
    .empty { text-align: center; color: #64748b; padding: 20px; }
    @media print { body { margin: 12px; } }
  </style>
</head>
<body>
  <h1>${escapeHtml(gymName)} — Expenses &amp; P&amp;L</h1>
  <div class="meta">Period: ${escapeHtml(rangeLabel)} · Filter: ${escapeHtml(categoryFilter === 'all' ? 'All categories' : categoryFilter)} · Generated: ${escapeHtml(formatIsoToDDMMYYYY(todayIst))} (IST)</div>
  <div class="grid">
    <div class="card">
      <div class="label">Collections (Revenue)</div>
      <div class="val">₹${escapeHtml(formatAmount(pnl.revenueTotal))}</div>
      <div class="sub">${pnl.paymentCount} payments</div>
    </div>
    <div class="card">
      <div class="label">Total Expenses</div>
      <div class="val">₹${escapeHtml(formatAmount(pnl.expenseTotal))}</div>
      <div class="sub">${pnl.expenseCount} entries</div>
    </div>
    <div class="card">
      <div class="label">Net P&amp;L</div>
      <div class="val" style="color:${netColor}">₹${escapeHtml(formatAmount(pnl.netProfit))}</div>
      <div class="sub">${netLabel}</div>
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th>Date (IST)</th>
        <th>Category</th>
        <th>Vendor</th>
        <th>Method</th>
        <th style="text-align:right">Amount</th>
        <th>Notes Flag</th>
      </tr>
    </thead>
    <tbody>${ledgerRowsHtml}</tbody>
  </table>
</body>
</html>`)
    printWindow.document.close()
    printWindow.focus()
    printWindow.print()
    return { ok: true }
}