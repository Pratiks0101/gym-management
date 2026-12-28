import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Papa from 'papaparse'
import ts from 'typescript'

const root = fileURLToPath(new URL('../', import.meta.url))
registerHooks({
    resolve(specifier, context, nextResolve) {
        if (context.parentURL?.endsWith('/ImportMembersDialog.tsx') && specifier === 'react') {
            return {
                url: 'data:text/javascript,export function useState() { return [globalThis.importTestStates.shift(), () => {}] }; export function useRef(value) { return { current: value } }',
                shortCircuit: true,
            }
        }
        if (specifier === '@/app/actions/member-import') {
            return {
                url: 'data:text/javascript,export const importMemberBatch = () => {}; export const previewMemberImport = () => {}',
                shortCircuit: true,
            }
        }
        if (specifier === '@/components/ui/dialog') {
            return {
                url: 'data:text/javascript,export const Dialog = ({children}) => children; export const DialogContent = Dialog; export const DialogDescription = Dialog; export const DialogHeader = Dialog; export const DialogTitle = Dialog',
                shortCircuit: true,
            }
        }
        if (specifier === '@/lib/supabase/auth-context') {
            return {
                url: 'data:text/javascript,export function getAuthGymContext() { return globalThis.importTestAuth }',
                shortCircuit: true,
            }
        }
        if (specifier === 'next/cache') {
            return {
                url: 'data:text/javascript,export function revalidatePath() {}',
                shortCircuit: true,
            }
        }
        if (specifier.startsWith('@/')) {
            return nextResolve(pathToFileURL(`${root}src/${specifier.slice(2)}.ts`).href, context)
        }
        return nextResolve(specifier, context)
    },
    load(url, context, nextLoad) {
        if (url.endsWith('/ImportMembersDialog.tsx')) {
            return {
                format: 'module',
                source: ts.transpileModule(readFileSync(fileURLToPath(url), 'utf8'), {
                    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext },
                }).outputText,
                shortCircuit: true,
            }
        }
        return nextLoad(url, context)
    },
})

const { IMPORT_COLUMNS, parseImportDate, validateImportRow } = await import('../src/lib/member-import.ts')
const { default: ImportMembersDialog } = await import('../src/components/ImportMembersDialog.tsx')
const { previewMemberImport, importMemberBatch } = await import('../src/app/actions/member-import.ts')
const plans = [{ id: 'p1', plan_name: 'Gold', price: 1000, duration_months: 1, is_active: true, effective_from: null }]
const row = {
    full_name: 'Asha', phone: '9876543210', plan_name: 'Gold',
    start_date: '01-12-2026', end_date: '01/01/2027', payment_date: '01/12/2026',
}

test('import date segments normalize once and reject invalid widths and years', () => {
    assert.equal(parseImportDate('1/12/2026'), '2026-12-01')
    assert.equal(parseImportDate('01/12/2026'), '2026-12-01')
    assert.equal(parseImportDate(' 1 / 2 / 2026 '), '2026-02-01')
    assert.equal(parseImportDate('1-2-2026'), '2026-02-01')
    assert.equal(parseImportDate('2026-2-1'), '2026-02-01')
    for (let n = 1; n <= 9; n++) {
        const padded = `0${n}`
        assert.equal(parseImportDate(`${n}/01/2026`), `2026-01-${padded}`)
        assert.equal(parseImportDate(`${padded}/01/2026`), `2026-01-${padded}`)
        assert.equal(parseImportDate(`01/${n}/2026`), `2026-${padded}-01`)
        assert.equal(parseImportDate(`01/${padded}/2026`), `2026-${padded}-01`)
    }
    for (const invalid of ['001/12/2026', '01/001/2026', '2026-001-01', '01/12/2', '01/12/026', '0/12/2026', '29/02/2025']) {
        assert.equal(parseImportDate(invalid), null)
    }
    const invalidYear = validateImportRow({ ...row, start_date: '01/12/026' }, plans, '2026-12-28')
    assert.ok(invalidYear.errors.includes('start_date is invalid. Use DD/MM/YYYY (or DD-MM-YYYY)'))
    const reversed = validateImportRow({ ...row, start_date: '1/12/2026', end_date: '30/11/2026' }, plans, '2026-12-28')
    assert.ok(reversed.errors.includes('end_date is before start_date'))
})

