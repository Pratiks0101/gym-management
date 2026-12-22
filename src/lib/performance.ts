const PERF_ENABLED =
    process.env.DEBUG_PERF === '1' || process.env.NODE_ENV === 'development';
const SLOW_THRESHOLD_MS = 1000;

function istStamp(): string {
    return new Date().toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour12: false,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        fractionalSecondDigits: 3,
    });
}

export async function measureAsync<T>(
    label: string,
    fn: () => Promise<T>
    ): Promise<T> {
    const startedAt = Date.now();
    let status: 'ok' | 'err' = 'ok';
    try {
        return await fn();
    } catch (err) {
        status = 'err';
        throw err;
    } finally {
        if (PERF_ENABLED) {
        const elapsedMs = Date.now() - startedAt;
        if (elapsedMs >= SLOW_THRESHOLD_MS || process.env.DEBUG_PERF === '1') {
            console.warn(`[${istStamp()} IST] [perf ${label}] ${status} ${elapsedMs}ms`);
        }
        }
    }
}