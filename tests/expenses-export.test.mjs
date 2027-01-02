import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
    resolve(specifier, context, nextResolve) {
        if (
            context.parentURL?.endsWith('/src/lib/expenses-export.ts') &&
            (specifier === './csv' || specifier === './dates')
        ) {
            return nextResolve(`${specifier}.ts`, context)
        }
        return nextResolve(specifier, context)
    },
})

const { exportExpensesCsv } = await import('../src/lib/expenses-export.ts')

function createBlobCapture() {
    let capturedContent = ''
    let capturedFilename = ''
    let revokedUrl = ''

    const originalBlob = globalThis.Blob
    const originalUrl = globalThis.URL
    const originalDocument = globalThis.document

    class MockBlob {
        constructor(parts, options) {
            this.parts = parts
            this.options = options
            capturedContent = parts.map((p) => String(p)).join('')
        }
    }

    globalThis.Blob = MockBlob
    globalThis.URL = {
        createObjectURL(blob) {
            return `blob:mock-${blob.parts.length}`
        },
        revokeObjectURL(url) {
            revokedUrl = url
        },
    }
    globalThis.document = {
        createElement(tag) {
            assert.equal(tag, 'a')
            return {
                href: '',
                download: '',
                click() {
                    capturedFilename = this.download
                },
            }
        },
    }

    return {
        getResult: () => ({ capturedContent, capturedFilename, revokedUrl }),
        restore() {
            globalThis.Blob = originalBlob
            globalThis.URL = originalUrl
            globalThis.document = originalDocument
        },
    }
}

test('exportExpensesCsv writes BOM, CRLF, formula protection, and P&L summary rows', () => {
    const capture = createBlobCapture()

    try {
        exportExpensesCsv({
            gymName: 'GymChakra Fitness',
            todayIst: '2027-01-02',
            timeRange: 'month',
            customRange: { fromDate: '2027-01-01', toDate: '2027-01-31' },
            categoryFilter: 'all',
            pnl: {
                revenueTotal: 6000,
                expenseTotal: 5000,
                netProfit: 1000,
                paymentCount: 5,
                expenseCount: 1,
            },
            expenses: [
                {
                    id: 'exp-1',
                    expense_date: '2027-01-02',
                    category: 'salary',
                    vendor_name: '=SUM(A1:A2)',
                    payment_method: 'upi',
                    notes: '+cmd|calc',
                    amount: 5000,
                },
            ],
        })

        const { capturedContent, capturedFilename, revokedUrl } = capture.getResult()

        assert.equal(capturedFilename, 'gymchakra-pnl-month-2027-01-02.csv')
        assert.ok(revokedUrl.startsWith('blob:mock-'))

        // UTF-8 BOM + CRLF line endings
        assert.ok(capturedContent.startsWith('\uFEFF'))
        assert.ok(capturedContent.includes('\r\n'))
        assert.equal(capturedContent.replace(/\r\n/g, '').includes('\n'), false)

        const lines = capturedContent.slice(1).split('\r\n').filter(Boolean)

        // P&L summary rows
        assert.ok(lines.includes('Collections (Revenue),5 payments,6000.00'))
        assert.ok(lines.includes('Total Expenses,1 entries,5000.00'))
        assert.ok(lines.includes('Net P&L,Net Profit,1000.00'))

        // Formula-leading cells prefixed with single quote
        const ledgerLine = lines.find((line) => line.startsWith('02/01/2027,salary,'))
        assert.ok(ledgerLine, 'Expected formatted IST ledger row')
        assert.ok(ledgerLine.includes("'=SUM(A1:A2)"))
        assert.ok(ledgerLine.includes("'+cmd|calc"))
    } finally {
        capture.restore()
    }
})