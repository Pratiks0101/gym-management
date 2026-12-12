'use client'

import { useState } from 'react'
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Loader2 } from "lucide-react"

type SignUpFormProps = {
    signupAction: (formData: FormData) => Promise<void | { error?: string }>
}

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/

function validateEmailInput(rawEmail: string): string | null {
    const email = rawEmail.trim().toLowerCase()
    if (!email) return 'Please enter an email address.'
    if (email.includes(' ')) return 'Email address cannot contain spaces.'
    if (!EMAIL_REGEX.test(email)) return 'Please enter a valid email address.'
    return null
}

export function SignUpForm({ signupAction }: SignUpFormProps) {
    const [isLoading, setIsLoading] = useState(false)
    const [emailError, setEmailError] = useState<string | null>(null)

    const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
        e.preventDefault()
        setEmailError(null)

        const formData = new FormData(e.currentTarget)
        const rawEmail = String(formData.get('email') || '')
        const validateMsg = validateEmailInput(rawEmail)
        
        if (validateMsg) {
            setEmailError(validateMsg)
            return
        }

        formData.set('email', rawEmail.trim().toLowerCase())
        setIsLoading(true)

        try {
            const res = await signupAction(formData)
            if (res && typeof res === 'object' && 'error' in res && res.error) {
                setEmailError(res.error)
                setIsLoading(false)
            }
        } catch (error) {
            console.error(error)
            setIsLoading(false)
        }
    }

    return (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div className="space-y-2">
                <Label htmlFor="gymName">Gym Name</Label>
                <Input
                    id="gymName"
                    name="gymName"
                    type="text"
                    placeholder="Fitness Hub"
                    required
                />
            </div>

            <div className="space-y-2">
                <Label htmlFor="phone">Phone Number</Label>
                <Input 
                    id="phone"
                    name="phone"
                    type="tel"
                    placeholder="9876543210"
                    required
                />
            </div>

            <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input 
                    id="email"
                    name="email"
                    type="email"
                    placeholder="xyz@email.com"
                    aria-invalid={Boolean(emailError)}
                    onChange={() => {
                        if (emailError) setEmailError(null)
                    }}
                    required
                />
                {emailError && (
                    <p className="text-xs font-medium text-destructive">
                        {emailError}
                    </p>
                )}
            </div>

            <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <Input 
                    id="password"
                    name="password"
                    type="password"
                    minLength={6}
                    required
                />
            </div>

            <Button 
                type="submit" 
                disabled={isLoading}
                className="w-full mt-2 cursor-pointer flex items-center justify-center gap-2"
            >
                {isLoading ? (
                    <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Setting up Gym...</span>
                    </>
                ) : (
                    <span>Register Gym</span>
                )}
            </Button>
        </form>
    )
}