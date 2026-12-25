'use client'

import { useCallback, useEffect, useRef, useState, useTransition } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
    MapPin,
    QrCode,
    Monitor,
    Navigation,
    ExternalLink,
    RefreshCw,
    Printer,
    Loader2,
    AlertTriangle,
    CheckCircle2,
    ShieldCheck,
} from 'lucide-react'
import {
    updateAttendanceSettings,
    rotateStaticQrToken,
} from '@/app/actions/gym-settings'
import {
    CHECKIN_RADIUS_PRESETS,
    DEFAULT_CHECKIN_RADIUS_METERS,
    MAX_CHECKIN_RADIUS_METERS,
    MAX_GPS_ACCURACY_METERS,
    MIN_CHECKIN_RADIUS_METERS,
    OWNER_PIN_WARNING_ACCURACY_METERS,
    type AttendanceMode,
    type GymAttendanceConfig,
} from '@/lib/attendance-mode'
import { formatIsoToDDMMYYYY } from '@/lib/dates'
import type { Circle, LatLng, Map as LeafletMap, Marker } from 'leaflet'
import 'leaflet/dist/leaflet.css'

type StatusBanner = {
    type: 'success' | 'error' | 'warning'
    text: string
}

type PinMapProps = {
    lat: number | null
    lng: number | null
    radiusMeters: number
    onPick: (lat: number, lng: number) => void
}

// Leaflet touches `window` on import, so it is only loaded in the browser.
const PinMap = dynamic<PinMapProps>(
    async () => {
        const L = await import('leaflet')

        return function LeafletPinMap({ lat, lng, radiusMeters, onPick }: PinMapProps) {
            const containerRef = useRef<HTMLDivElement>(null)
            const layersRef = useRef<{ map: LeafletMap; marker: Marker; circle: Circle } | null>(null)

            useEffect(() => {
                const map = L.map(containerRef.current!, { worldCopyJump: true }).setView([20.5937, 78.9629], 4)
                const street = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
                    maxZoom: 19,
                    attribution: '&copy; OpenStreetMap contributors',
                }).addTo(map)
                const satellite = L.tileLayer(
                    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
                    { maxZoom: 19, maxNativeZoom: 18, attribution: 'Tiles &copy; Esri' }
                )
                L.control.layers({ Street: street, Satellite: satellite }, undefined, { collapsed: false }).addTo(map)

                // A div icon avoids Leaflet's default marker images, which break under bundlers.
                const marker = L.marker([0, 0], {
                    draggable: true,
                    icon: L.divIcon({
                        className: '',
                        html: '<div class="w-5 h-5 rounded-full bg-emerald-600 border-[3px] border-white shadow-lg"></div>',
                        iconSize: [20, 20],
                        iconAnchor: [10, 10],
                    }),
                })
                const circle = L.circle([0, 0], {
                    radius: 0,
                    color: '#059669',
                    weight: 2,
                    fillOpacity: 0.15,
                    interactive: false,
                })

                const pick = (position: LatLng) => {
                    const wrapped = position.wrap()
                    onPick(wrapped.lat, wrapped.lng)
                }
                marker.on('drag', () => circle.setLatLng(marker.getLatLng()))
                marker.on('dragend', () => pick(marker.getLatLng()))
                map.on('click', (e) => {
                    marker.setLatLng(e.latlng).addTo(map)
                    pick(e.latlng)
                })

                layersRef.current = { map, marker, circle }
                return () => {
                    map.remove()
                    layersRef.current = null
                }
            }, [onPick])

            useEffect(() => {
                const { map, marker, circle } = layersRef.current!
                if (lat === null || lng === null) {
                    marker.remove()
                    circle.remove()
                    return
                }

                const point = L.latLng(lat, lng)
                // Map clicks and drags have already moved the marker; only other changes recentre.
                const movedElsewhere = !map.hasLayer(marker) || marker.getLatLng().distanceTo(point) > 1
                marker.setLatLng(point).addTo(map)
                circle.setLatLng(point).addTo(map).setRadius(radiusMeters)
                if (movedElsewhere) map.fitBounds(circle.getBounds(), { maxZoom: 18 })
            }, [lat, lng, radiusMeters])

            return (
                <div
                    ref={containerRef}
                    className="isolate h-64 w-full rounded-xl border border-slate-200 dark:border-slate-800"
                />
            )
        }
    },
    {
        ssr: false,
        loading: () => <div className="h-64 w-full rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />,
    }
)

