export class StallTimeoutError extends Error {
    readonly label: string
    readonly timeoutMs: number

    constructor(label: string, timeoutMs: number) {
        super(`[stall:${label}] Timed out after ${timeoutMs}ms`)
        this.name = 'StallTimeoutError'
        this.label = label
        this.timeoutMs = timeoutMs
    }
}

export async function withTimeout<T>(
    promise: PromiseLike<T>,
    timeoutMs: number,
    label: string
): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new StallTimeoutError(label, timeoutMs)), timeoutMs)
    })

    try {
        return await Promise.race([Promise.resolve(promise), timeoutPromise])
    } finally {
        if (timer) clearTimeout(timer)
    }
}

export function logStall(params: {
    scope: string
    stage: string
    timeoutMs?: number
    err: unknown
    userGuidance: string
    isReadStall?: boolean
}) {
    const isTimeout = params.err instanceof StallTimeoutError
    const detail = params.err instanceof Error ? params.err.message : String(params.err)
    const line = `[stall:${params.scope}] stage=${params.stage} timeout=${isTimeout} limitMs=${params.timeoutMs ?? 'n/a'} reason="${detail}" | guidance="${params.userGuidance}"`

    if (params.isReadStall && isTimeout) {
        console.warn(line)
        return
    }
    console.error(line)
}

export async function safeQueryWithFallback<T>(params: {
    scope: string
    stage: string
    timeoutMs: number
    run: () => PromiseLike<{ data: T | null; error: { message?: string } | null }>
    fallback: T
    userMessage: string
    userGuidance: string
}): Promise<{ data: T; error: string | null; timedOut: boolean }> {
    try {
        const res = await withTimeout(params.run(), params.timeoutMs, `${params.scope}.${params.stage}`)
        if (res.error) {
            logStall({
                scope: params.scope,
                stage: params.stage,
                timeoutMs: params.timeoutMs,
                err: res.error.message,
                userGuidance: params.userGuidance,
                isReadStall: true,
            })
            return { data: params.fallback, error: params.userMessage, timedOut: false }
        }
        return { data: res.data ?? params.fallback, error: null, timedOut: false }
    } catch (err) {
        const timedOut = err instanceof StallTimeoutError
        logStall({
            scope: params.scope,
            stage: params.stage,
            timeoutMs: params.timeoutMs,
            err,
            userGuidance: params.userGuidance,
            isReadStall: true,
        })
        return { data: params.fallback, error: params.userMessage, timedOut }
    }
}