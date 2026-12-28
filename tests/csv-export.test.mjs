import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import Papa from 'papaparse'

const root = fileURLToPath(new URL('../', import.meta.url))
registerHooks({
    resolve(specifier, context, nextResolve) {
        if (specifier === '@/lib/supabase/auth-context') {
            return {
                url: 'data:text/javascript,export function getAuthGymContext() { return globalThis.testExportAuth }',
                shortCircuit: true,
            }
        }
        if (specifier.startsWith('@/')) {
            return nextResolve(pathToFileURL(`${root}src/${specifier.slice(2)}.ts`).href, context)
        }
        return nextResolve(specifier, context)
    },
})

const memberRoute = await import('../src/app/api/members/export/route.ts')
const planRoute = await import('../src/app/api/plans/export/route.ts')

function mockSupabase(tables, calls) {
    class Query {
        constructor(table) {
            this.table = table
            this.filters = []
            this.max = 1000
        }
        select() { return this }
        eq(key, value) { this.filters.push([key, 'eq', value]); return this }
        gt(key, value) { this.filters.push([key, 'gt', value]); return this }
        in(key, value) { this.filters.push([key, 'in', value]); return this }
        order() { return this }
        limit(value) { this.max = value; return this }
        then(resolve, reject) {
            calls.push({ table: this.table, filters: this.filters })
            const rows = tables[this.table].filter((row) => this.filters.every(([key, op, value]) =>
                op === 'eq' ? row[key] === value : op === 'gt' ? row[key] > value : value.includes(row[key])))
            // Simulate a server cap lower than the requested page size.
            const data = rows.sort((a, b) => a.id.localeCompare(b.id)).slice(0, Math.min(this.max, 37))
            return Promise.resolve({ data, error: null }).then(resolve, reject)
        }
    }
    return { from: (table) => new Query(table) }
}

test('exports are owner-only and report auth timeouts', async () => {
    for (const route of [memberRoute, planRoute]) {
        globalThis.testExportAuth = { authStatus: 'unauthenticated', user: null }
        assert.equal((await route.GET()).status, 401)
        globalThis.testExportAuth = { authStatus: 'ok', user: {}, gym: { id: 'gym-1' }, role: 'trainer' }
        assert.equal((await route.GET()).status, 403)
        globalThis.testExportAuth = { authStatus: 'auth_timeout' }
        assert.equal((await route.GET()).status, 503)
    }
})

test('exports page all gym-scoped records and select active or latest subscriptions', async () => {
    const members = Array.from({ length: 1001 }, (_, i) => ({
        id: `m${String(i).padStart(4, '0')}`, gym_id: 'gym-1', full_name: i === 0 ? '=Member' : `Member ${i}`,
        phone: '+919999999999', created_at: '2026-01-01T22:00:00Z',
    }))
    members.push({ id: 'm9999', gym_id: 'another-gym', full_name: 'Other gym' })
    const plans = [{ id: 'p1', gym_id: 'gym-1', plan_name: '=Gold, "Plus"', effective_from: '2026-01-02' }]
    const subscriptions = Array.from({ length: 1001 }, (_, i) => ({
        id: `s${String(i).padStart(4, '0')}`, gym_id: 'gym-1', member_id: 'm0000', plan_id: 'p1',
        start_date: i === 1000 ? '2000-01-01' : '2001-01-01',
        end_date: i === 1000 ? '2999-12-31' : '2001-12-31',
        status: i === 1000 ? 'active' : 'expired',
        created_at: i === 1000 ? '2000-01-01T00:00:00Z' : '2001-01-01T00:00:00Z',
    }))
    subscriptions.push({
        id: 's1001', gym_id: 'gym-1', member_id: 'm0001', plan_id: 'p1',
        start_date: '2000-01-01', end_date: '2000-12-31', status: 'expired',
        created_at: '2000-01-01T00:00:00Z',
    })
    const calls = []
    globalThis.testExportAuth = {
        authStatus: 'ok', user: {}, gym: { id: 'gym-1' }, role: 'owner',
        supabase: mockSupabase({ members, membership_plans: plans, subscriptions }, calls),
    }

    for (const [name, route] of [['members', memberRoute], ['plans', planRoute]]) {
        const response = await route.GET()
        assert.equal(response.status, 200)
        assert.equal(response.headers.get('content-type'), 'text/csv; charset=utf-8')
        assert.match(response.headers.get('content-disposition'), new RegExp(`^attachment; filename="gymchakra-${name}-\\d{2}-\\d{2}-\\d{4}\\.csv"$`))
        const bytes = new Uint8Array(await response.arrayBuffer())
        assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf])
        const parsed = Papa.parse(new TextDecoder().decode(bytes), { header: true, skipEmptyLines: true })
        assert.deepEqual(parsed.errors, [])
        if (name === 'members') {
            assert.equal(parsed.meta.fields.includes('stored_status'), false)
            assert.equal(parsed.data.length, 1001)
            assert.equal(parsed.data[0].full_name, "'=Member")
            assert.equal(parsed.data[0].phone, "'+919999999999")
            assert.equal(parsed.data[0].created_at, '02/01/2026')
            assert.equal(parsed.data[0].plan_name, '\'=Gold, "Plus"')
            assert.equal(parsed.data[0].status, 'active')
            assert.equal(parsed.data[1].status, 'expired')
            assert.equal(parsed.data[2].status, 'none')
        } else {
            assert.equal(parsed.data.length, 1)
            assert.equal(parsed.data[0].name, '\'=Gold, "Plus"')
            assert.equal(parsed.data[0].effective_from, '02/01/2026')
        }
    }
    assert.ok(calls.filter(({ table }) => table === 'subscriptions').length > 27)
    for (const { filters } of calls) {
        assert.ok(filters.some(([key, op, value]) => key === 'gym_id' && op === 'eq' && value === 'gym-1'))
    }
})

