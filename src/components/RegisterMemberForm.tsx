'use client'

import React, { useState, useRef } from "react"
import PhotoUpload from "./PhotoUpload"
import { addMember, type DuplicateMemberMatch } from "@/app/actions/members"
import { PostPaymentDialog, type PostPaymentReceiptData } from "@/components/shared/PostPaymentDialog"
import { formatIsoToDDMMYYYY, getLocalTodayIso } from "@/lib/dates"
import { AlertTriangle, Loader2 } from "lucide-react"

type Plan = {
    id: string | number
    plan_name: string
    price: number | string
    duration_months: number
}

type RegisterMemberFormProp = {
    plans: Plan[]
}

export default function RegisterMemberForm({ plans }: RegisterMemberFormProp) {
    const [selectedFile, setSelectedFile] = useState<File | null>(null)
    const [loading, setLoading] = useState(false)
    const [uploadKey, setUploadKey] = useState(0)
    const [selectedPlanId, setSelectedPlanId] = useState<string>("")
    const [discount, setDiscount] = useState<number | string>("")
    const [amountPaidOverride, setAmountPaidOverride] = useState<number | string | null>(null)

    const [receiptOpen, setReceiptOpen] = useState(false)
    const [receiptData, setReceiptData] = useState<PostPaymentReceiptData | null>(null)

    const [duplicateWarning, setDuplicateWarning] = useState<{
        message: string
        matches: DuplicateMemberMatch[]
    } | null>(null)

    const nameInputRef = useRef<HTMLInputElement>(null)
    const formRef = useRef<HTMLFormElement>(null)

    const foundPlan = plans.find((p) => String(p.id) === selectedPlanId)
    const planPrice = Math.max(0, Number(foundPlan?.price || 0))
    const numDiscount = Math.min(planPrice, Math.max(0, Number(discount || 0)))
    const finalTotal = Math.max(0, planPrice - numDiscount)
    const amountPaid = foundPlan ? (amountPaidOverride ?? finalTotal) : ""
    const numPaid = amountPaid === "" ? 0 : Math.max(0, Number(amountPaid))
    const calculatedDue = Math.max(0, finalTotal - numPaid)

    const handleDiscountChange = (valStr: string) => {
        if (valStr === '') {
            setDiscount('')
            setAmountPaidOverride(null)
            return
        }
        const parsed = Math.max(0, Number(valStr))
        const clamped = Number.isFinite(parsed) ? Math.min(planPrice, parsed) : 0
        setDiscount(clamped)
        setAmountPaidOverride(null)
    }

    const resetFormAndFocus = () => {
        formRef.current?.reset()
        setSelectedFile(null)
        setSelectedPlanId("")
        setDiscount("")
        setAmountPaidOverride(null)
        setDuplicateWarning(null)
        setUploadKey((prevKey) => prevKey + 1)
        setTimeout(() => {
            nameInputRef.current?.focus()
        }, 100)
    }

    const handleCloseReceipt = () => {
        setReceiptOpen(false)
        resetFormAndFocus()
    }

    const submitRegistration = async (forceDuplicate: boolean) => {
        const form = formRef.current
        if (!form) return

        setLoading(true)
        setDuplicateWarning(null)

        const formData = new FormData(form)

        if (selectedFile) {
            formData.append('avatar_file', selectedFile)
        }
        if (forceDuplicate) {
            formData.set('confirm_duplicate', 'true')
        }

        try {
            const t0 = performance.now()
            const result = await addMember(formData)
            const t1 = performance.now()
            console.log(`addMember API call took ${(t1 - t0).toFixed(0)} ms`)

            if (!result.success && result.duplicateWarning) {
                setDuplicateWarning({
                    message: result.message,
                    matches: result.matches,
                })
                return
            }
            if (result.success) {
                if (result.receipt) {
                    setReceiptData(result.receipt)
                    setReceiptOpen(true)
                } else {
                    resetFormAndFocus()
                    alert('Member registered successfully!')
                }
            }
        } catch (error: unknown) {
            console.error(error)
            alert(error instanceof Error ? error.message : 'Failed to register member')
        } finally {
            setLoading(false)
        }
    }

    const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
        e.preventDefault()
        await submitRegistration(false)
    }

    return (
        <>
            <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
                <PhotoUpload
                    key={uploadKey}
                    disabled={loading}
                    onImageSelected={(file) => setSelectedFile(file)}
                />

                {/* Full Name */}
                <div>
                    <label htmlFor="full_name" className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">
                        Full Name *
                    </label>
                    <input
                        type="text"
                        id="full_name"
                        name="full_name"
                        ref={nameInputRef}
                        disabled={loading}
                        placeholder="Enter Full Name"
                        required
                        onChange={() => {
                            if (duplicateWarning) setDuplicateWarning(null)
                        }}
                        className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg p-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                </div>

                {/* Phone Number */}
                <div>
                    <label htmlFor="phone" className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">
                        Phone Number *
                    </label>
                    <input
                        type="tel"
                        id="phone"
                        name="phone"
                        disabled={loading}
                        placeholder="Enter Phone Number"
                        required
                        onChange={() => {
                            if (duplicateWarning) setDuplicateWarning(null)
                        }}
                        className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg p-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                </div>

                {/* Email & Gender */}
                <div className="grid grid-cols-3 gap-3">
                    <div className="col-span-2">
                        <label htmlFor="email" className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">
                            Email (Optional)
                        </label>
                        <input
                            type="email"
                            id="email"
                            name="email"
                            disabled={loading}
                            placeholder="xyzabc@gmail.com"
                            className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg p-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:opacity-60 disabled:cursor-not-allowed"
                        />
                    </div>

                    <div>
                        <label htmlFor="gender" className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">
                            Gender
                        </label>
                        <select
                            name="gender"
                            id="gender"
                            disabled={loading}
                            className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg p-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                            <option value="male">Male</option>
                            <option value="female">Female</option>
                            <option value="other">Other</option>
                        </select>
                    </div>
                </div>

                {/* Plan Selection */}
                <div>
                    <label
                        htmlFor="plan_id"
                        className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300"
                    >
                        Select Plan *
                    </label>
                    <select
                        name="plan_id"
                        id="plan_id"
                        value={selectedPlanId}
                        disabled={loading}
                        onChange={(e) => {
                            setSelectedPlanId(e.target.value)
                            setDiscount("")
                            setAmountPaidOverride(null)
                        }}
                        required
                        className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg p-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                        <option value="">Select a plan...</option>
                        {plans.map((plan) => (
                            <option key={plan.id} value={plan.id}>
                                {plan.plan_name} - ₹{plan.price} ({plan.duration_months} mo)
                            </option>
                        ))}
                    </select>
                </div>

                {/* Joining Date */}
                <div>
                    <label
                        htmlFor="start_date"
                        className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300"
                    >
                        Joining Date
                    </label>
                    <input
                        type="date"
                        id="start_date"
                        name="start_date"
                        disabled={loading}
                        defaultValue={getLocalTodayIso()}
                        className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg p-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                </div>

                {/* Payment Breakdown Card */}
                {selectedPlanId && (
                    <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700/80 space-y-3">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Payment Summary
                        </h3>

                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label
                                    htmlFor="discount"
                                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                                >
                                    Discount (₹)
                                </label>
                                <input
                                    type="number"
                                    name="discount"
                                    id="discount"
                                    min="0"
                                    max={planPrice}
                                    disabled={loading}
                                    placeholder="0"
                                    value={discount}
                                    onChange={(e) => handleDiscountChange(e.target.value)}
                                    className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg p-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:opacity-60 disabled:cursor-not-allowed"
                                />
                            </div>

                            <div>
                                <label
                                    htmlFor="amount_paid"
                                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1 shrink-0"
                                >
                                    Amount Paid (₹) *
                                </label>
                                <input
                                    type="number"
                                    name="amount_paid"
                                    id="amount_paid"
                                    min="0"
                                    disabled={loading}
                                    placeholder="0"
                                    value={amountPaid}
                                    onChange={(e) => {
                                        const val = e.target.value
                                        if (val === "") {
                                            setAmountPaidOverride("")
                                        } else {
                                            const parsed = Math.max(0, Number(val))
                                            setAmountPaidOverride(Number.isFinite(parsed) ? parsed : 0)
                                        }
                                    }}
                                    className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg p-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:opacity-60 disabled:cursor-not-allowed"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3 pt-1">
                            <div>
                                <label
                                    htmlFor="payment_method"
                                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                                >
                                    Payment Method
                                </label>
                                <select
                                    name="payment_method"
                                    id="payment_method"
                                    disabled={loading}
                                    defaultValue="upi"
                                    className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg p-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:opacity-60 disabled:cursor-not-allowed"
                                >
                                    <option value="upi">UPI</option>
                                    <option value="cash">Cash</option>
                                    <option value="card">Card</option>
                                </select>
                            </div>

                            <div className="flex flex-col justify-end text-right space-y-1">
                                <div className="text-xs font-black text-slate-800 dark:text-slate-200">
                                    Final Total: <span className="font-bold text-slate-900 dark:text-white">₹{finalTotal}</span>
                                </div>
                                <div className="text-xs font-black text-slate-600 dark:text-slate-300">
                                    Pending Due:{" "}
                                    <span className={`font-bold ${calculatedDue > 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                                        ₹{calculatedDue}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* Duplicate warning box */}
                {duplicateWarning && (
                    <div
                        role="alert"
                        className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 space-y-3"
                    >
                        <div className="flex items-start gap-2.5">
                            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                            <div className="space-y-1 text-xs sm:text-sm">
                                <p className="font-bold text-amber-950 dark:text-amber-100">
                                    Possible Duplicate Member
                                </p>
                                <p className="text-amber-900 dark:text-amber-200">
                                    {duplicateWarning.message}
                                </p>
                            </div>
                        </div>

                        <div className='space-y-2'>
                            {duplicateWarning.matches.map((match) => (
                                <div
                                    key={match.id}
                                    className='px-3 py-2 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-amber-200 dark:border-amber-800/70 text-xs flex flex-wrap items-center justify-between gap-2'
                                >
                                    <div>
                                        <span className="font-semibold text-slate-900 dark:text-white">
                                            {match.full_name}
                                        </span>
                                        <span className="text-slate-500 dark:text-slate-400">
                                            {" "} • {match.phone}
                                        </span>
                                    </div>
                                    <div className='text-slate-700 dark:text-slate-300'>
                                        {match.latestSubscription ? (
                                            <span>
                                                Sub: <strong className="capitalize">
                                                    {match.latestSubscription.status || '-'}
                                                </strong>
                                                {" "} • Valid Till: <strong>{match.latestSubscription.end_date ? formatIsoToDDMMYYYY(match.latestSubscription.end_date) : '-'}</strong>
                                            </span>
                                        ) : (
                                            <span>
                                                Member: <strong className="capitalize">{match.status || 'active'}</strong>
                                            </span>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>

                        <div className='flex flex-wrap items-center justify-end gap-2.5 pt-1'>
                            <button
                                type="button"
                                disabled={loading}
                                onClick={() => setDuplicateWarning(null)}
                                className='px-3.5 py-2 rounded-lg text-xs font-semibold border border-amber-400 dark:border-amber-600 text-amber-950 dark:text-amber-100 hover:bg-amber-100/70 dark:hover:bg-amber-900/50 transition-colors cursor-pointer disabled:opacity-50'
                            >
                                Cancel / Review
                            </button>
                            <button
                                type="button"
                                disabled={loading}
                                onClick={() => submitRegistration(true)}
                                className='px-3.5 py-2 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-white transition-colors cursor-pointer disabled:opacity-50'
                            >
                                Add Anyway
                            </button>
                        </div>
                    </div>
                )}

                {/* Submit Button */}
                <button
                    type="submit"
                    disabled={loading}
                    className="w-full flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold py-2.5 rounded-lg text-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
                >
                    {loading ? (
                        <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Registering...</span>
                        </>
                    ) : (
                        <span>Register Member</span>
                    )}
                </button>
            </form>

            <PostPaymentDialog
                open={receiptOpen}
                onClose={handleCloseReceipt}
                receipt={receiptData}
                mode='created'
                isRegistration={true}
            />
        </>
    )
}