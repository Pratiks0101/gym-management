import { calculateSubscriptionDatesDDMMYYYY, parseDDMMYYYYToIso } from '@/lib/dates'
import { getPlanBucket } from '@/lib/plans'

export const REQUIRED_IMPORT_COLUMNS = ['full_name', 'phone', 'plan_name', 'start_date'] as const

export const IMPORT_COLUMNS = [
    ...REQUIRED_IMPORT_COLUMNS,
    'email',
    'gender',
    'end_date',
    'total_amount',
    'amount_paid',
    'discount',
    'due_amount',
    'payment_method',
    'payment_date',
] as const

export const MAX_IMPORT_ROWS = 1000
export const IMPORT_BATCH_SIZE = 20

export type ImportColumn = (typeof IMPORT_COLUMNS)[number]
export type ImportRow = Partial<Record<ImportColumn, string>>

export type ImportPlan = {
    id: string
    plan_name: string
    price: number
    duration_months: number
    is_active: boolean
    effective_from: string | null
}

export type ImportRecord = {
    fullName: string
    phone: string
    email: string | null
    gender: 'male' | 'female' | 'other'
    planId: string
    planName: string
    startDate: string
    endDate: string
    totalAmount: number
    amountPaid: number
    discount: number
    dueAmount: number
    paymentStatus: 'paid' | 'partial' | 'unpaid'
    paymentMethod: 'cash' | 'upi' | 'card'
    paymentDate: string | null
    subscriptionStatus: 'active' | 'expired'
}

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/
const GENDERS: Record<string, ImportRecord['gender']> = {
    '': 'other', m: 'male', male: 'male', f: 'female', female: 'female', o: 'other', other: 'other',
}

const collapse = (s: string) => s.trim().replace(/\s+/g, ' ')

/** Returns the 10-digit number, or null if the value is not a single Indian phone number. */
export function normalizeIndianPhone(raw: string): string | null {
    const value = raw.trim()
    if (!/^\+?[\d\s().-]+$/.test(value)) return null
    const digits = value.replace(/\D/g, '')
    if (digits.length < 10) return null
    const prefix = digits.slice(0, -10)
    return ['', '0', '91', '091', '0091'].includes(prefix) ? digits.slice(-10) : null
}

export function memberMatchKey(fullName: string, phone: string): string {
    const digits = phone.replace(/\D/g, '')
    return `${collapse(fullName).toLowerCase()}|${digits.slice(-10)}`
}

/** `undefined` for a blank cell, `null` for an unreadable or negative amount. */
export function parseAmount(raw: string): number | null | undefined {
    const value = raw.replace(/₹|rs\.?|inr|\/-|\s/gi, '')
    if (!value) return undefined
    // Commas are only accepted as western (100,000) or Indian (1,00,000) digit grouping.
    if (!/^(\d+|\d{1,3}(,\d{2,3})*,\d{3})(\.\d{1,2})?$/.test(value)) return null
    return Number(value.replace(/,/g, ''))
}

/** Accepts DD/MM/YYYY and DD-MM-YYYY, with an ISO date fallback. */
export function parseImportDate(raw: string): string | null {
    return parseImportDateDetails(raw)?.isoDate ?? null
}

function parseImportDateDetails(raw: string): { isoDate: string; shortYear: string | null } | null {
    const value = raw.trim()
    const dmy = value.match(/^(\d{1,2})\s*([/-])\s*(\d{1,2})\s*\2\s*(\d{2}|\d{4})$/)
    const iso = value.match(/^(\d{4})\s*-\s*(\d{1,2})\s*-\s*(\d{1,2})$/)
    if (!iso && !dmy) return null
    const [day, month, year] = dmy
        ? [dmy[1], dmy[3], dmy[4]]
        : [iso![3], iso![2], iso![1]]
    const shortYear = /^\d{2}$/.test(year) ? year : null
    const normalizedYear = shortYear ? `20${shortYear}` : year
    const normalizeSegment = (segment: string) => {
        const trimmed = segment.trim()
        return /^[1-9]$/.test(trimmed) ? `0${trimmed}` : trimmed
    }
    try {
        return {
            isoDate: parseDDMMYYYYToIso(`${normalizeSegment(day)}/${normalizeSegment(month)}/${normalizedYear}`),
            shortYear,
        }
    } catch {
        return null
    }
}

// When several plans share a name, the single currently active one wins.
function findPlan(plans: ImportPlan[], name: string, todayIso: string): ImportPlan | string {
    const wanted = collapse(name).toLowerCase()
    const named = plans.filter((p) => collapse(p.plan_name).toLowerCase() === wanted)
    if (!named.length) return `No plan named "${collapse(name)}" in this gym`
    const active = named.filter((p) => getPlanBucket(p, todayIso) === 'active')
    const candidates = active.length ? active : named
    if (candidates.length > 1) return `More than one plan is named "${collapse(name)}". Rename one first`
    return candidates[0]
}

