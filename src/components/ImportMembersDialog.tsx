'use client'

import { useRef, useState, type ChangeEvent } from 'react'
import Papa from 'papaparse'
import { AlertTriangle, Download, Loader2, Upload } from 'lucide-react'
import {
    importMemberBatch,
    previewMemberImport,
    type ImportPreviewRow,
    type ImportRowResult,
} from '@/app/actions/member-import'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { formatIsoToDDMMYYYY } from '@/lib/dates'
import {
    IMPORT_BATCH_SIZE,
    IMPORT_COLUMNS,
    MAX_IMPORT_ROWS,
    REQUIRED_IMPORT_COLUMNS,
    type ImportRow,
} from '@/lib/member-import'

type FileRow = { line: number; data: ImportRow; parseError: string | null }
type Item = Omit<ImportPreviewRow, 'repeatsIndex'> & { line: number; data: ImportRow; repeatsLine: number | null }
type Report = { results: ImportRowResult[]; skipped: number; invalid: number; interrupted: string | null }

const BUTTON_CLS =
    'inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'
const SECONDARY_CLS = `${BUTTON_CLS} border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800`
const PRIMARY_CLS = `${BUTTON_CLS} bg-emerald-600 hover:bg-emerald-700 text-white`

const isDuplicate = (item: Item) => item.matches.length > 0 || item.repeatsLine !== null
const money = (n: number) => `₹${n.toLocaleString('en-IN')}`

function readCsv(text: string): { rows: FileRow[]; ignored: string[] } {
    const { data, errors, meta } = Papa.parse<Record<string, string>>(text, {
        header: true,
        transformHeader: (header) => header.trim().toLowerCase().replace(/\s+/g, '_'),
    })
    if (errors.some((e) => e.type === 'Quotes')) throw new Error('The file has an unclosed or misplaced quote.')

    const fields = meta.fields ?? []
    const missing = REQUIRED_IMPORT_COLUMNS.filter((column) => !fields.includes(column))
    if (missing.length) throw new Error(`Missing column(s): ${missing.join(', ')}`)

    const known: readonly string[] = IMPORT_COLUMNS
    const rows = data.flatMap((raw, index): FileRow[] => {
        if (!Object.values(raw).flat().some((value) => String(value ?? '').trim())) return []
        return [{
            line: index + 2,
            data: Object.fromEntries(IMPORT_COLUMNS.map((column) => [column, raw[column] ?? ''])),
            // Extra values mean the columns have shifted, e.g. an unquoted 1,500.
            parseError: '__parsed_extra' in raw
                ? 'Too many values in this row. Put values containing commas in quotes, e.g. "1,500"'
                : null,
        }]
    })
    if (!rows.length) throw new Error('The file has no member rows.')
    if (rows.length > MAX_IMPORT_ROWS) throw new Error(`A file can have at most ${MAX_IMPORT_ROWS} members.`)

    const ignored = fields.filter((f) => f && !known.includes(f) && data.some((row) => row[f]?.trim()))
    return { rows, ignored }
}

function downloadTemplate() {
    const example: ImportRow = {
        full_name: 'EXAMPLE - replace or delete this row',
        start_date: '01/12/2026',
        end_date: '01/01/2027',
        payment_date: '01/12/2026',
    }
    const csv = Papa.unparse({
        fields: [...IMPORT_COLUMNS],
        data: [IMPORT_COLUMNS.map((column) => example[column] ?? '')],
    })
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'member-import-template.csv'
    link.click()
    URL.revokeObjectURL(url)
}

