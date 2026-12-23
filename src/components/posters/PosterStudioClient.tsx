'use client'

import { useEffect, useRef, useState, type RefObject } from 'react'
import { Download, Share2, ImagePlus, RotateCcw, Clapperboard } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
    FESTIVAL_TEMPLATES,
    POSTER_FORMATS,
    type PosterAspectRatio,
    type PosterMode,
} from '@/lib/posters/templates'
import { MOTIF_OPTIONS, type PosterMotifId } from '@/lib/posters/motifs'
import { type HeadlineFontKey, renderPosterToCanvas } from '@/lib/posters/drawPoster'

export type ActiveOfferOption = { id: string; label: string; hasPrice: boolean }
type GymDefaults = {
    gymName: string
    phone: string
    timings: string
    instagram: string
    logoUrl?: string | null
    activeOfferLine?: string
    activeOfferBadge?: string
    activeOffers?: ActiveOfferOption[]
}

const HEADLINE_FONTS: { id: HeadlineFontKey; label: string }[] = [
    { id: 'sans', label: 'Modern Sans' },
    { id: 'serif', label: 'Festive Serif' },
    { id: 'condensed', label: 'Gym Condensed' },
    { id: 'mono', label: 'Tech Mono' },
]
const HEADLINE_COLORS = ['#FFFFFF', '#FDE68A', '#FFEDD5', '#FECDD3', '#BAE6FD', '#BBF7D0']
const OFFER_COLORS = ['#FDE68A', '#FFFFFF', '#4ADE80', '#38BDF8', '#FB7185', '#FDBA74']
const ACCENT_SWATCHES = ['#F59E0B', '#EC4899', '#F97316', '#38BDF8', '#22C55E', '#EF4444']

const formatOffersForPoster = (labels: string[]) => {
    const rows: string[] = []
    for (let i = 0; i < labels.length; i += 2) rows.push(labels.slice(i, i + 2).join('  |  '))
    return rows.join('\n')
}

function ColorSwatchRow({
    colors,
    value,
    onChange,
    labelPrefix,
}: {
    colors: string[]
    value: string
    onChange: (hex: string) => void
    labelPrefix: string
}) {
    return (
        <div className="flex flex-wrap items-center gap-2 pt-1">
            {colors.map((hex) => (
                <button
                    key={hex}
                    type="button"
                    aria-label={`${labelPrefix} ${hex}`}
                    onClick={() => onChange(hex)}
                    className={`h-6 w-6 rounded-full border ${value === hex ? 'ring-2 ring-primary ring-offset-2' : ''}`}
                    style={{ backgroundColor: hex }}
                />
            ))}
            <input
                type="color"
                aria-label={`Custom ${labelPrefix.toLowerCase()}`}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                className="h-7 w-9 cursor-pointer rounded border bg-transparent p-0.5"
            />
        </div>
    )
}

function UploadField({
    id,
    label,
    value,
    inputRef,
    onUpload,
    onClear,
    className = '',
}: {
    id: string
    label: string
    value: string | null
    inputRef: RefObject<HTMLInputElement | null>
    onUpload: (e: React.ChangeEvent<HTMLInputElement>) => void
    onClear: () => void
    className?: string
}) {
    return (
        <div className={`space-y-1.5 rounded-lg border p-3 ${className}`}>
            <div className="flex items-center justify-between gap-2">
                <Label htmlFor={id} className="flex items-center gap-1.5 truncate">
                    <ImagePlus className="h-4 w-4 shrink-0" /> {label}
                </Label>
                {value && (
                    <button type="button" onClick={onClear} className="shrink-0 text-xs text-destructive hover:underline">
                        Remove
                    </button>
                )}
            </div>
            <Input ref={inputRef} id={id} type="file" accept="image/*" onChange={onUpload} />
        </div>
    )
}

