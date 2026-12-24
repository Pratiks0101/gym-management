'use client'

import { useRef, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { QRCodeSVG } from 'qrcode.react'
import { toPng } from 'html-to-image'
import { jsPDF } from 'jspdf'
import {
    ArrowLeft,
    Download,
    FileDown,
    Loader2,
    MapPin,
    Printer,
    Settings,
    Camera,
    CheckCircle2,
} from 'lucide-react'
import { buildStaticCheckInUrl } from '@/lib/attendance-mode'
import { formatIsoToDDMMYYYY } from '@/lib/dates'

const subscribeToOrigin = () => () => {}

type Props = {
    gymId: string
    gymName: string
    gymLogoUrl: string | null
    staticQrToken: string
    staticQrRotatedAt: string | null
    isOwner: boolean
}

export function StaticQrStandeeClient({
    gymId,
    gymName,
    gymLogoUrl,
    staticQrToken,
    staticQrRotatedAt,
    isOwner,
}: Props) {
    const standeeRef = useRef<HTMLDivElement | null>(null)
    const originUrl = useSyncExternalStore(subscribeToOrigin, () => window.location.origin, () => '')
    const [exporting, setExporting] = useState<'png' | 'pdf' | null>(null)
    const [errorMsg, setErrorMsg] = useState<string | null>(null)

    const checkInUrl = originUrl ? buildStaticCheckInUrl(originUrl, gymId, staticQrToken) : ''
    const updatedLabel = staticQrRotatedAt ? formatIsoToDDMMYYYY(staticQrRotatedAt.slice(0, 10)) : null
    const safeFileName = (gymName || 'gym')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'gym'

    const handleDownloadPng = async () => {
        if (!standeeRef.current || !checkInUrl || exporting) return
        setErrorMsg(null)
        setExporting('png')
        try {
            const dataUrl = await toPng(standeeRef.current, {
                cacheBust: true,
                pixelRatio: 2,
                backgroundColor: '#ffffff',
            })
            const link = document.createElement('a')
            link.download = `${safeFileName}-qr-standee.png`
            link.href = dataUrl
            link.click()
        } catch (err) {
            console.error('[Standee PNG export error]:', err)
            setErrorMsg('Could not generate PNG image. Try using Print instead.')
        } finally {
            setExporting(null)
        }
    }

    const handleDownloadPdf = async () => {
        if (!standeeRef.current || !checkInUrl || exporting) return
        setErrorMsg(null)
        setExporting('pdf')
        try {
            const dataUrl = await toPng(standeeRef.current, {
                cacheBust: true,
                pixelRatio: 2,
                backgroundColor: '#ffffff',
            })
            const pdf = new jsPDF({
                orientation: 'portrait',
                unit: 'mm',
                format: 'a4',
            })
            const pageWidth = pdf.internal.pageSize.getWidth()
            const pageHeight = pdf.internal.pageSize.getHeight()
            const rect = standeeRef.current.getBoundingClientRect()
            const ratio = rect.height / rect.width
            const targetWidth = Math.min(pageWidth - 28, 150)
            const targetHeight = targetWidth * ratio
            const x = (pageWidth - targetWidth) / 2
            const y = Math.max(15, (pageHeight - targetHeight) / 2)

            pdf.addImage(dataUrl, 'PNG', x, y, targetWidth, targetHeight)
            pdf.save(`${safeFileName}-qr-standee.pdf`)
        } catch (err) {
            console.error('[Standee PDF export error]:', err)
            setErrorMsg('Could not generate PDF. Try using Print → Save as PDF instead.')
        } finally {
            setExporting(null)
        }
    }

    const handlePrint = () => {
        window.print()
    }

    return (
        <div className="p-4 sm:p-6 max-w-3xl mx-auto space-y-5 print:p-0 print:m-0 print:max-w-none">
            {/* Toolbar (hidden when printing) */}
            <div className="print:hidden flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
                <div className="flex items-center gap-3">
                    <Link
                        href="/dashboard/attendance"
                        className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        aria-label="Back to Attendance"
                    >
                        <ArrowLeft className="w-4 h-4" />
                    </Link>
                    <div>
                        <h1 className="text-base font-bold text-slate-900 dark:text-white">
                            Printable Static QR Standee
                        </h1>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Place near your gym entrance or reception desk. No screen needed.
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={handlePrint}
                        disabled={!checkInUrl}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-50 cursor-pointer"
                    >
                        <Printer className="w-3.5 h-3.5" />
                        Print
                    </button>
                    <button
                        type="button"
                        onClick={handleDownloadPng}
                        disabled={!checkInUrl || exporting !== null}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                    >
                        {exporting === 'png' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                            <Download className="w-3.5 h-3.5" />
                        )}
                        PNG
                    </button>
                    <button
                        type="button"
                        onClick={handleDownloadPdf}
                        disabled={!checkInUrl || exporting !== null}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50 cursor-pointer"
                    >
                        {exporting === 'pdf' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                            <FileDown className="w-3.5 h-3.5" />
                        )}
                        PDF
                    </button>
                    {isOwner && (
                        <Link
                            href="/dashboard/settings"
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="Manage GPS pin, radius, or rotate QR token in Settings"
                        >
                            <Settings className="w-3.5 h-3.5" />
                            Settings
                        </Link>
                    )}
                </div>
            </div>

            {errorMsg && (
                <div className="print:hidden p-3 rounded-xl text-xs bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900/60">
                    {errorMsg}
                </div>
            )}

            {/* Standee Card (always light theme for clean printing) */}
            <div className="flex justify-center">
                <div
                    ref={standeeRef}
                    className="w-full max-w-md bg-white text-slate-900 rounded-3xl border-2 border-slate-200 shadow-lg p-8 flex flex-col items-center text-center space-y-6 print:shadow-none print:border-slate-300 print:mx-auto print:mt-6"
                >
                    <div className="flex flex-col items-center gap-3">
                        {gymLogoUrl && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                                src={gymLogoUrl}
                                alt={gymName}
                                crossOrigin="anonymous"
                                className="w-16 h-16 rounded-2xl object-cover border border-slate-200"
                            />
                        )}
                        <div>
                            <h2 className="text-2xl font-black tracking-tight text-slate-900">
                                {gymName}
                            </h2>
                            <p className="text-xs font-semibold uppercase tracking-widest text-emerald-600 mt-1">
                                Scan to Check In
                            </p>
                        </div>
                    </div>

                    <div className="p-5 bg-white rounded-3xl border-4 border-slate-900 shadow-xs">
                        {checkInUrl ? (
                            <QRCodeSVG
                                value={checkInUrl}
                                size={240}
                                level="H"
                                bgColor="#FFFFFF"
                                fgColor="#0F172A"
                            />
                        ) : (
                            <div className="w-60 h-60 flex items-center justify-center text-slate-400">
                                <Loader2 className="w-8 h-8 animate-spin" />
                            </div>
                        )}
                    </div>

                    <div className="w-full space-y-2.5 text-left bg-slate-50 border border-slate-200 rounded-2xl p-4">
                        <div className="flex items-center gap-2.5 text-xs font-semibold text-slate-800">
                            <span className="w-6 h-6 rounded-full bg-slate-900 text-white flex items-center justify-center text-[11px] shrink-0">
                                1
                            </span>
                            <Camera className="w-4 h-4 text-indigo-600 shrink-0" />
                            <span>Scan this QR code with your phone camera</span>
                        </div>
                        <div className="flex items-center gap-2.5 text-xs font-semibold text-slate-800">
                            <span className="w-6 h-6 rounded-full bg-slate-900 text-white flex items-center justify-center text-[11px] shrink-0">
                                2
                            </span>
                            <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span>Allow Location access (works inside the gym)</span>
                        </div>
                        <div className="flex items-center gap-2.5 text-xs font-semibold text-slate-800">
                            <span className="w-6 h-6 rounded-full bg-slate-900 text-white flex items-center justify-center text-[11px] shrink-0">
                                3
                            </span>
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span>Confirm your mobile number to mark attendance</span>
                        </div>
                    </div>

                    <div className="w-full pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-500">
                        <span>No app needed • Built-in camera only</span>
                        {updatedLabel && <span>Updated {updatedLabel}</span>}
                    </div>
                </div>
            </div>
        </div>
    )
}