export default function ImportMembersDialog() {
    const [open, setOpen] = useState(false)
    const [items, setItems] = useState<Item[] | null>(null)
    const [ignored, setIgnored] = useState<string[]>([])
    const [forced, setForced] = useState<Set<number>>(new Set())
    const [recordPayment, setRecordPayment] = useState(false)
    const [checking, setChecking] = useState(false)
    const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
    const [report, setReport] = useState<Report | null>(null)
    const [error, setError] = useState<string | null>(null)
    // Lets a late preview response be dropped after the dialog is closed or another file is chosen.
    const requestRef = useRef(0)

    const importing = progress !== null
    const selected = (items ?? []).filter((i) => i.record && (!isDuplicate(i) || forced.has(i.line)))
    const invalidCount = (items ?? []).filter((i) => !i.record).length
    const duplicateCount = (items ?? []).filter(isDuplicate).length
    const ledgerTotal = selected.reduce((sum, i) => sum + (i.record?.amountPaid ?? 0), 0)

    const reset = () => {
        requestRef.current += 1
        setItems(null)
        setIgnored([])
        setForced(new Set())
        setRecordPayment(false)
        setChecking(false)
        setReport(null)
        setError(null)
    }

    const handleOpenChange = (next: boolean) => {
        if (importing) return
        setOpen(next)
        if (!next) reset()
    }

    const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (!file) return
        reset()
        const request = requestRef.current
        setChecking(true)
        try {
            if (file.size > 1024 * 1024) throw new Error('The file is larger than 1 MB.')
            const { rows, ignored: ignoredColumns } = readCsv(await file.text())
            const readable = rows.filter((r) => !r.parseError)
            const res = await previewMemberImport(readable.map((r) => r.data))
            if (request !== requestRef.current) return
            if (!res.success) throw new Error(res.error)

            const checked = new Map(
                res.rows.map(({ repeatsIndex, ...preview }, index) => [
                    readable[index].line,
                    { ...preview, repeatsLine: repeatsIndex === null ? null : readable[repeatsIndex].line },
                ])
            )
            setIgnored(ignoredColumns)
            setItems(rows.map(({ line, data, parseError }) => ({
                line,
                data,
                ...(checked.get(line) ?? { record: null, errors: [parseError!], warnings: [], matches: [], repeatsLine: null }),
            })))
        } catch (err) {
            if (request === requestRef.current) setError(err instanceof Error ? err.message : 'Could not read the file.')
        } finally {
            if (request === requestRef.current) setChecking(false)
        }
    }

    const handleImport = async () => {
        if (!items || importing) return
        const queue = selected.map((i) => ({ line: i.line, data: i.data, allowDuplicate: forced.has(i.line) }))
        const results: ImportRowResult[] = []
        let interrupted: string | null = null
        setProgress({ done: 0, total: queue.length })

        for (let from = 0; from < queue.length; from += IMPORT_BATCH_SIZE) {
            try {
                const res = await importMemberBatch(queue.slice(from, from + IMPORT_BATCH_SIZE), recordPayment)
                if (!res.success) {
                    interrupted = res.error
                    break
                }
                results.push(...res.results)
                setProgress({ done: results.length, total: queue.length })
            } catch {
                interrupted = 'The connection was lost.'
                break
            }
        }

        setProgress(null)
        setReport({
            results,
            skipped: items.filter((i) => i.record && isDuplicate(i) && !forced.has(i.line)).length
                + results.filter((r) => r.status === 'skipped').length,
            invalid: invalidCount,
            interrupted: interrupted
                && `${interrupted} ${queue.length - results.length} selected row(s) were not confirmed. Upload the same file again: rows that did get imported will show as existing members.`,
        })
    }

    const toggleForced = (line: number) =>
        setForced((prev) => {
            const next = new Set(prev)
            if (!next.delete(line)) next.add(line)
            return next
        })

    return (
        <>
            <button type="button" onClick={() => setOpen(true)} className={SECONDARY_CLS}>
                <Upload className="w-4 h-4" />
                Import CSV
            </button>

            <Dialog open={open} onOpenChange={handleOpenChange}>
                <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto p-5 bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                    <DialogHeader>
                        <DialogTitle>Import members from CSV</DialogTitle>
                        <DialogDescription>
                            Nothing is saved until you review the preview and click Import.
                        </DialogDescription>
                    </DialogHeader>

                    {report ? (
                        <div className="space-y-3" role="status">
                            <p className="font-semibold">
                                {report.results.filter((r) => r.status === 'imported').length} imported ·{' '}
                                {report.skipped} skipped as existing · {report.invalid} invalid ·{' '}
                                {report.results.filter((r) => r.status === 'failed').length} failed
                            </p>
                            {report.interrupted && <p className="text-rose-600 dark:text-rose-400">{report.interrupted}</p>}
                            <ul className="space-y-1 text-xs">
                                {report.results.filter((r) => r.status !== 'imported').map((r) => (
                                    <li key={r.line}>Row {r.line}: {r.status}. {r.message}</li>
                                ))}
                            </ul>
                            <div className="flex justify-end gap-2">
                                <button type="button" onClick={reset} className={SECONDARY_CLS}>Import another file</button>
                                <button type="button" onClick={() => handleOpenChange(false)} className={PRIMARY_CLS}>Done</button>
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-4 min-w-0">
                            <div className="space-y-2 text-xs text-slate-600 dark:text-slate-400">
                                <p>
                                    <strong>Required:</strong> {REQUIRED_IMPORT_COLUMNS.join(', ')}.{' '}
                                    <strong>Optional:</strong> {IMPORT_COLUMNS.slice(REQUIRED_IMPORT_COLUMNS.length).join(', ')}.
                                </p>
                                <p>
                                    <strong>Date format: DD/MM/YYYY (DD-MM-YYYY also accepted).</strong>{' '}
                                    For example, 01/12/2026. Two-digit years are interpreted as 20YY and flagged for review.
                                    Replace or delete the example row in the template.
                                </p>
                                <p>
                                    plan_name must match one of your plans. total_amount is after discount. Blank end_date and
                                    total_amount come from the plan; blank amount_paid means fully paid.
                                </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                                <input
                                    type="file"
                                    accept=".csv,text/csv"
                                    aria-label="CSV file"
                                    onChange={handleFile}
                                    disabled={importing}
                                    className="text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 dark:file:bg-slate-800 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-slate-700 dark:file:text-slate-200"
                                />
                                <button type="button" onClick={downloadTemplate} className={SECONDARY_CLS}>
                                    <Download className="w-4 h-4" />
                                    Template
                                </button>
                            </div>

                            {checking && (
                                <p className="flex items-center gap-2" role="status">
                                    <Loader2 className="w-4 h-4 animate-spin" /> Checking file…
                                </p>
                            )}
                            {error && <p className="text-rose-600 dark:text-rose-400" role="alert">{error}</p>}
                            {ignored.length > 0 && (
                                <p className="flex gap-2 text-amber-700 dark:text-amber-300" role="alert">
                                    <AlertTriangle className="w-4 h-4 shrink-0" />
                                    Unrecognised column(s) will be ignored: {ignored.join(', ')}
                                </p>
                            )}

                            {items && (
                                <>
                                    <p className="font-semibold">
                                        {selected.length} to import · {duplicateCount} possible duplicate(s) · {invalidCount} invalid
                                    </p>

                                    <div className="max-h-[40vh] overflow-auto rounded-lg border border-slate-200 dark:border-slate-800">
                                        <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                                            {items.map((item) => (
                                                <PreviewItem
                                                    key={item.line}
                                                    item={item}
                                                    forced={forced.has(item.line)}
                                                    disabled={importing}
                                                    onToggle={() => toggleForced(item.line)}
                                                />
                                            ))}
                                        </ul>
                                    </div>

                                    <label className="flex items-start gap-2 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={recordPayment}
                                            onChange={(e) => setRecordPayment(e.target.checked)}
                                            disabled={importing}
                                            className="mt-1 accent-emerald-600"
                                        />
                                        <span>
                                            <span className="font-semibold">Record in today&apos;s revenue ledger</span>
                                            <span className="block text-xs text-slate-500 dark:text-slate-400">
                                                Leave off for past payments. When on, {money(ledgerTotal)} from the selected rows is
                                                recorded as payments, dated today unless a row has its own payment_date.
                                            </span>
                                        </span>
                                    </label>

                                    <div className="flex justify-end gap-2">
                                        <button type="button" onClick={() => handleOpenChange(false)} disabled={importing} className={SECONDARY_CLS}>
                                            Cancel
                                        </button>
                                        <button type="button" onClick={handleImport} disabled={importing || !selected.length} className={PRIMARY_CLS}>
                                            {progress && <Loader2 className="w-4 h-4 animate-spin" />}
                                            {progress
                                                ? `Importing ${progress.done} of ${progress.total}…`
                                                : `Import ${selected.length} member(s)`}
                                        </button>
                                    </div>
                                </>
                            )}
                        </div>
                    )}
                </DialogContent>
            </Dialog>
        </>
    )
}