test('import dates accept Indian formats and the unambiguous fallback, validating calendar dates', () => {
    assert.equal(parseImportDate('01/12/2026'), '2026-12-01')
    assert.equal(parseImportDate('01-12-2026'), '2026-12-01')
    assert.equal(parseImportDate('2026-12-01'), '2026-12-01')
    assert.equal(parseImportDate('29/02/2024'), '2024-02-29')
    for (const invalid of ['32/13/2026', '29/02/2025', '31-04-2026', '2025-02-29', '12/01-2026']) {
        assert.equal(parseImportDate(invalid), null)
    }
    const result = validateImportRow(row, plans, '2026-12-28')
    assert.deepEqual(result.warnings, [])
    assert.equal(result.record.startDate, '2026-12-01')
    assert.equal(result.record.endDate, '2027-01-01')
    assert.equal(result.record.paymentDate, '2026-12-01')
    const reversed = validateImportRow({ ...row, end_date: '30/11/2026' }, plans, '2026-12-28')
    assert.ok(reversed.errors.includes('end_date is before start_date'))
    for (const column of ['start_date', 'end_date', 'payment_date']) {
        const invalid = validateImportRow({ ...row, [column]: '29/02/2025' }, plans, '2026-12-28')
        assert.ok(invalid.errors.includes(`${column} is invalid. Use DD/MM/YYYY (or DD-MM-YYYY)`))
    }
})

test('two-digit years are normalized only for valid rows and reported per date', () => {
    assert.equal(parseImportDate('26/1/27'), '2027-01-26')
    assert.equal(parseImportDate('29-2-24'), '2024-02-29')
    assert.equal(parseImportDate('29/02/00'), '2000-02-29')
    assert.equal(parseImportDate('31/12/99'), '2099-12-31')
    for (const invalid of ['29/02/25', '32/13/27', '26/1/7', '26/1/027', '26/1/2a']) {
        assert.equal(parseImportDate(invalid), null)
    }

    const shortRow = { ...row, start_date: '26/1/27', end_date: '27-1-27', payment_date: '01/12/26' }
    const result = validateImportRow(shortRow, plans, '2026-12-28')
    assert.equal(result.record.startDate, '2027-01-26')
    assert.equal(result.record.endDate, '2027-01-27')
    assert.equal(result.record.paymentDate, '2026-12-01')
    assert.deepEqual(result.warnings, [
        'start_date: Year normalized from 27 to 2027; verify before import.',
        'end_date: Year normalized from 27 to 2027; verify before import.',
        'payment_date: Year normalized from 26 to 2026; verify before import.',
    ])
    const reversed = validateImportRow({ ...shortRow, end_date: '25/1/27' }, plans, '2026-12-28')
    assert.equal(reversed.record, null)
    assert.ok(reversed.errors.includes('end_date is before start_date'))
    assert.deepEqual(reversed.warnings, [])
    const invalid = validateImportRow({ ...shortRow, start_date: '29/02/25' }, plans, '2026-12-28')
    assert.equal(invalid.record, null)
    assert.ok(invalid.errors.some((error) => error.startsWith('start_date is invalid')))
})

test('server preview carries warnings and import submits normalized dates', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 28, 12) })
    const calls = []
    const supabase = {
        from(table) {
            return {
                select() { return this },
                eq() { return this },
                order() { return this },
                range() { return this },
                then(resolve, reject) {
                    return Promise.resolve({ data: table === 'membership_plans' ? plans : [], error: null }).then(resolve, reject)
                },
            }
        },
        rpc(name, args) {
            calls.push({ name, args })
            return Promise.resolve({ error: null })
        },
    }
    globalThis.importTestAuth = { authStatus: 'ok', user: {}, gym: { id: 'gym-1' }, role: 'owner', supabase }
    const shortRow = { ...row, start_date: '26/1/27', end_date: '27/1/27', payment_date: '01/12/26' }
    const preview = await previewMemberImport([shortRow])
    assert.equal(preview.success, true)
    assert.equal(preview.rows[0].record.startDate, '2027-01-26')
    assert.ok(preview.rows[0].warnings.includes('start_date: Year normalized from 27 to 2027; verify before import.'))

    const result = await importMemberBatch([{ line: 2, data: shortRow, allowDuplicate: false }], true)
    assert.equal(result.success, true)
    assert.equal(result.results[0].status, 'imported')
    assert.equal(calls.length, 1)
    assert.equal(calls[0].name, 'import_member_migration_atomic')
    assert.equal(calls[0].args.p_start_date, '2027-01-26')
    assert.equal(calls[0].args.p_end_date, '2027-01-27')
    assert.equal(calls[0].args.p_payment_date, '2026-12-01')
})

