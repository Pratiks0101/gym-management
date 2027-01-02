import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
registerHooks({
    resolve(specifier, context, nextResolve) {
        if (specifier === '@/lib/dates') {
            return {
                url: pathToFileURL(`${root}src/lib/dates.ts`).href,
                shortCircuit: true,
            }
        }
        return nextResolve(specifier, context)
    },
})

const { isPaymentInDateRange } = await import('../src/lib/payment-date-filter.ts')

test('today filtering uses the IST date across midnight', () => {
    assert.equal(isPaymentInDateRange('2026-01-01T18:30:00Z', 'today', '2026-01-02'), true)
    assert.equal(isPaymentInDateRange('2026-01-01T18:29:59Z', 'today', '2026-01-02'), false)
})

test('week filtering starts Monday across the Sunday-to-Monday rollover', () => {
    assert.equal(isPaymentInDateRange('2026-05-31T18:29:59Z', 'week', '2026-06-01'), false)
    assert.equal(isPaymentInDateRange('2026-05-31T18:30:00Z', 'week', '2026-06-01'), true)
})

test('month filtering changes at the IST month boundary', () => {
    assert.equal(isPaymentInDateRange('2026-02-28T18:29:59Z', 'month', '2026-03-01'), false)
    assert.equal(isPaymentInDateRange('2026-02-28T18:30:00Z', 'month', '2026-03-01'), true)
})

test('custom range includes exactly one IST calendar day', () => {
    const range = { fromDate: '2026-03-01', toDate: '2026-03-01' }
    assert.equal(isPaymentInDateRange('2026-02-28T18:29:59.999Z', 'custom', '2026-03-01', range), false)
    assert.equal(isPaymentInDateRange('2026-02-28T18:30:00Z', 'custom', '2026-03-01', range), true)
    assert.equal(isPaymentInDateRange('2026-03-01T18:29:59.999Z', 'custom', '2026-03-01', range), true)
    assert.equal(isPaymentInDateRange('2026-03-01T18:30:00Z', 'custom', '2026-03-01', range), false)
})

test('custom range includes both IST boundary days', () => {
    const range = { fromDate: '2026-03-01', toDate: '2026-03-03' }
    assert.equal(isPaymentInDateRange('2026-02-28T18:30:00Z', 'custom', '2026-03-04', range), true)
    assert.equal(isPaymentInDateRange('2026-03-03T18:29:59.999Z', 'custom', '2026-03-04', range), true)
    assert.equal(isPaymentInDateRange('2026-03-03T18:30:00Z', 'custom', '2026-03-04', range), false)
})

test('custom range rejects inverted, missing, and invalid dates', () => {
    const createdAt = '2026-03-01T12:00:00Z'
    assert.equal(isPaymentInDateRange(createdAt, 'custom', '2026-03-01', { fromDate: '2026-03-02', toDate: '2026-03-01' }), false)
    assert.equal(isPaymentInDateRange(createdAt, 'custom', '2026-03-01'), false)
    assert.equal(isPaymentInDateRange(createdAt, 'custom', '2026-03-01', { fromDate: '', toDate: '2026-03-01' }), false)
    assert.equal(isPaymentInDateRange(createdAt, 'custom', '2026-03-01', { fromDate: '2026-02-30', toDate: '2026-03-01' }), false)
})
