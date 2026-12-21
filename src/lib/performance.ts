const PERF_ENABLED =
    process.env.DEBUG_PERF === '1' || process.env.NODE_ENV === 'development';
    const SLOW_THRESHOLD_MS = 1000;

    export async function measureAsync<T>(
    label: string,
    fn: () => Promise<T>
    ): Promise<T> {
    const startedAt = Date.now();
    try {
        return await fn();
    } finally {
        if (PERF_ENABLED) {
        const elapsedMs = Date.now() - startedAt;
        if (elapsedMs >= SLOW_THRESHOLD_MS || process.env.DEBUG_PERF === '1') {
            console.warn(`[perf ${label}] ${elapsedMs}ms`);
        }
        }
    }
}