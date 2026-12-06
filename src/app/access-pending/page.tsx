import Link from "next/link"
import { LogoutButton } from "@/components/auth/Logout"

export default function AccessPendingPage() {
    return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
            <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center space-y-4">
                <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                Access Pending or Inactive
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                Your account does not have an active gym or staff assignment yet. Please contact your gym owner or sign in with an authorized account.
                </p>
                <div className="flex items-center justify-center gap-3 pt-2">
                <Link
                    href="/login"
                    className="px-4 py-2 rounded-lg text-sm font-medium bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200"
                >
                    Back to Login
                </Link>
                <LogoutButton isIconOnly={false} />
                </div>
            </div>
    </div>
    )
}