export function AttendanceModeCard({
    initialConfig,
}: {
    initialConfig: GymAttendanceConfig
}) {
    const router = useRouter()
    const [isSaving, startSaving] = useTransition()
    const [isRotating, startRotating] = useTransition()

    const [mode, setMode] = useState<AttendanceMode>(initialConfig.attendance_mode)
    const [savedMode, setSavedMode] = useState<AttendanceMode>(initialConfig.attendance_mode)
    const [latInput, setLatInput] = useState(
        initialConfig.latitude !== null ? String(initialConfig.latitude) : ''
    )
    const [lngInput, setLngInput] = useState(
        initialConfig.longitude !== null ? String(initialConfig.longitude) : ''
    )
    const [radiusInput, setRadiusInput] = useState(
        String(initialConfig.checkin_radius_meters || DEFAULT_CHECKIN_RADIUS_METERS)
    )
    const [staticQrToken, setStaticQrToken] = useState<string | null>(initialConfig.static_qr_token)
    const [rotatedAt, setRotatedAt] = useState<string | null>(initialConfig.static_qr_rotated_at)

    const [locating, setLocating] = useState(false)
    const [capturedAccuracy, setCapturedAccuracy] = useState<number | null>(null)
    const [confirmRotate, setConfirmRotate] = useState(false)
    const [statusMsg, setStatusMsg] = useState<StatusBanner | null>(null)

    const parsedLat = latInput.trim() === '' ? null : Number(latInput)
    const parsedLng = lngInput.trim() === '' ? null : Number(lngInput)
    const hasValidCoords =
        parsedLat !== null &&
        parsedLng !== null &&
        Number.isFinite(parsedLat) &&
        Number.isFinite(parsedLng) &&
        parsedLat >= -90 &&
        parsedLat <= 90 &&
        parsedLng >= -180 &&
        parsedLng <= 180

    const mapsPreviewUrl = hasValidCoords
        ? `https://www.google.com/maps?q=${parsedLat},${parsedLng}`
        : null

    const handleMapPick = useCallback((lat: number, lng: number) => {
        setLatInput(lat.toFixed(6))
        setLngInput(lng.toFixed(6))
        // Any captured accuracy or message no longer describes a hand-placed pin.
        setCapturedAccuracy(null)
        setStatusMsg(null)
    }, [])

    const handleUseCurrentLocation = () => {
        setStatusMsg(null)

        if (typeof window === 'undefined' || !navigator.geolocation) {
            setStatusMsg({
                type: 'error',
                text: 'Geolocation is not supported by this browser. Enter coordinates manually.',
            })
            return
        }

        if (!window.isSecureContext) {
            setStatusMsg({
                type: 'error',
                text: 'Location capture requires HTTPS (or localhost). Enter coordinates manually.',
            })
            return
        }

        setLocating(true)
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                const { latitude, longitude, accuracy } = pos.coords
                setLatInput(latitude.toFixed(6))
                setLngInput(longitude.toFixed(6))
                const roundedAcc = Math.round(accuracy)
                setCapturedAccuracy(roundedAcc)
                setLocating(false)

                if (roundedAcc > OWNER_PIN_WARNING_ACCURACY_METERS) {
                    setStatusMsg({
                        type: 'warning',
                        text: `Location captured (±${roundedAcc}m accuracy). For a sharper pin, step near the gym entrance and recapture or verify on Google Maps.`,
                    })
                } else {
                    setStatusMsg({
                        type: 'success',
                        text: `Location captured with ±${roundedAcc}m accuracy. Review the map pin and click Save.`,
                    })
                }
            },
            (err) => {
                setLocating(false)
                if (err.code === err.PERMISSION_DENIED) {
                    setStatusMsg({
                        type: 'error',
                        text: 'Location permission denied. Allow location access in your browser settings or enter coordinates manually.',
                    })
                } else if (err.code === err.TIMEOUT) {
                    setStatusMsg({
                        type: 'error',
                        text: 'Location request timed out. Move closer to a window/entrance and try again.',
                    })
                } else {
                    setStatusMsg({
                        type: 'error',
                        text: 'Could not detect your location. Please try again or enter coordinates manually.',
                    })
                }
            },
            {
                enableHighAccuracy: true,
                timeout: 15000,
                maximumAge: 0,
            }
        )
    }

    const handleSave = (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault()
        setStatusMsg(null)

        const radiusNum = Math.round(Number(radiusInput))
        if (!Number.isInteger(radiusNum) || radiusNum < MIN_CHECKIN_RADIUS_METERS || radiusNum > MAX_CHECKIN_RADIUS_METERS) {
            setStatusMsg({
                type: 'error',
                text: `Radius must be between ${MIN_CHECKIN_RADIUS_METERS}m and ${MAX_CHECKIN_RADIUS_METERS}m.`,
            })
            return
        }

        const latEmpty = latInput.trim() === ''
        const lngEmpty = lngInput.trim() === ''
        if (latEmpty !== lngEmpty) {
            setStatusMsg({
                type: 'error',
                text: 'Please provide both latitude and longitude.',
            })
            return
        }

        if (mode === 'static_gps' && (latEmpty || lngEmpty || !hasValidCoords)) {
            setStatusMsg({
                type: 'error',
                text: 'Set valid gym GPS coordinates before enabling Static QR + GPS Lock mode.',
            })
            return
        }

        startSaving(async () => {
            const res = await updateAttendanceSettings({
                attendance_mode: mode,
                latitude: latEmpty ? null : Number(latInput),
                longitude: lngEmpty ? null : Number(lngInput),
                checkin_radius_meters: radiusNum,
            })

            if (!res.success) {
                setStatusMsg({ type: 'error', text: res.error || 'Failed to save attendance settings.' })
                return
            }

            setSavedMode(res.data.attendance_mode)
            setLatInput(res.data.latitude !== null ? String(res.data.latitude) : '')
            setLngInput(res.data.longitude !== null ? String(res.data.longitude) : '')
            setRadiusInput(String(res.data.checkin_radius_meters))
            setStaticQrToken(res.data.static_qr_token)
            setRotatedAt(res.data.static_qr_rotated_at)
            setStatusMsg({ type: 'success', text: res.message })
            router.refresh()
        })
    }

    const handleRotateToken = () => {
        setStatusMsg(null)
        startRotating(async () => {
            const res = await rotateStaticQrToken()
            setConfirmRotate(false)

            if (!res.success) {
                setStatusMsg({ type: 'error', text: res.error || 'Failed to rotate static QR token.' })
                return
            }

            setStaticQrToken(res.data.static_qr_token)
            setRotatedAt(res.data.static_qr_rotated_at)
            setStatusMsg({ type: 'success', text: res.message })
            router.refresh()
        })
    }

    const formattedRotatedDate = rotatedAt ? formatIsoToDDMMYYYY(rotatedAt.slice(0, 10)) : null

    return (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-5">
            <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center border border-indigo-200/70 dark:border-indigo-800">
                        <QrCode className="w-5 h-5" />
                    </div>
                    <div>
                        <h2 className="text-base font-bold text-slate-900 dark:text-white">
                            Attendance & QR Check-in Mode
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Choose between the live rotating desk screen or a printable GPS-locked QR standee.
                        </p>
                    </div>
                </div>

                <span
                    className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border shrink-0 ${
                        savedMode === 'static_gps'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                            : 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800'
                    }`}
                >
                    {savedMode === 'static_gps' ? 'Static QR + GPS' : 'Live Rotating QR'}
                </span>
            </div>

            {statusMsg && (
                <div
                    className={`p-3 rounded-xl text-xs flex items-start gap-2 border ${
                        statusMsg.type === 'success'
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/60'
                            : statusMsg.type === 'warning'
                              ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-900/60'
                              : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-900/60'
                    }`}
                >
                    {statusMsg.type === 'success' && <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />}
                    {statusMsg.type !== 'success' && <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />}
                    <span>{statusMsg.text}</span>
                </div>
            )}

            <form onSubmit={handleSave} className="space-y-5">
                {/* Mode Selector */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                        type="button"
                        onClick={() => setMode('dynamic_qr')}
                        className={`text-left rounded-xl border p-4 transition-all cursor-pointer ${
                            mode === 'dynamic_qr'
                                ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/40 ring-1 ring-indigo-500/40'
                                : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                    >
                        <div className="flex items-center gap-2 mb-1.5">
                            <Monitor className={`w-4 h-4 ${mode === 'dynamic_qr' ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400'}`} />
                            <span className="text-sm font-bold text-slate-900 dark:text-white">
                                Live Rotating QR
                            </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Shows a fresh QR code every 10 seconds on a front-desk monitor or tablet. No GPS required.
                        </p>
                    </button>

                    <button
                        type="button"
                        onClick={() => setMode('static_gps')}
                        className={`text-left rounded-xl border p-4 transition-all cursor-pointer ${
                            mode === 'static_gps'
                                ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/40 ring-1 ring-emerald-500/40'
                                : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                    >
                        <div className="flex items-center gap-2 mb-1.5">
                            <MapPin className={`w-4 h-4 ${mode === 'static_gps' ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`} />
                            <span className="text-sm font-bold text-slate-900 dark:text-white">
                                Static QR + GPS Lock
                            </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Print one standee—no extra screen needed. Members must be within your gym GPS radius.
                        </p>
                    </button>
                </div>

                {/* GPS Pin & Radius Configuration */}
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                            <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                                <MapPin className="w-3.5 h-3.5 text-emerald-500" />
                                Gym GPS Pin & Check-in Radius
                            </h3>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                {mode === 'static_gps'
                                    ? 'Required for Static QR + GPS Lock. Stand at your gym entrance for best accuracy.'
                                    : 'Optional while on Live Rotating QR. Saved so you can switch anytime.'}
                            </p>
                        </div>

                        <button
                            type="button"
                            onClick={handleUseCurrentLocation}
                            disabled={locating}
                            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 disabled:opacity-50 transition-colors cursor-pointer shrink-0"
                        >
                            {locating ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                                <Navigation className="w-3.5 h-3.5" />
                            )}
                            {locating ? 'Detecting...' : 'Use Current Location'}
                        </button>
                    </div>

                    {capturedAccuracy !== null && (
                        <p
                            className={`text-[11px] font-medium ${
                                capturedAccuracy > OWNER_PIN_WARNING_ACCURACY_METERS
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                        >
                            Last captured pin accuracy: ±{capturedAccuracy}m
                        </p>
                    )}

                    {mode === 'static_gps' && (
                        <div className="space-y-1.5">
                            <PinMap
                                lat={hasValidCoords ? parsedLat : null}
                                lng={hasValidCoords ? parsedLng : null}
                                radiusMeters={Number(radiusInput) > 0 ? Number(radiusInput) : DEFAULT_CHECKIN_RADIUS_METERS}
                                onPick={handleMapPick}
                            />
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Click the map or drag the pin to your gym entrance, then save.
                            </p>
                        </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="space-y-1.5">
                            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                                Latitude
                            </label>
                            <input
                                type="number"
                                step="any"
                                min={-90}
                                max={90}
                                value={latInput}
                                onChange={(e) => setLatInput(e.target.value)}
                                placeholder="e.g. 19.076000"
                                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                                Longitude
                            </label>
                            <input
                                type="number"
                                step="any"
                                min={-180}
                                max={180}
                                value={lngInput}
                                onChange={(e) => setLngInput(e.target.value)}
                                placeholder="e.g. 72.877700"
                                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                                Radius (meters)
                            </label>
                            <input
                                type="number"
                                min={MIN_CHECKIN_RADIUS_METERS}
                                max={MAX_CHECKIN_RADIUS_METERS}
                                step={1}
                                value={radiusInput}
                                onChange={(e) => setRadiusInput(e.target.value)}
                                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
                            />
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 mr-1">
                                Presets:
                            </span>
                            {CHECKIN_RADIUS_PRESETS.map((preset) => {
                                const active = Number(radiusInput) === preset
                                return (
                                    <button
                                        key={preset}
                                        type="button"
                                        onClick={() => setRadiusInput(String(preset))}
                                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                                            active
                                                ? 'bg-emerald-600 text-white border-emerald-600'
                                                : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                                        }`}
                                    >
                                        {preset}m
                                    </button>
                                )
                            })}
                        </div>

                        {mapsPreviewUrl && (
                            <a
                                href={mapsPreviewUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                            >
                                <ExternalLink className="w-3.5 h-3.5" />
                                Verify pin on Google Maps
                            </a>
                        )}
                    </div>

                    <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5 flex items-start gap-2">
                        <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                        <p className="text-[11px] text-slate-600 dark:text-slate-400">
                            Strict server-side GPS verification: members must be within{' '}
                            <strong className="text-slate-800 dark:text-slate-200">{radiusInput || DEFAULT_CHECKIN_RADIUS_METERS}m</strong>{' '}
                            (no extra grace buffer) with GPS accuracy of{' '}
                            <strong className="text-slate-800 dark:text-slate-200">±{MAX_GPS_ACCURACY_METERS}m or better</strong>.
                            Raw member coordinates are never stored.
                        </p>
                    </div>
                </div>

                {/* Save Row */}
                <div className="pt-2 flex flex-wrap items-center justify-end gap-3">
                    <button
                        type="submit"
                        disabled={isSaving}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-500 text-white disabled:opacity-50 transition-colors cursor-pointer"
                    >
                        {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                        Save Attendance Mode
                    </button>
                </div>
            </form>

            {/* Static QR Standee Controls (Owner-only rotation) */}
            {savedMode === 'static_gps' && staticQrToken && (
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                            <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                                Printed Static QR Standee
                            </h3>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {formattedRotatedDate
                                    ? `Active standee generated on ${formattedRotatedDate}`
                                    : 'Active standee is ready to print.'}
                            </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <Link
                                href="/dashboard/attendance/standee"
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
                            >
                                <Printer className="w-3.5 h-3.5" />
                                Print / Download Standee
                            </Link>

                            <button
                                type="button"
                                onClick={() => setConfirmRotate((v) => !v)}
                                disabled={isRotating}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer"
                            >
                                <RefreshCw className={`w-3.5 h-3.5 ${isRotating ? 'animate-spin' : ''}`} />
                                Rotate QR Token
                            </button>
                        </div>
                    </div>

                    {confirmRotate && (
                        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/40 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <p className="text-xs text-rose-800 dark:text-rose-200">
                                Rotating generates a new secret QR link. Previously printed standees will{' '}
                                <strong>stop working immediately</strong> and must be reprinted.
                            </p>
                            <div className="flex items-center gap-2 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => setConfirmRotate(false)}
                                    disabled={isRotating}
                                    className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={handleRotateToken}
                                    disabled={isRotating}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-50 cursor-pointer"
                                >
                                    {isRotating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                    Confirm Rotate
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            )}
        </section>
    )
}
