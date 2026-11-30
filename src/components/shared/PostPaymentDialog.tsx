'use client'

import React, { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { CheckCircle2, Download, Loader2, MessageCircle, Share2, X } from 'lucide-react'
import { toPng } from 'html-to-image'
import { jsPDF } from 'jspdf'
import { ReceiptTemplate, type ReceiptLineItem } from './ReceiptTemplate'
import { generatePaymentReceiptLink, generateRegistrationReceiptLink } from '@/lib/whatsapp'

export type PostPaymentReceiptData = {
    gymName: string
    logoUrl?: string | null
    showLogo?: boolean
    address?: string
    phone?: string
    gstNumber?: string | null
    footerNote?: string
    receiptNumber: string
    receiptDate: string
    paymentMode: string
    validUntil?: string
    memberName: string
    memberPhone?: string
    memberEmail?: string
    items: ReceiptLineItem[]
    subtotalAmount?: number
    discountAmount?: number
    totalAmount: number
    dueAmount?: number
}

type PostPaymentDialogProps = {
    open: boolean
    onClose: () => void
    receipt: PostPaymentReceiptData | null
    mode?: 'created' | 'reshare'
    isRegistration?: boolean
}

function sanitizeFileNamePart(value: string, fallback: string): string {
    const cleaned = value
        .trim()
        .replace(/\s+/g, '_')
        .replace(/[^a-zA-Z0-9-_]/g, '')
        .replace(/_+/g, '_')
        .replace(/^[_-]+|[_-]+$/g, '')
    return cleaned || fallback
}

function triggerBlobDownload(blob: Blob, fileName: string) {
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = fileName
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
}

async function waitForReceiptReady(container: HTMLElement, timeoutMs = 4000): Promise<void> {
    if (typeof document !== 'undefined' && 'fonts' in document && document.fonts?.ready) {
        try {
            await document.fonts.ready
        } catch {
            // Ignore font readiness errors
        }
    }

    const images = Array.from(container.getElementsByTagName('img'))
    if (images.length > 0) {
        await Promise.all(
            images.map(async (img) => {
                if (img.complete && img.naturalWidth > 0) {
                    if (typeof img.decode === 'function') {
                        try {
                            await img.decode()
                        } catch {
                            // Ignore decoding errors
                        }
                    }
                    return
                }

                await new Promise<void>((resolve) => {
                    let settled = false
                    const done = () => {
                        if (settled) return
                        settled = true
                        clearTimeout(timer)
                        img.removeEventListener('load', onLoad)
                        img.removeEventListener('error', onError)
                        resolve()
                    }
                    const onLoad = async () => {
                        if (typeof img.decode === 'function') {
                            try {
                                await img.decode()
                            } catch {
                                // Ignore decoding errors
                            }
                        }
                        done()
                    }
                    const onError = () => done()
                    const timer = setTimeout(done, timeoutMs)

                    img.addEventListener('load', onLoad, { once: true })
                    img.addEventListener('error', onError, { once: true })
                })
            })
        )
    }

    await new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
            requestAnimationFrame(() => resolve())
        })
    })
}

export function PostPaymentDialog(props: PostPaymentDialogProps) {
    if (!props.open || !props.receipt) return null
    return <PostPaymentDialogContent key={props.receipt.receiptNumber} {...props} />
}

