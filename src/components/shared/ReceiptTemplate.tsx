'use client'

import { useState } from 'react'
import Image from 'next/image'
import { getInitials } from '@/lib/utils'

export type ReceiptLineItem = {
    qty: number
    description: string
    unitCost: number
    amount: number
}

export type ReceiptTemplateProps = {
    id?: string
    gymName: string
    logoUrl?: string | null
    showLogo?: boolean
    address?: string
    phone?: string
    gstNumber?: string | null
    receiptNumber: string
    receiptDate: string
    paymentMode: string
    validFrom?: string
    validUntil?: string
    memberName: string
    memberPhone?: string
    memberEmail?: string
    items: ReceiptLineItem[]
    subtotalAmount?: number
    discountAmount?: number
    totalAmount: number
    dueAmount?: number
    notes?: string
    footerBanner?: string
}

function formatINR(value: number): string {
    return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 2,
    }).format(value)
}

export function ReceiptTemplate({
    id = 'printable-receipt',
    gymName,
    logoUrl,
    showLogo = true,
    address,
    phone,
    gstNumber,
    receiptNumber,
    receiptDate,
    paymentMode,
    validFrom,
    validUntil,
    memberName,
    memberPhone,
    memberEmail,
    items,
    subtotalAmount,
    discountAmount = 0,
    totalAmount,
    dueAmount = 0,
    notes,
    footerBanner = 'Thank you for training with us!',
}: ReceiptTemplateProps) {
    const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null)
    const logoFailed = Boolean(logoUrl) && failedLogoUrl === logoUrl

    const canShowLogo = Boolean(showLogo && logoUrl && !logoFailed)
    const initials = getInitials(gymName || 'Gym')

    const emptyRowCount = Math.max(0, 3 - items.length)
    const computedSubtotal =
        subtotalAmount ?? items.reduce((sum, item) => sum + item.amount, 0)

    return (
        <div
            id={id}
            style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}
            className="receipt-sheet w-full min-w-0 overflow-hidden bg-white text-slate-900 border border-slate-300 shadow-sm p-4 sm:p-5 space-y-3 select-none"
        >
            {/* Top Header */}
            <div className="flex items-start justify-between gap-4 min-w-0">
                <div className="text-left space-y-2 shrink-0">
                    <h2 className="text-base font-black tracking-tight text-slate-900 uppercase leading-none">
                        Receipt
                    </h2>

                    {canShowLogo && logoUrl ? (
                        <Image
                            src={logoUrl}
                            alt={gymName || 'Gym Logo'}
                            width={60}
                            height={60}
                            unoptimized
                            // crossOrigin="anonymous"
                            onError={() => setFailedLogoUrl(logoUrl ?? null)}
                            style={{ width: '60px', height: '60px', minWidth: '60px', minHeight: '60px' }}
                            className="w-15 h-15 rounded-full object-cover border border-slate-300"
                        />
                    ) : (
                        <div
                            style={{ width: '60px', height: '60px', minWidth: '60px', minHeight: '60px' }}
                            className="w-15 h-15 rounded-full bg-slate-700 text-white font-bold text-base flex items-center justify-center"
                        >
                            <span>{initials}</span>
                        </div>
                    )}
                </div>

                <div className="text-right min-w-0 max-w-[65%] space-y-0.5">
                    <h3 className="text-lg font-extrabold text-slate-900 wrap-break-word">
                        {gymName.trim() || 'Your Gym Name'}
                    </h3>
                    {address?.trim() && (
                        <p className="text-xs text-slate-600 whitespace-pre-line leading-relaxed wrap-break-word">
                            {address.trim()}
                        </p>
                    )}
                    {phone?.trim() && (
                        <p className="text-xs text-slate-600 wrap-break-word">{phone.trim()}</p>
                    )}
                    {gstNumber?.trim() && (
                        <p className="text-xs font-mono font-semibold text-slate-800 pt-0.5 break-all">
                            GSTIN: {gstNumber.trim().toUpperCase()}
                        </p>
                    )}
                </div>
            </div>

            {/* Metadata Grid: Left = Receipt Date & Receipt No., Right = Member Details + Subtle Payment Mode */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-stretch min-w-0">
                <div className="sm:col-span-6 min-w-0 border border-slate-400 text-xs flex flex-col justify-between text-left overflow-hidden">
                    <div className="grid grid-cols-[96px_minmax(0,1fr)] border-b border-slate-400 flex-1 min-w-0">
                        <div className="bg-teal-700/20 font-bold text-slate-900 px-2.5 py-1.5 border-r border-slate-400 whitespace-nowrap flex items-center">
                            Receipt Date
                        </div>
                        <div className="min-w-0 px-2.5 py-1.5 font-semibold text-slate-800 flex items-center justify-end text-right wrap-break-word">
                            {receiptDate || '—'}
                        </div>
                    </div>

                    <div className="grid grid-cols-[96px_minmax(0,1fr)] flex-1 min-w-0">
                        <div className="bg-teal-700/20 font-bold text-slate-900 px-2.5 py-1.5 border-r border-slate-400 whitespace-nowrap flex items-center">
                            Receipt No.
                        </div>
                        <div className="min-w-0 px-2.5 py-1.5 font-mono font-semibold text-slate-900 flex items-center justify-end text-right break-all leading-tight">
                            {receiptNumber}
                        </div>
                    </div>
                </div>

                <div className="sm:col-span-6 min-w-0 border border-slate-400 text-xs flex flex-col justify-between text-left overflow-hidden">
                    <div className="min-w-0">
                        <div className="bg-teal-700/25 font-bold text-slate-900 px-3 py-1.5 border-b border-slate-400 text-left">
                            Member Details
                        </div>
                        <div className="divide-y divide-slate-200 min-w-0">
                            <div className="px-3 py-1 font-semibold text-slate-900 wrap-break-word">
                                {memberName}
                            </div>
                            {memberPhone && (
                                <div className="px-3 py-1 text-slate-700 wrap-break-word">
                                    {memberPhone}
                                </div>
                            )}
                            {memberEmail && (
                                <div className="px-3 py-1 text-slate-700 break-all">
                                    {memberEmail}
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-300 space-y-1 text-[11px] text-slate-600 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                            <span className="whitespace-nowrap">
                                Payment Mode: <strong className="text-slate-900">{paymentMode}</strong>
                            </span>
                        </div>

                        {(validFrom || validUntil) && (
                            <div className="flex items-center justify-between gap-3">
                                <span className="whitespace-nowrap">
                                    {validFrom ? (
                                        <>
                                            Valid From: <strong className="text-slate-900 tabular-nums">{validFrom}</strong>
                                        </>
                                    ) : null}
                                </span>
                                <span className="whitespace-nowrap text-right">
                                    {validUntil ? (
                                        <>
                                            Valid Till: <strong className="text-slate-900 tabular-nums">{validUntil}</strong>
                                        </>
                                    ) : null}
                                </span>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Itemized Table */}
            <div className="border border-slate-400 overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                    <thead>
                        <tr className="bg-teal-700/25 text-slate-900 font-bold border-b border-slate-400">
                            <th className="py-1.5 px-2 text-center border-r border-slate-400 w-12">
                                Qty
                            </th>
                            <th className="py-1.5 px-3 text-left border-r border-slate-400">
                                Description
                            </th>
                            <th className="py-1.5 px-2.5 text-right border-r border-slate-400 w-28 whitespace-nowrap">
                                Rate
                            </th>
                            <th className="py-1.5 px-2.5 text-right w-28 whitespace-nowrap">
                                Amount
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {items.map((item, idx) => (
                            <tr
                                key={idx}
                                className="border-b border-dashed border-slate-300 text-slate-800"
                            >
                                <td className="py-1.5 px-2 text-center border-r border-slate-400">
                                    {item.qty}
                                </td>
                                <td className="py-1.5 px-3 border-r border-slate-400 font-medium text-left wrap-break-word">
                                    {item.description}
                                </td>
                                <td className="py-1.5 px-2.5 text-right border-r border-slate-400 bg-teal-700/10 whitespace-nowrap">
                                    {formatINR(item.unitCost)}
                                </td>
                                <td className="py-1.5 px-2.5 text-right font-semibold bg-teal-700/10 whitespace-nowrap">
                                    {formatINR(item.amount)}
                                </td>
                            </tr>
                        ))}

                        {Array.from({ length: emptyRowCount }).map((_, idx) => (
                            <tr
                                key={`empty-${idx}`}
                                className="border-b border-dashed border-slate-300 last:border-b-0 h-5"
                            >
                                <td className="border-r border-slate-400" />
                                <td className="border-r border-slate-400" />
                                <td className="border-r border-slate-400 bg-teal-700/10" />
                                <td className="bg-teal-700/10" />
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {/* Bottom Section: Notes (Left) + Totals with Discount & Due (Right) */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start min-w-0">
                <div className="sm:col-span-6 min-w-0 border border-slate-400 text-xs min-h-16 flex flex-col text-left overflow-hidden">
                    <div className="bg-teal-700/25 font-bold text-slate-900 px-2.5 py-1 border-b border-slate-400">
                        Notes
                    </div>
                    <div className="p-2.5 text-slate-700 leading-snug flex-1 whitespace-pre-line wrap-break-word">
                        {notes?.trim() || 'Membership fee received with thanks.'}
                    </div>
                </div>

                <div className="sm:col-span-6 min-w-0 border border-slate-400 text-xs overflow-hidden">
                    <div className="grid grid-cols-12 border-b border-slate-400">
                        <div className="col-span-6 px-2.5 py-1 text-left font-bold text-slate-900 border-r border-slate-400 whitespace-nowrap">
                            Subtotal
                        </div>
                        <div className="col-span-6 px-2.5 py-1 text-right font-medium text-slate-800 whitespace-nowrap">
                            {formatINR(computedSubtotal)}
                        </div>
                    </div>

                    {discountAmount > 0 && (
                        <div className="grid grid-cols-12 border-b border-slate-400">
                            <div className="col-span-6 px-2.5 py-1 text-left font-bold text-slate-900 border-r border-slate-400 whitespace-nowrap">
                                Discount
                            </div>
                            <div className="col-span-6 px-2.5 py-1 text-right font-medium text-emerald-700 whitespace-nowrap">
                                -{formatINR(discountAmount)}
                            </div>
                        </div>
                    )}

                    <div className="grid grid-cols-12 bg-teal-700/25 border-b border-slate-400 last:border-b-0">
                        <div className="col-span-6 px-2.5 py-1.5 text-left font-extrabold text-slate-900 border-r border-slate-400 whitespace-nowrap">
                            Total Paid
                        </div>
                        <div className="col-span-6 px-2.5 py-1.5 text-right font-extrabold text-slate-900 whitespace-nowrap">
                            {formatINR(totalAmount)}
                        </div>
                    </div>

                    {dueAmount > 0 && (
                        <div className="grid grid-cols-12 bg-amber-50">
                            <div className="col-span-6 px-2.5 py-1 text-left font-bold text-amber-900 border-r border-slate-400 whitespace-nowrap">
                                Balance Due
                            </div>
                            <div className="col-span-6 px-2.5 py-1 text-right font-extrabold text-amber-900 whitespace-nowrap">
                                {formatINR(dueAmount)}
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Footer Banner */}
            {footerBanner?.trim() && (
                <div className="bg-teal-700/30 border border-slate-400 py-1.5 px-3 text-center text-xs sm:text-sm font-extrabold text-slate-900 wrap-break-word">
                    {footerBanner.trim()}
                </div>
            )}
        </div>
    )
}