test('member status uses IST expiry', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 0, 2, 18, 29, 59) })
    const ids = ['past', 'today', 'missing-status', 'paused', 'no-sub', 'missing-end', 'selection']
    const members = ids.map((id) => ({
        id, gym_id: 'gym-1', full_name: id, status: 'member-raw',
    }))
    const sub = (id, memberId, endDate, status, createdAt, planId = 'p1') => ({
        id, member_id: memberId, gym_id: 'gym-1', plan_id: planId,
        start_date: '2025-01-01', end_date: endDate, status, created_at: createdAt,
    })
    const subscriptions = [
        sub('s01', 'past', '2026-01-01', 'active', '2026-01-02T00:00:00Z'),
        sub('s02', 'today', '2026-01-02', 'active', '2026-01-02T00:00:00Z'),
        sub('s03', 'missing-status', '2026-01-03', null, '2026-01-02T00:00:00Z'),
        sub('s04', 'paused', '2026-01-03', 'paused', '2026-01-02T00:00:00Z'),
        sub('s05', 'missing-end', null, 'active', '2026-01-02T00:00:00Z'),
        sub('s06', 'selection', '2026-01-01', 'active', '2026-01-04T00:00:00Z', 'old'),
        sub('s07', 'selection', '2026-01-03', 'expired', '2026-01-01T20:00:00Z', 'earlier'),
        sub('s08', 'selection', '2026-01-03', 'active', '2026-01-02T00:00:00+05:30', 'earlier'),
        sub('s09', 'selection', null, 'active', '2026-01-05T00:00:00Z', 'no-end'),
        sub('s10', 'selection', '2026-01-03', 'active', '2026-01-01T20:00:00Z', 'chosen'),
    ]
    const plans = ['p1', 'old', 'earlier', 'chosen', 'no-end'].map((id) => ({
        id, gym_id: 'gym-1', plan_name: id,
    }))
    globalThis.testExportAuth = {
        authStatus: 'ok', user: {}, gym: { id: 'gym-1' }, role: 'owner',
        supabase: mockSupabase({ members, membership_plans: plans, subscriptions }, []),
    }

    const response = await memberRoute.GET()
    assert.match(response.headers.get('content-disposition'), /gymchakra-members-02-01-2026\.csv/)
    const rows = Papa.parse(await response.text(), { header: true, skipEmptyLines: true }).data
    const byId = Object.fromEntries(rows.map((row) => [row.member_id, row]))
    assert.equal(byId.past.status, 'expired')
    assert.equal(byId.today.status, 'active')
    assert.equal(byId.today.end_date, '02/01/2026')
    assert.equal(byId['missing-status'].status, 'active')
    assert.equal(byId.paused.status, 'paused')
    assert.equal(byId['no-sub'].status, 'none')
    assert.equal(byId['missing-end'].status, 'expired')
    assert.equal(byId.selection.plan_name, 'chosen')
    assert.equal(byId.selection.member_status, 'member-raw')

    t.mock.timers.setTime(Date.UTC(2026, 0, 2, 18, 30))
    const nextDay = await memberRoute.GET()
    assert.match(nextDay.headers.get('content-disposition'), /gymchakra-members-03-01-2026\.csv/)
    const nextRows = Papa.parse(await nextDay.text(), { header: true, skipEmptyLines: true }).data
    assert.equal(nextRows.find((row) => row.member_id === 'today').status, 'expired')
})
