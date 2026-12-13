export async function measureAsync<T>(label: string, fn: () => Promise<T>): Promise<T> {
    const startedAt = Date.now()
    try {
        return await fn()
    } finally {
        if (process.env.NODE_ENV === 'development') {
            const elapsedMs = Date.now() - startedAt
            console.log(`[perf ${label}] ${elapsedMs}ms`)
        }
    }
}