function PreviewItem({ item, forced, disabled, onToggle }: {
    item: Item
    forced: boolean
    disabled: boolean
    onToggle: () => void
}) {
    const { line, data, record, errors, warnings, matches, repeatsLine } = item

    return (
        <li className="p-3 text-xs space-y-1">
            <div className="flex flex-wrap justify-between gap-x-3">
                <span className="font-semibold">
                    Row {line}: {record?.fullName ?? data.full_name} · {record?.phone ?? data.phone}
                </span>
                {!record ? (
                    <span className="font-semibold text-rose-600 dark:text-rose-400">Invalid</span>
                ) : isDuplicate(item) && !forced ? (
                    <span className="font-semibold text-amber-600 dark:text-amber-400">Will skip</span>
                ) : (
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">Will import</span>
                )}
            </div>

            {record ? (
                <p className="text-slate-600 dark:text-slate-400">
                    {record.planName} · {formatIsoToDDMMYYYY(record.startDate)} to {formatIsoToDDMMYYYY(record.endDate)} (
                    {record.subscriptionStatus}) · Total {money(record.totalAmount)} · Paid {money(record.amountPaid)} · Due{' '}
                    {money(record.dueAmount)}
                    {record.paymentDate && <> · Payment date {formatIsoToDDMMYYYY(record.paymentDate)}</>}
                </p>
            ) : (
                <p className="text-rose-600 dark:text-rose-400">{errors.join('; ')}</p>
            )}

            {warnings.map((warning) => (
                <p key={warning} className="text-amber-700 dark:text-amber-300">{warning}</p>
            ))}

            {record && isDuplicate(item) && (
                <div className="rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 p-2 space-y-1">
                    {matches.map((match) => (
                        <p key={match.id}>
                            Existing member: {match.full_name} · {match.phone} ·{' '}
                            {match.expiry ? `Expiry ${formatIsoToDDMMYYYY(match.expiry)}` : 'No subscription'}
                        </p>
                    ))}
                    {repeatsLine !== null && <p>Same name and phone as row {repeatsLine} in this file</p>}
                    <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                        <input type="checkbox" checked={forced} onChange={onToggle} disabled={disabled} className="accent-emerald-600" />
                        Import anyway<span className="sr-only"> (row {line})</span>
                    </label>
                </div>
            )}
        </li>
    )
}