function setPreviewState(source = row, withMatch = true) {
    const { record, warnings } = validateImportRow(source, plans, '2026-12-28')
    globalThis.importTestStates = [
        true,
        [{
            line: 2, data: source, record, errors: [], warnings, repeatsLine: null,
            matches: withMatch ? [{ id: 'm1', full_name: 'Asha', phone: '9876543210', expiry: '2027-01-02' }] : [],
        }],
        [], new Set(), false, false, null, null, null,
    ]
}

test('preview and template use Indian dates without changing column order', async () => {
    setPreviewState()
    const html = renderToStaticMarkup(React.createElement(ImportMembersDialog))
    assert.match(html, /Date format: DD\/MM\/YYYY \(DD-MM-YYYY also accepted\)/)
    assert.match(html, /01\/12\/2026 to 01\/01\/2027/)
    assert.match(html, /Payment date 01\/12\/2026/)
    assert.match(html, /Expiry 02\/01\/2027/)
    assert.doesNotMatch(html, /2026-12-01|2027-01-0[12]/)
    assert.doesNotMatch(html, /Year normalized from/)

    setPreviewState()
    const tree = ImportMembersDialog()
    function findTemplateButton(element) {
        if (!element || typeof element !== 'object') return null
        const children = React.Children.toArray(element.props?.children)
        if (element.type === 'button' && children.includes('Template')) return element
        for (const child of children) {
            const found = findTemplateButton(child)
            if (found) return found
        }
        return null
    }
    const template = findTemplateButton(tree)
    assert.ok(template)
    const oldDocument = globalThis.document
    const oldCreate = URL.createObjectURL
    const oldRevoke = URL.revokeObjectURL
    let blob
    let link
    try {
        URL.createObjectURL = (value) => { blob = value; return 'blob:test' }
        URL.revokeObjectURL = () => {}
        globalThis.document = { createElement: () => (link = { click() {} }) }
        template.props.onClick()
    } finally {
        URL.createObjectURL = oldCreate
        URL.revokeObjectURL = oldRevoke
        if (oldDocument === undefined) delete globalThis.document
        else globalThis.document = oldDocument
    }
    assert.equal(link.download, 'member-import-template.csv')
    const parsed = Papa.parse(await blob.text(), { header: true })
    assert.deepEqual(parsed.meta.fields, [...IMPORT_COLUMNS])
    assert.equal(parsed.data[0].start_date, '01/12/2026')
    assert.equal(parsed.data[0].end_date, '01/01/2027')
    assert.equal(parsed.data[0].payment_date, '01/12/2026')
    assert.equal(validateImportRow(parsed.data[0], plans, '2026-12-28').record, null)
})

test('preview displays normalized dates and non-blocking warnings', () => {
    setPreviewState({ ...row, start_date: '26/1/27', end_date: '27/1/27', payment_date: '01/12/26' }, false)
    const html = renderToStaticMarkup(React.createElement(ImportMembersDialog))
    assert.match(html, /26\/01\/2027 to 27\/01\/2027/)
    assert.match(html, /start_date: Year normalized from 27 to 2027; verify before import/)
    assert.match(html, /end_date: Year normalized from 27 to 2027; verify before import/)
    assert.match(html, /payment_date: Year normalized from 26 to 2026; verify before import/)
    assert.match(html, /Will import/)
    assert.match(html, /Import 1 member\(s\)/)
})