export function validateImportRow(
    row: ImportRow,
    plans: ImportPlan[],
    todayIso: string
): { record: ImportRecord; errors: []; warnings: string[] } | { record: null; errors: string[]; warnings: [] } {
    const errors: string[] = []
    const warnings: string[] = []
    const cell = (column: ImportColumn) => String(row[column] ?? '').trim()

    const fullName = collapse(cell('full_name'))
    if (!fullName) errors.push('full_name is required')
    else if (fullName.length > 120) errors.push('full_name is longer than 120 characters')

    const phone = normalizeIndianPhone(cell('phone'))
    if (!phone) errors.push(cell('phone') ? `Invalid phone "${cell('phone')}"` : 'phone is required')

    const email = cell('email') || null
    if (email && !EMAIL_REGEX.test(email)) errors.push(`Invalid email "${email}"`)

    const gender = GENDERS[cell('gender').toLowerCase()]
    if (!gender) errors.push('gender must be male, female or other')

    let plan: ImportPlan | null = null
    if (!cell('plan_name')) errors.push('plan_name is required')
    else {
        const found = findPlan(plans, cell('plan_name'), todayIso)
        if (typeof found === 'string') errors.push(found)
        else plan = found
    }

    const date = (column: ImportColumn) => {
        if (!cell(column)) return null
        const parsed = parseImportDateDetails(cell(column))
        if (!parsed) errors.push(`${column} is invalid. Use DD/MM/YYYY (or DD-MM-YYYY)`)
        if (parsed?.shortYear) {
            warnings.push(`${column}: Year normalized from ${parsed.shortYear} to 20${parsed.shortYear}; verify before import.`)
        }
        return parsed?.isoDate ?? null
    }
    const startDate = date('start_date')
    if (!cell('start_date')) errors.push('start_date is required')

    let endDate = date('end_date')
    if (!cell('end_date') && startDate && plan) {
        try {
            endDate = calculateSubscriptionDatesDDMMYYYY(startDate, plan.duration_months).endDateIso
        } catch {
            errors.push('Plan has no valid duration, so end_date is required')
        }
    }
    if (startDate && endDate && endDate < startDate) errors.push('end_date is before start_date')

    const paymentDate = date('payment_date')
    if (paymentDate && paymentDate > todayIso) errors.push('payment_date is in the future')

    const amount = (column: ImportColumn) => {
        const parsed = parseAmount(cell(column))
        if (parsed === null) errors.push(`${column} "${cell(column)}" is not a valid amount`)
        return parsed ?? undefined
    }
    const discount = amount('discount') ?? 0
    const givenTotal = amount('total_amount')
    const givenPaid = amount('amount_paid')
    const givenDue = amount('due_amount')

    const paymentMethod = cell('payment_method').toLowerCase() || 'cash'
    if (paymentMethod !== 'cash' && paymentMethod !== 'upi' && paymentMethod !== 'card') {
        errors.push('payment_method must be cash, upi or card')
    }

    const paise = (n: number) => Math.round(n * 100) / 100
    // total_amount is the final payable amount, i.e. already net of any discount.
    const totalAmount = givenTotal ?? paise(Math.max(0, Number(plan?.price ?? 0) - discount))
    const amountPaid = givenPaid ?? paise(Math.max(0, totalAmount - (givenDue ?? 0)))
    const dueAmount = givenDue ?? paise(Math.max(0, totalAmount - amountPaid))
    if (plan && amountPaid > totalAmount) {
        const hint = givenTotal === undefined ? '. Add total_amount if they paid a different price' : ''
        errors.push(`amount_paid (${amountPaid}) is more than the total (${totalAmount})${hint}`)
    }
    if (plan && dueAmount > totalAmount) errors.push(`due_amount (${dueAmount}) is more than the total (${totalAmount})`)

    if (errors.length || !phone || !plan || !startDate || !endDate) return { record: null, errors, warnings: [] }

    return {
        errors: [],
        warnings,
        record: {
            fullName,
            phone,
            email,
            gender,
            planId: plan.id,
            planName: plan.plan_name,
            startDate,
            endDate,
            totalAmount,
            amountPaid,
            discount,
            dueAmount,
            paymentStatus: dueAmount <= 0 ? 'paid' : amountPaid > 0 ? 'partial' : 'unpaid',
            paymentMethod: paymentMethod as ImportRecord['paymentMethod'],
            paymentDate,
            subscriptionStatus: endDate >= todayIso ? 'active' : 'expired',
        },
    }
}
