import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { measureAsync } from "@/lib/performance";

const AUTH_GET_CLAIMS_TIMEOUT_MS = 4000;

async function withTimeout<T>(promise: PromiseLike<T>, ms: number, label: string): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
            reject(new Error(`[proxy] ${label} timed out after ${ms}ms`));
        }, ms);
    });

    try {
        return await Promise.race([Promise.resolve(promise), timeoutPromise]);
    } finally {
        if (timer) clearTimeout(timer);
    }
}

export async function proxy(request: NextRequest) {
    let supabaseResponse = NextResponse.next({
        request,
    });

    if (request.method === "POST") {
        return supabaseResponse;
    }

    const hasAuthCookie = request.cookies.getAll().some((c) => c.name.includes("auth-token"));
    if (!hasAuthCookie && request.nextUrl.pathname.startsWith("/dashboard")) {
        return supabaseResponse;
    }

    const supabase = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
            cookies: {
                getAll() {
                    return request.cookies.getAll();
                },
                setAll(cookiesToSet, headers) {
                    cookiesToSet.forEach(({ name, value }) =>
                        request.cookies.set(name, value)
                    );
                    supabaseResponse = NextResponse.next({
                        request,
                    });
                    cookiesToSet.forEach(({ name, value, options }) =>
                        supabaseResponse.cookies.set(name, value, options)
                    );
                    Object.entries(headers).forEach(([key, value]) =>
                        supabaseResponse.headers.set(key, value)
                    );
                },
            },
        }
    );

    // Refresh session on page navigations (GET/HEAD) with a 4s stall guard
    try {
        await measureAsync("proxy.getClaims", () =>
            withTimeout(supabase.auth.getClaims(), AUTH_GET_CLAIMS_TIMEOUT_MS, "getClaims")
        );
    } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        console.warn(
            `[proxy-stall] path=${request.nextUrl.pathname} reason="${reason}" | user_guidance="Auth session check delayed; proceeding so page/auth-context can retry or reload."`
        );
    }

    return supabaseResponse;
}

export const config = {
    matcher: ["/dashboard", "/dashboard/:path*", "/auth/callback"],
};