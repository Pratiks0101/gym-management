export type SubscriptionDateResult = {
    startIso: string,
    endDateIso: string
    nextCycleStartIso: string
    startDDMMYYYY: string
    endDateDDMMYYYY: string
    nextCycleStartDDMMYYYY: string
};

export function parseDDMMYYYYToIso(ddmmyyyy: string): string {
    const parts = ddmmyyyy.trim().split('/');
    if (parts.length !== 3) {
        throw new Error('Invalid date format, expected DD/MM/YYYY');
    }
    
    const day = Number(parts[0]);
    const month = Number(parts[1]);
    const year = Number(parts[2]);

    if (
        !Number.isInteger(year) ||
        !Number.isInteger(month) ||
        !Number.isInteger(day) ||
        year < 1000 ||
        month < 1 || month > 12 ||
        day < 1 || day > 31
    ) {
        throw new Error('Invalid date values');
    }

    const utcCheck = new Date(Date.UTC(year, month - 1, day));
    if (
        utcCheck.getUTCFullYear() !== year ||
        utcCheck.getUTCMonth() !== month - 1 ||
        utcCheck.getUTCDate() !== day
    ) {
        throw new Error('Invalid date values');
    }
    const mm = String(month).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    return `${year}-${mm}-${dd}`;
}

export function formatIsoToDDMMYYYY(isoDate: string): string {
    const clean = isoDate.slice(0, 10); // YYYY-MM-DD
    const [yyyy, mm, dd] = clean.split('-');
    if (!yyyy || !mm || !dd) return isoDate;
    return `${dd}/${mm}/${yyyy}`;
}

export function getLocalTodayIso(referenceDate: Date = new Date()): string {
    const yyyy = referenceDate.getFullYear();
    const mm = String(referenceDate.getMonth() + 1).padStart(2, '0');
    const dd = String(referenceDate.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

export function getLocalTodayDDMMYYYY(referenceDate: Date = new Date()): string {
    return formatIsoToDDMMYYYY(getLocalTodayIso(referenceDate));
}

function parseIsoParts(isoDate: string): { year: number; monthIndex: number; day: number } {
    const clean = isoDate.slice(0, 10)
    const parts =clean.split('-');
    if (parts.length !== 3) {
        throw new Error(`Invalid ISO date format: ${isoDate}`);
    }
    const [y, m, d] = parts.map(Number);
    if (
        !Number.isInteger(y) ||
        !Number.isInteger(m) ||
        !Number.isInteger(d) ||
        y < 1000 ||
        m < 1 || m > 12 ||
        d < 1 || d > 31
    )
    {
        throw new Error(`Invalid ISO date values: ${isoDate}`);
    }

    const utcCheck = new Date(Date.UTC(y, m - 1, d));
    if (
        utcCheck.getUTCFullYear() !== y ||
        utcCheck.getUTCMonth() !== m - 1 ||
        utcCheck.getUTCDate() !== d
    ) {
        throw new Error(`Invalid ISO date values: ${isoDate}`);
    }

    return { year: y, monthIndex: m - 1, day: d };
}

function toIsoFromParts(year: number, monthIndex: number, day: number): string {
    const mm = String(monthIndex + 1).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    return `${year}-${mm}-${dd}`;
}

export function addDaysToIso(isoDate: string, days: number): string {
    const { year, monthIndex, day } = parseIsoParts(isoDate);
    const dt = new Date(Date.UTC(year, monthIndex, day + days));
    return toIsoFromParts(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
}

export function getIstTodayIso(referenceDate: Date = new Date()): string {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
    }).format(referenceDate);
}

export function addDaysToDDMMYYYY(ddmmyyyy: string, days: number): string {
    const iso = parseDDMMYYYYToIso(ddmmyyyy);
    return formatIsoToDDMMYYYY(addDaysToIso(iso, days));
}

export function calculateSubscriptionDatesDDMMYYYY(
    startDateInput: string,
    durationMonths: number
): SubscriptionDateResult {
    const normalizedInput = startDateInput.trim()
    const startIso = normalizedInput.includes('/') 
        ? parseDDMMYYYYToIso(normalizedInput)
        : normalizedInput.slice(0, 10);

    if (!Number.isInteger(durationMonths) || durationMonths <= 0) {
        throw new Error(`Invalid duration months: ${durationMonths}`);
    }
    
    const { year, monthIndex, day } = parseIsoParts(startIso);
    const totalMonths = monthIndex + durationMonths
    const targetYear = year + Math.floor(totalMonths / 12);
    const targetMonthIndex = ((totalMonths % 12) + 12) % 12; // Ensure positive month index

    const daysInTargetMonth = new Date(
        Date.UTC(targetYear, targetMonthIndex + 1, 0)
    ).getUTCDate();

    const clampedDay = Math.min(day, daysInTargetMonth);
    const nextCycleStartIso = toIsoFromParts(targetYear, targetMonthIndex, clampedDay);
    const endDateIso = addDaysToIso(nextCycleStartIso, - 1);

    return {
        startIso,
        endDateIso,
        nextCycleStartIso,
        startDDMMYYYY: formatIsoToDDMMYYYY(startIso),
        endDateDDMMYYYY: formatIsoToDDMMYYYY(endDateIso),
        nextCycleStartDDMMYYYY: formatIsoToDDMMYYYY(nextCycleStartIso),
    }
}