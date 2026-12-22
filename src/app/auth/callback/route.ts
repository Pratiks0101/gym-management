import { createClient } from "@/lib/supabase/server"
import { type EmailOtpType } from "@supabase/supabase-js"
import { NextResponse } from "next/server"

function getSafeNextPath(rawNext: string | null): string {
    if (!rawNext) return "/reset-password"
    const trimmed = rawNext.trim()
    if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
        return "/reset-password"
    }
    return trimmed
}

export async function GET(request: Request) {
    const requestUrl = new URL(request.url)
    const { searchParams } = requestUrl
    const origin = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "") || requestUrl.origin

    const code = searchParams.get("code")
    const token_hash = searchParams.get("token_hash")
    const type = searchParams.get("type") as EmailOtpType | null
    const next = getSafeNextPath(searchParams.get("next"))

    const isEmailChange =
        type === "email_change" ||
        type === "email_change_new" ||
        next.startsWith("/dashboard/settings")
    const successRedirect = isEmailChange ? `${origin}/login?email_updated=1` : `${origin}${next}`

    const supabase = await createClient()

    if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code)
        if (!error) {
            return NextResponse.redirect(successRedirect)
        }
    }

    if (token_hash && type) {
        const { error } = await supabase.auth.verifyOtp({
            type,
            token_hash,
        })
        if (!error) {
            return NextResponse.redirect(successRedirect)
        }
    }

    const errorMessage = isEmailChange
        ? "Email confirmation link is invalid or expired. Please request a new email change from Settings."
        : "Please open the password reset link in the same browser where you requested it, or request a new link."

    return NextResponse.redirect(
        `${origin}/login?error=${encodeURIComponent(errorMessage)}`
    )
}