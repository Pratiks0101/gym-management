'use client'

import { useState } from 'react'
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Loader2, Eye, EyeOff } from "lucide-react"

type ResetResult = {
    error?: string
    success?: string
    message?: string
}

type LoginActionResult = {
    error?: string
}

type LoginFormProps = {
    loginAction: (formData: FormData) => Promise<void | LoginActionResult>
    requestPasswordResetAction?: (email: string) => Promise<ResetResult>
    error?: string
}

export function LoginForm({ loginAction, requestPasswordResetAction, error }: LoginFormProps) {
    const [isLoading, setIsLoading] = useState(false)
    const [showPassword, setShowPassword] = useState(false)
    const [isForgetPasswordMode, setIsForgetPasswordMode] = useState(false)
    const [resetEmail, setResetEmail] = useState('')
    const [resetMessage, setResetMessage] = useState('')
    const [resetError, setResetError] = useState('')
    const [isSendingResetEmail, setIsSendingResetEmail] = useState(false)
    const [loginError, setLoginError] = useState(error ?? '')
    const [previousError, setPreviousError] = useState(error)

    if (error !== previousError) {
        setPreviousError(error)
        setIsLoading(false)
        if (error) {
            setLoginError(error)
            if (typeof window !== 'undefined') {
                const url = new URL(window.location.href)
                if (url.searchParams.has('error') || url.searchParams.has('reset')) {
                    url.searchParams.delete('error')
                    url.searchParams.delete('reset')
                    window.history.replaceState(null, '', url.pathname + url.search)
                }
            }
        }
    }

    const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
        e.preventDefault()
        setIsLoading(true)
        setLoginError('')

        const formData = new FormData(e.currentTarget)
        try {
            const result = await loginAction(formData)
            if (result?.error) {
                setLoginError(result.error)
            }
        } catch (err) {
            const digest =
                typeof err === 'object' && err !== null && 'digest' in err
                    ? String((err as { digest?: unknown }).digest ?? '')
                    : ''
            if (digest.startsWith('NEXT_REDIRECT') || digest.startsWith('NEXT_HTTP_ERROR_FALLBACK')) {
                throw err
            }
            console.error(err)
            setLoginError('An error occurred while logging in.')
        } finally {
            setIsLoading(false)
        }
    }

    const handlePasswordReset = async (e: React.SubmitEvent<HTMLFormElement>) => {
        e.preventDefault()
        setResetMessage('')
        setResetError('')

        if (!requestPasswordResetAction) {
            setResetError('Password reset action is not available.')
            setIsSendingResetEmail(false)
            return
        }

        setIsSendingResetEmail(true)

        try {
            const result = await requestPasswordResetAction?.(resetEmail)
            if (result?.error) {
                setResetError(result.error)
            } else if (result?.success) {
                setResetMessage(result.success)
            } else if (result?.message) {
                setResetMessage(result.message)
            }
        } catch (err) {
            console.error(err)
            setResetError('An error occurred while requesting password reset.')
        } finally {
            setIsSendingResetEmail(false)
            setIsLoading(false)
        }
    }

    if (isForgetPasswordMode) {
        return (
            <form key="forget-password-form" onSubmit={handlePasswordReset} className="space-y-4">
                <div className="space-y-2">
                    <Label htmlFor="resetEmail">Registered Email</Label>
                    <Input
                        id="resetEmail"
                        name="resetEmail"
                        type="email"
                        placeholder="Enter your registered email"
                        value={resetEmail}
                        onChange={(e) => setResetEmail(e.target.value)}
                        required
                    />
                </div>
                {resetError && (
                    <p className="text-sm text-destructive">{resetError}</p>
                )}
                {resetMessage && (
                    <p className="text-sm text-emerald-600 dark:text-emerald-400">{resetMessage}</p>
                )}

                <Button
                    type="submit"
                    disabled={isSendingResetEmail}
                    className="w-full mt-2 cursor-pointer flex items-center justify-center gap-2"
                >
                    {isSendingResetEmail ? (
                        <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Sending Reset Email...</span>
                        </>
                    ) : (
                        <span>Send Reset Email</span>
                    )}
                </Button>

                <button
                    type="button"
                    onClick={() => {
                        setIsForgetPasswordMode(false)
                        setResetEmail('')
                        setResetMessage('')
                        setResetError('')
                    }}
                    className="w-full mt-2 text-sm text-primary underline cursor-pointer"
                >
                    Back to Login
                </button>
            </form>
        )
    }

    return (
        <form key="login-form" method="post" onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                    id="email"
                    name="email"
                    type="email"
                    placeholder="xyz@email.com"
                    onChange={() => {
                        if (isLoading) setIsLoading(false)
                        if (loginError) setLoginError('')
                    }}
                    required
                />
            </div>

            <div className="space-y-2">
                <div className="flex justify-between items-center">
                    <Label htmlFor="password">Password</Label>
                    <button
                        type="button"
                        onClick={() => {
                            setIsForgetPasswordMode(true)
                            setResetError('')
                            setResetMessage('')
                        }}
                        className="text-sm text-primary underline cursor-pointer"
                    >
                        Forgot Password?
                    </button>
                </div>
                <div className="relative">
                    <Input
                        id="password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        className="pr-10"
                        onChange={() => {
                            if (isLoading) setIsLoading(false)
                            if (loginError) setLoginError('')
                        }}
                        required
                    />
                    <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                        {showPassword ? (
                            <EyeOff className="w-4 h-4" />
                        ) : (
                            <Eye className="w-4 h-4" />
                        )}
                    </button>
                </div>
            </div>

            {loginError && (
                <p className="text-sm text-destructive">{loginError}</p>
            )}

            <Button
                type="submit"
                disabled={isLoading}
                className="w-full mt-2 cursor-pointer flex items-center justify-center gap-2"
            >
                {isLoading ? (
                    <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Signing In...</span>
                    </>
                ) : (
                    <span>Sign In</span>
                )}
            </Button>
        </form>
    )
}