export function PosterStudioClient({ defaults }: { defaults: GymDefaults }) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null)
    const logoInputRef = useRef<HTMLInputElement | null>(null)
    const bgInputRef = useRef<HTMLInputElement | null>(null)
    const centerInputRef = useRef<HTMLInputElement | null>(null)

    const initialTemplate = FESTIVAL_TEMPLATES[0]
    const activeOffers = defaults.activeOffers ?? []

    const [templateId, setTemplateId] = useState(initialTemplate.id)
    const [aspectRatio, setAspectRatio] = useState<PosterAspectRatio>('9:16')
    const [mode, setMode] = useState<PosterMode>('wish')
    const [headline, setHeadline] = useState(initialTemplate.defaultHeadline)
    const [headlineFont, setHeadlineFont] = useState<HeadlineFontKey>('sans')
    const [headlineColor, setHeadlineColor] = useState('#FFFFFF')
    const [offerColor, setOfferColor] = useState('#FDE68A')
    const [subtext, setSubtext] = useState(initialTemplate.defaultSubtext)
    const [badgeText, setBadgeText] = useState(defaults.activeOfferBadge || initialTemplate.defaultBadge)
    const [selectedOfferIds, setSelectedOfferIds] = useState<string[]>(activeOffers.map((o) => o.id))
    const [offerLine, setOfferLine] = useState(
        activeOffers.length > 0
            ? formatOffersForPoster(activeOffers.map((o) => o.label))
            : defaults.activeOfferLine || 'New 2027 Plans Live • Flat 15% Off'
    )
    const [copyTouched, setCopyTouched] = useState(false)

    const [customFestivalName, setCustomFestivalName] = useState('')
    const [motifOverride, setMotifOverride] = useState<PosterMotifId>(initialTemplate.motif)
    const [accentOverride, setAccentOverride] = useState<string>(initialTemplate.accentHex)

    const [gymName, setGymName] = useState(defaults.gymName)
    const [phone, setPhone] = useState(defaults.phone)
    const [timings, setTimings] = useState(defaults.timings)
    const [instagram, setInstagram] = useState(defaults.instagram)
    const [showFooter, setShowFooter] = useState(true)

    const [customBg, setCustomBg] = useState<string | null>(null)
    const [centerImageDataUrl, setCenterImageDataUrl] = useState<string | null>(null)
    const [logoDataUrl, setLogoDataUrl] = useState<string | null>(defaults.logoUrl ?? null)
    const [statusMessage, setStatusMessage] = useState('')
    const [isBusy, setIsBusy] = useState(false)

    const isCustomFestival = templateId === 'festive-glow'
    const effectiveHeadline =
        isCustomFestival && customFestivalName.trim() && !copyTouched
            ? `Happy ${customFestivalName.trim()}`
            : headline

    const toggleOfferSelection = (offerId: string) => {
        const nextIds = selectedOfferIds.includes(offerId)
            ? selectedOfferIds.filter((id) => id !== offerId)
            : [...selectedOfferIds, offerId]
        setSelectedOfferIds(nextIds)
        setCopyTouched(true)
        setOfferLine(formatOffersForPoster(activeOffers.filter((o) => nextIds.includes(o.id)).map((o) => o.label)))
    }

    const applyTemplateDefaults = (tplId: string, forceCopy: boolean) => {
        const tpl = FESTIVAL_TEMPLATES.find((t) => t.id === tplId)
        if (!tpl) return
        setTemplateId(tpl.id)
        setMotifOverride(tpl.motif)
        setAccentOverride(tpl.accentHex)
        if (forceCopy || !copyTouched) {
            setHeadline(tpl.defaultHeadline)
            setSubtext(tpl.defaultSubtext)
            setBadgeText(defaults.activeOfferBadge || tpl.defaultBadge)
            if (activeOffers.length > 0) {
                setSelectedOfferIds(activeOffers.map((o) => o.id))
                setOfferLine(formatOffersForPoster(activeOffers.map((o) => o.label)))
            } else if (defaults.activeOfferLine) {
                setOfferLine(defaults.activeOfferLine)
            }
            setCopyTouched(false)
        }
    }

    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, setter: (val: string | null) => void) => {
        const file = e.target.files?.[0]
        if (!file) return
        const reader = new FileReader()
        reader.onload = () => typeof reader.result === 'string' && setter(reader.result)
        reader.readAsDataURL(file)
    }

    const clearImage = (setter: (val: string | null) => void, ref: RefObject<HTMLInputElement | null>) => {
        setter(null)
        if (ref.current) ref.current.value = ''
    }

    useEffect(() => {
        let cancelled = false
        const canvas = canvasRef.current
        if (!canvas) return
        renderPosterToCanvas(canvas, {
            templateId, aspectRatio, mode, headline: effectiveHeadline, headlineFont, headlineColor,
            subtext, badgeText, offerLine, offerColor, gymName, phone, timings, instagram, showFooter,
            customBackgroundDataUrl: customBg, centerImageDataUrl, logoDataUrl, motifOverride, accentOverride,
        }).catch(() => !cancelled && setStatusMessage('Preview render failed.'))
        return () => { cancelled = true }
    }, [
        templateId, aspectRatio, mode, effectiveHeadline, headlineFont, headlineColor, offerColor,
        subtext, badgeText, offerLine, gymName, phone, timings, instagram, showFooter,
        customBg, centerImageDataUrl, logoDataUrl, motifOverride, accentOverride,
    ])

    const buildBlob = async () => {
        const canvas = canvasRef.current
        return canvas ? new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png', 0.95)) : null
    }
    const getFilename = () => `${templateId}-${aspectRatio.replace(':', 'x')}.png`

    const handleDownload = async () => {
        setIsBusy(true)
        setStatusMessage('')
        try {
            const blob = await buildBlob()
            if (!blob) return
            const url = URL.createObjectURL(blob)
            const a = document.createElement('a')
            a.href = url
            a.download = getFilename()
            a.click()
            URL.revokeObjectURL(url)
            setStatusMessage('Poster downloaded.')
        } finally {
            setIsBusy(false)
        }
    }

    const handleShare = async () => {
        setIsBusy(true)
        setStatusMessage('')
        try {
            const blob = await buildBlob()
            if (!blob) return
            const file = new File([blob], getFilename(), { type: 'image/png' })
            if (navigator.canShare?.({ files: [file] })) {
                await navigator.share({ files: [file], title: effectiveHeadline, text: `${gymName} — ${effectiveHeadline}` })
                setStatusMessage('Shared via device sheet.')
            } else {
                await handleDownload()
                setStatusMessage('Direct share unavailable; downloaded PNG instead.')
            }
        } catch (err) {
            setStatusMessage(err instanceof DOMException && err.name === 'AbortError' ? 'Share cancelled.' : 'Could not share the poster.')
        } finally {
            setIsBusy(false)
        }
    }

    const previewRatioClass =
        aspectRatio === '9:16' ? 'aspect-[9/16] max-h-[640px]' : aspectRatio === '4:5' ? 'aspect-[4/5] max-h-[580px]' : 'aspect-square max-h-[540px]'

    return (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-7">
                <CardHeader>
                    <CardTitle className="flex items-center gap-2"><Clapperboard className="h-5 w-5" /> Festival &amp; Promo Poster Studio</CardTitle>
                </CardHeader>
                <CardContent className="space-y-5">
                    <div className="flex flex-wrap gap-2">
                        <Button type="button" variant={mode === 'wish' ? 'default' : 'outline'} onClick={() => setMode('wish')}>Wish Only (Organic Branding)</Button>
                        <Button type="button" variant={mode === 'offer' ? 'default' : 'outline'} onClick={() => setMode('offer')}>Wish + Offer / Rates</Button>
                    </div>

                    <div className="space-y-2">
                        <Label>Export Size</Label>
                        <div className="grid grid-cols-3 gap-2">
                            {POSTER_FORMATS.map((fmt) => (
                                <Button key={fmt.id} type="button" variant={aspectRatio === fmt.id ? 'default' : 'outline'} onClick={() => setAspectRatio(fmt.id)} className="flex h-auto flex-col py-2">
                                    <span>{fmt.label}</span><span className="text-xs opacity-75">{fmt.subtitle}</span>
                                </Button>
                            ))}
                        </div>
                    </div>

                    <div className="space-y-2">
                        <Label>Festival / Occasion</Label>
                        <div className="flex flex-wrap gap-2">
                            {FESTIVAL_TEMPLATES.map((tpl) => (
                                <Button key={tpl.id} type="button" size="sm" variant={templateId === tpl.id ? 'default' : 'outline'} onClick={() => applyTemplateDefaults(tpl.id, false)}>{tpl.name}</Button>
                            ))}
                        </div>
                    </div>

                    {isCustomFestival && (
                        <div className="space-y-3 rounded-lg border p-3.5">
                            <div className="space-y-1.5">
                                <Label htmlFor="customFestival">Custom Festival Name</Label>
                                <Input id="customFestival" placeholder="e.g. Chhath Puja, Ganesh Chaturthi, Gym Day" value={customFestivalName} onChange={(e) => { setCustomFestivalName(e.target.value); setCopyTouched(false) }} />
                            </div>
                            <div className="space-y-1.5">
                                <Label>Art Motif</Label>
                                <div className="flex flex-wrap gap-1.5">
                                    {MOTIF_OPTIONS.map((m) => (
                                        <Button key={m.id} type="button" size="sm" variant={motifOverride === m.id ? 'default' : 'outline'} onClick={() => setMotifOverride(m.id)}>{m.label}</Button>
                                    ))}
                                </div>
                            </div>
                            <div className="flex items-center gap-2">
                                <Label className="text-xs">Accent:</Label>
                                <ColorSwatchRow colors={ACCENT_SWATCHES} value={accentOverride} onChange={setAccentOverride} labelPrefix="Accent" />
                            </div>
                        </div>
                    )}

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                                <Label htmlFor="headline">Headline</Label>
                                {copyTouched && (
                                    <button type="button" onClick={() => applyTemplateDefaults(templateId, true)} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                                        <RotateCcw className="h-3 w-3" /> Reset Copy
                                    </button>
                                )}
                            </div>
                            <Input id="headline" value={headline} onChange={(e) => { setCopyTouched(true); setHeadline(e.target.value) }} />
                        </div>
                        {mode === 'offer' && (
                            <div className="space-y-1.5">
                                <Label htmlFor="badge">Badge</Label>
                                <Input id="badge" value={badgeText} onChange={(e) => { setCopyTouched(true); setBadgeText(e.target.value) }} />
                            </div>
                        )}
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                            <Label>Headline Font</Label>
                            <div className="flex flex-wrap gap-1.5">
                                {HEADLINE_FONTS.map((f) => (
                                    <Button key={f.id} type="button" size="sm" variant={headlineFont === f.id ? 'default' : 'outline'} onClick={() => setHeadlineFont(f.id)}>{f.label}</Button>
                                ))}
                            </div>
                        </div>
                        <div className="space-y-1.5">
                            <Label>Headline Color</Label>
                            <ColorSwatchRow colors={HEADLINE_COLORS} value={headlineColor} onChange={setHeadlineColor} labelPrefix="Headline color" />
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="subtext">Greeting / Message</Label>
                        <Input id="subtext" value={subtext} onChange={(e) => { setCopyTouched(true); setSubtext(e.target.value) }} />
                    </div>

                    {mode === 'offer' && (
                        <div className="space-y-3">
                            {activeOffers.length > 0 && (
                                <div className="space-y-1.5">
                                    <Label>Select Active Offers ({selectedOfferIds.length} selected)</Label>
                                    <div className="flex flex-wrap gap-2">
                                        {activeOffers.map((offer) => {
                                            const active = selectedOfferIds.includes(offer.id)
                                            return (
                                                <Button key={offer.id} type="button" size="sm" variant={active ? 'default' : 'outline'} onClick={() => toggleOfferSelection(offer.id)}>
                                                    {active ? '✓ ' : ''}{offer.label}
                                                </Button>
                                            )
                                        })}
                                    </div>
                                </div>
                            )}
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                                <div className="space-y-1.5 sm:col-span-7">
                                    <Label htmlFor="offerLine">Offer / Rate Highlight</Label>
                                    <textarea id="offerLine" rows={2} value={offerLine} onChange={(e) => { setCopyTouched(true); setOfferLine(e.target.value) }} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
                                </div>
                                <div className="space-y-1.5 sm:col-span-5">
                                    <Label>Offer Highlight Color</Label>
                                    <ColorSwatchRow colors={OFFER_COLORS} value={offerColor} onChange={setOfferColor} labelPrefix="Offer highlight color" />
                                </div>
                            </div>
                        </div>
                    )}

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5"><Label htmlFor="gymName">Gym Name</Label><Input id="gymName" value={gymName} onChange={(e) => setGymName(e.target.value)} /></div>
                        <div className="space-y-1.5"><Label htmlFor="phone">Phone</Label><Input id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
                        <div className="space-y-1.5"><Label htmlFor="timings">Timings</Label><Input id="timings" value={timings} onChange={(e) => setTimings(e.target.value)} /></div>
                        <div className="space-y-1.5"><Label htmlFor="instagram">Instagram (Optional)</Label><Input id="instagram" placeholder="@yourgymhandle" value={instagram} onChange={(e) => setInstagram(e.target.value)} /></div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <UploadField id="logoUpload" label="Gym Logo" value={logoDataUrl} inputRef={logoInputRef} onUpload={(e) => handleFileUpload(e, setLogoDataUrl)} onClear={() => clearImage(setLogoDataUrl, logoInputRef)} />
                        <UploadField id="bgUpload" label="Background Photo" value={customBg} inputRef={bgInputRef} onUpload={(e) => handleFileUpload(e, setCustomBg)} onClear={() => clearImage(setCustomBg, bgInputRef)} />
                        <UploadField id="centerUpload" label="Center Photo (Optional)" value={centerImageDataUrl} inputRef={centerInputRef} onUpload={(e) => handleFileUpload(e, setCenterImageDataUrl)} onClear={() => clearImage(setCenterImageDataUrl, centerInputRef)} className="sm:col-span-2" />
                    </div>

                    <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={showFooter} onChange={(e) => setShowFooter(e.target.checked)} />
                        Include Gym Branding Footer (Name, Phone, Timings, Insta)
                    </label>
                </CardContent>
            </Card>

            <Card className="lg:col-span-5">
                <CardHeader><CardTitle>Live Preview</CardTitle></CardHeader>
                <CardContent className="flex flex-col items-center gap-4">
                    <div className={`w-full overflow-hidden rounded-xl border bg-slate-950 ${previewRatioClass}`}>
                        <canvas ref={canvasRef} className="h-full w-full object-contain" />
                    </div>
                    <div className="flex w-full gap-2">
                        <Button type="button" className="flex-1 gap-2" disabled={isBusy} onClick={handleDownload}><Download className="h-4 w-4" /> Download PNG</Button>
                        <Button type="button" variant="outline" className="flex-1 gap-2" disabled={isBusy} onClick={handleShare}><Share2 className="h-4 w-4" /> Share</Button>
                    </div>
                    {statusMessage && <p className="text-sm text-muted-foreground">{statusMessage}</p>}
                </CardContent>
            </Card>
        </div>
    )
}