function PostPaymentDialogContent({
    open,
    onClose,
    receipt,
    mode = 'created',
    isRegistration = false,
}: PostPaymentDialogProps) {
    const [isPrinting, setIsPrinting] = useState(false)
    const [isSharingPdf, setIsSharingPdf] = useState(false)
    const [shareFeedback, setShareFeedback] = useState<string | null>(null)
    const [preparedPdf, setPreparedPdf] = useState<{ file: File; blob: Blob } | null>(null)
    const sharingRef = useRef(false)

    useEffect(() => {
        function handleAfterPrint() {
            setIsPrinting(false)
        }
        window.addEventListener('afterprint', handleAfterPrint)
        return () => {
            window.removeEventListener('afterprint', handleAfterPrint)
        }
    }, [])

    useEffect(() => {
        if (!open) return

        function handleKeyDown(e: KeyboardEvent) {
            if (e.key === 'Escape') {
                e.preventDefault()
                setIsPrinting(false)
                onClose()
            }
        }
        window.addEventListener('keydown', handleKeyDown)
        return () => {
            window.removeEventListener('keydown', handleKeyDown)
        }
    }, [open, onClose])

    if (!open || !receipt) return null

    const currentReceipt = receipt
    const planSummary =
        currentReceipt.items.map((item) => `${item.description}: ${item.amount}`).join('\n') ||
        'Gym Membership'

    const phone = currentReceipt.memberPhone?.trim() || ''

    const linkPayload = {
        phone,
        memberName: currentReceipt.memberName,
        paidAmount: currentReceipt.totalAmount,
        planName: planSummary,
        gymName: currentReceipt.gymName,
        receiptNumber: currentReceipt.receiptNumber,
        paymentMode: currentReceipt.paymentMode,
        discountAmount: currentReceipt.discountAmount,
        dueAmount: currentReceipt.dueAmount,
        validUntil: currentReceipt.validUntil,
    }

    const whatsappUrl =
        mode === 'created' && isRegistration
            ? generateRegistrationReceiptLink(linkPayload)
            : generatePaymentReceiptLink(linkPayload)

    function handleSaveInDevice() {
        setIsPrinting(true)
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                setTimeout(() => {
                    window.print()
                }, 200)
            })
        })
    }

    async function buildReceiptPdfFile(): Promise<{ file: File; blob: Blob }> {
        const element = document.getElementById('post-payment-receipt')
        if (!element) throw new Error('Receipt element not found')

        await waitForReceiptReady(element)

        const pngOptions = {
            cacheBust: false,
            pixelRatio: 2,
            quality: 0.95,
            backgroundColor: '#ffffff',
        }

        // Single pass keeps execution well within iOS Safari's user-gesture window
        const dataUrl = await toPng(element, pngOptions)

        const img = new Image()
        img.src = dataUrl
        await new Promise<void>((resolve, reject) => {
            img.onload = () => resolve()
            img.onerror = () => reject(new Error('Failed to load rendered receipt image'))
        })

        const pdf = new jsPDF({
            orientation: img.naturalWidth > img.naturalHeight ? 'landscape' : 'portrait',
            unit: 'pt',
            format: 'a4',
        })

        const pageWidth = pdf.internal.pageSize.getWidth()
        const pageHeight = pdf.internal.pageSize.getHeight()
        const margin = 24
        const maxWidth = pageWidth - margin * 2
        const maxHeight = pageHeight - margin * 2

        const ratio = Math.min(maxWidth / img.naturalWidth, maxHeight / img.naturalHeight)
        const renderWidth = img.naturalWidth * ratio
        const renderHeight = img.naturalHeight * ratio
        const offsetX = (pageWidth - renderWidth) / 2
        const offsetY = margin

        pdf.addImage(dataUrl, 'PNG', offsetX, offsetY, renderWidth, renderHeight)

        const blob = pdf.output('blob')
        const safeReceiptNo = sanitizeFileNamePart(currentReceipt.receiptNumber, 'Receipt')
        const safeMemberName = sanitizeFileNamePart(currentReceipt.memberName, 'Member')
        const fileName = `${safeReceiptNo}_${safeMemberName}.pdf`
        const file = new File([blob], fileName, { type: 'application/pdf' })

        return { file, blob }
    }

    async function shareFileDirectly(file: File): Promise<boolean> {
        const nav = navigator as Navigator & {
            canShare?: (data: ShareData) => boolean
        }

        if (typeof nav.share !== 'function') return false
        if (nav.canShare && !nav.canShare({ files: [file] })) return false

        // Passing only `files` (and `title`) ensures iOS Safari shows WhatsApp cleanly
        await nav.share({
            title: file.name,
            files: [file],
        })
        return true
    }

    async function handleWhatsAppPdfShare() {
        if (!phone || isSharingPdf || sharingRef.current) return

        sharingRef.current = true
        setIsSharingPdf(true)
        setShareFeedback(null)

        try {
            // Reuse already-built PDF if user taps again (zero async delay = guaranteed iOS gesture)
            let asset = preparedPdf
            if (!asset) {
                asset = await buildReceiptPdfFile()
                setPreparedPdf(asset)
            }

            const shared = await shareFileDirectly(asset.file)
            if (shared) return

            // Fallback when Web Share API is unavailable (e.g., plain HTTP LAN testing or desktop)
            triggerBlobDownload(asset.blob, asset.file.name)
            setShareFeedback(
                typeof navigator.share !== 'function'
                    ? 'Direct share requires HTTPS (works in production). PDF downloaded — opening WhatsApp...'
                    : 'PDF downloaded. Opening WhatsApp message...'
            )
            window.open(whatsappUrl, '_blank', 'noopener,noreferrer')
        } catch (err: unknown) {
            if (err instanceof Error && err.name === 'AbortError') {
                return
            }
            // On iOS Safari, NotAllowedError means PDF generation exceeded the gesture window.
            // Because `preparedPdf` is now cached, tapping "Tap to Open Share Sheet" will succeed immediately.
            if (err instanceof Error && err.name === 'NotAllowedError') {
                setShareFeedback('Receipt PDF is ready! Tap "Share PDF Now" below to open the share menu.')
                return
            }
            console.error('PDF sharing failed:', err)
            setShareFeedback('Could not share PDF directly — opening WhatsApp message instead.')
            window.location.href = whatsappUrl
        } finally {
            sharingRef.current = false
            setIsSharingPdf(false)
        }
    }

    const receiptNode = (
        <ReceiptTemplate
            id="post-payment-receipt"
            gymName={currentReceipt.gymName}
            logoUrl={currentReceipt.logoUrl}
            showLogo={currentReceipt.showLogo}
            address={currentReceipt.address}
            phone={currentReceipt.phone}
            gstNumber={currentReceipt.gstNumber}
            receiptNumber={currentReceipt.receiptNumber}
            receiptDate={currentReceipt.receiptDate}
            paymentMode={currentReceipt.paymentMode}
            validUntil={currentReceipt.validUntil}
            memberName={currentReceipt.memberName}
            memberPhone={currentReceipt.memberPhone}
            memberEmail={currentReceipt.memberEmail}
            items={currentReceipt.items}
            subtotalAmount={currentReceipt.subtotalAmount}
            discountAmount={currentReceipt.discountAmount}
            totalAmount={currentReceipt.totalAmount}
            dueAmount={currentReceipt.dueAmount}
            notes={currentReceipt.footerNote}
            footerBanner={currentReceipt.footerNote}
        />
    )

    if (isPrinting && typeof document !== 'undefined') {
        return createPortal(
            <div className="print-only-root">
                {receiptNode}
            </div>,
            document.body
        )
    }

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="post-payment-dialog-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto"
        >
            <div className="w-full max-w-3xl bg-white dark:bg-slate-900 text-slate-900 dark:text-white rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-auto">
                {/* Header */}
                <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-2.5">
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <div>
                            <h2
                                id="post-payment-dialog-title"
                                className="text-sm sm:text-base font-bold"
                            >
                                {mode === 'reshare'
                                    ? `Receipt • ${currentReceipt.receiptNumber}`
                                    : 'Payment Recorded - Receipt Ready'}
                            </h2>
                            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                                {currentReceipt.memberName} • {currentReceipt.receiptNumber}
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close dialog"
                        className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Receipt Sheet */}
                <div className="p-4 sm:p-6 bg-slate-100 dark:bg-slate-950/70 max-h-[70vh] overflow-y-auto">
                    <div className="max-w-2xl mx-auto">
                        {receiptNode}
                    </div>
                </div>

                {shareFeedback && (
                    <div className="px-5 py-2.5 bg-amber-50 dark:bg-amber-950/40 border-t border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
                        {shareFeedback}
                    </div>
                )}

                {/* Footer actions */}
                <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                        Close
                    </button>

                    <div className="flex flex-wrap items-center gap-2.5">
                        <button
                            type="button"
                            onClick={handleSaveInDevice}
                            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 transition-opacity cursor-pointer"
                        >
                            <Download className="w-4 h-4" />
                            Save in Device
                        </button>

                        {phone ? (
                            <button
                                type="button"
                                onClick={handleWhatsAppPdfShare}
                                disabled={isSharingPdf}
                                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer disabled:opacity-60"
                            >
                                {isSharingPdf ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                ) : preparedPdf ? (
                                    <Share2 className="w-4 h-4" />
                                ) : (
                                    <MessageCircle className="w-4 h-4" />
                                )}
                                {isSharingPdf
                                    ? 'Preparing PDF...'
                                    : preparedPdf
                                        ? 'Share PDF Now'
                                        : 'Send on WhatsApp'}
                            </button>
                        ) : (
                            <button
                                type="button"
                                disabled
                                title="Phone number not available"
                                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-emerald-600/40 text-white/70 cursor-not-allowed"
                            >
                                <MessageCircle className="w-4 h-4" />
                                No Phone for Whatsapp
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </div>
    )
}