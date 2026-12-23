import {
    FESTIVAL_TEMPLATES,
    POSTER_FORMATS,
    type PosterAspectRatio,
    type PosterMode,
} from './templates'
import { drawPosterMotif, type PosterMotifId } from './motifs'

export type HeadlineFontKey = 'sans' | 'serif' | 'condensed' | 'mono'
export const HEADLINE_FONT_STACKS: Record<HeadlineFontKey, string> = {
    sans: 'Inter, system-ui, -apple-system, sans-serif',
    serif: 'Georgia, "Times New Roman", serif',
    condensed: '"Arial Narrow", Impact, Haettenschweiler, sans-serif',
    mono: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
}

export type PosterRenderInput = {
    templateId: string
    aspectRatio: PosterAspectRatio
    mode: PosterMode
    headline: string
    headlineFont?: HeadlineFontKey
    headlineColor?: string
    subtext: string
    badgeText: string
    offerLine: string
    offerColor?: string
    gymName: string
    phone: string
    timings: string
    instagram: string
    showFooter: boolean
    customBackgroundDataUrl?: string | null
    centerImageDataUrl?: string | null
    logoDataUrl?: string | null
    motifOverride?: PosterMotifId
    accentOverride?: string
}

const FONT_STACK = 'Inter, system-ui, -apple-system, sans-serif'

const GLYPHS = {
    phone: {
        paths: [
            'M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z',
        ],
    },
    instagram: {
        paths: [
            'M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5Z',
            'M16.2 12A4.2 4.2 0 1 1 7.8 12a4.2 4.2 0 0 1 8.4 0Z',
        ],
        dots: [{ cx: 17.5, cy: 6.5, r: 1.35 }],
    },
    clock: {
        paths: [
            'M21.5 12A9.5 9.5 0 1 1 2.5 12a9.5 9.5 0 0 1 19 0Z',
            'M12 7v5l3.5 2',
        ],
    },
} as const

async function loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const img = new Image()
        if (!src.startsWith('data:') && !src.startsWith('blob:')) {
            img.crossOrigin = 'anonymous'
        }
        img.onload = async () => {
            try {
                if ('decode' in img) await img.decode()
            } catch {
                // Ignore decode errors if already loaded
            }
            resolve(img)
        }
        img.onerror = reject
        img.src = src
    })
}

function drawCoverImage(
    ctx: CanvasRenderingContext2D,
    img: HTMLImageElement,
    x: number,
    y: number,
    width: number,
    height: number
) {
    const natW = img.naturalWidth || img.width
    const natH = img.naturalHeight || img.height
    if (!natW || !natH) return

    const scale = Math.max(width / natW, height / natH)
    const drawW = natW * scale
    const drawH = natH * scale
    ctx.drawImage(img, x + (width - drawW) / 2, y + (height - drawH) / 2, drawW, drawH)
}

function wrapLines(
    ctx: CanvasRenderingContext2D,
    text: string,
    maxWidth: number,
    maxLines: number
): string[] {
    const words = text.trim().split(/\s+/).filter(Boolean)
    if (!words.length) return []

    const lines: string[] = []
    let current = words[0]
    for (let i = 1; i < words.length; i++) {
        const candidate = `${current} ${words[i]}`
        if (ctx.measureText(candidate).width <= maxWidth) {
            current = candidate
        } else {
            lines.push(current)
            current = words[i]
            if (lines.length === maxLines - 1) break
        }
    }
    lines.push(current)
    return lines.slice(0, maxLines)
}

function wrapMultiLineOffer(
    ctx: CanvasRenderingContext2D,
    rawText: string,
    maxWidth: number,
    maxLines = 4
): string[] {
    const paragraphs = rawText
        .split('\n')
        .map((p) => p.trim())
        .filter(Boolean)
    const lines: string[] = []

    for (const para of paragraphs) {
        const wrapped = wrapLines(ctx, para, maxWidth, maxLines - lines.length)
        lines.push(...wrapped)
        if (lines.length >= maxLines) break
    }
    return lines.slice(0, maxLines)
}

function drawFitSingleLine(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    maxWidth: number,
    initialSize: number,
    minSize: number,
    weight = '700'
) {
    let size = initialSize
    ctx.font = `${weight} ${size}px ${FONT_STACK}`
    while (size > minSize && ctx.measureText(text).width > maxWidth) {
        size -= 2
        ctx.font = `${weight} ${size}px ${FONT_STACK}`
    }
    ctx.fillText(text, x, y)
}

function withTextShadow(
    ctx: CanvasRenderingContext2D,
    draw: () => void,
    options?: { color?: string; blur?: number; offsetY?: number }
) {
    ctx.save()
    ctx.shadowColor = options?.color ?? 'rgba(0, 0, 0, 0.85)'
    ctx.shadowBlur = options?.blur ?? 22
    ctx.shadowOffsetX = 0
    ctx.shadowOffsetY = options?.offsetY ?? 6
    draw()
    ctx.restore()
}

function drawGlyph(
    ctx: CanvasRenderingContext2D,
    kind: keyof typeof GLYPHS,
    x: number,
    y: number,
    size: number,
    color: string
) {
    const spec = GLYPHS[kind]
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(size / 24, size / 24)
    ctx.strokeStyle = color
    ctx.lineWidth = 2.1
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    for (const d of spec.paths) ctx.stroke(new Path2D(d))
    if ('dots' in spec) {
        ctx.fillStyle = color
        for (const dot of spec.dots) {
            ctx.beginPath()
            ctx.arc(dot.cx, dot.cy, dot.r, 0, Math.PI * 2)
            ctx.fill()
        }
    }
    ctx.restore()
}

function drawBrandBadge(
    ctx: CanvasRenderingContext2D,
    logoImg: HTMLImageElement | null,
    gymName: string,
    accentHex: string,
    secondaryHex: string,
    x: number,
    y: number,
    size: number,
    radius: number
) {
    if (logoImg) {
        ctx.save()
        ctx.beginPath()
        ctx.roundRect(x, y, size, size, radius)
        ctx.clip()
        ctx.fillStyle = '#FFFFFF'
        ctx.fillRect(x, y, size, size)
        drawCoverImage(ctx, logoImg, x, y, size, size)
        ctx.restore()
        ctx.strokeStyle = `${accentHex}66`
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.roundRect(x, y, size, size, radius)
        ctx.stroke()
        return
    }

    ctx.fillStyle = `${accentHex}26`
    ctx.beginPath()
    ctx.roundRect(x, y, size, size, radius)
    ctx.fill()
    ctx.fillStyle = secondaryHex
    ctx.font = `800 ${Math.round(size * 0.34)}px ${FONT_STACK}`
    ctx.textAlign = 'center'
    const initials = (gymName || 'GC')
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() ?? '')
        .join('')
    ctx.fillText(initials || 'GC', x + size / 2, y + size * 0.62)
}

export async function renderPosterToCanvas(
    canvas: HTMLCanvasElement,
    input: PosterRenderInput
): Promise<void> {
    if (typeof document !== 'undefined' && 'fonts' in document) {
        await document.fonts.ready
    }

    const format = POSTER_FORMATS.find((f) => f.id === input.aspectRatio) ?? POSTER_FORMATS[0]
    const template =
        FESTIVAL_TEMPLATES.find((t) => t.id === input.templateId) ?? FESTIVAL_TEMPLATES[0]

    const motif: PosterMotifId = input.motifOverride ?? template.motif
    const accentHex = input.accentOverride || template.accentHex
    const offerFill = input.offerColor || template.secondaryHex

    const { width, height } = format
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let logoImg: HTMLImageElement | null = null
    if (input.logoDataUrl) {
        try {
            logoImg = await loadImage(input.logoDataUrl)
        } catch {
            logoImg = null
        }
    }

    // 1. Background gradient & optional full-bleed photo
    const bgGrad = ctx.createLinearGradient(0, 0, width * 0.9, height)
    bgGrad.addColorStop(0, template.gradientStops[0])
    bgGrad.addColorStop(0.52, template.gradientStops[1])
    bgGrad.addColorStop(1, template.gradientStops[2])
    ctx.fillStyle = bgGrad
    ctx.fillRect(0, 0, width, height)

    const bgSrc = input.customBackgroundDataUrl || template.backgroundImageUrl
    if (bgSrc) {
        try {
            const bgImg = await loadImage(bgSrc)
            ctx.save()
            ctx.globalAlpha = 0.42
            drawCoverImage(ctx, bgImg, 0, 0, width, height)
            ctx.restore()
        } catch {
            // Keep gradient fallback
        }
    }

    // 2. Festive glow, motif artwork, scrim & safe frame
    const glow = ctx.createRadialGradient(
        width * 0.5,
        height * 0.34,
        30,
        width * 0.5,
        height * 0.34,
        width * 0.78
    )
    glow.addColorStop(0, `${accentHex}55`)
    glow.addColorStop(1, 'transparent')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, width, height)

    drawPosterMotif(
        ctx,
        motif,
        width,
        height,
        accentHex,
        template.secondaryHex,
        Boolean(input.customBackgroundDataUrl)
    )

    const isTiranga = motif === 'tiranga'
    const scrim = ctx.createLinearGradient(0, 0, 0, height)
    if (isTiranga) {
        scrim.addColorStop(0, 'rgba(9, 13, 22, 0.52)')
        scrim.addColorStop(0.5, 'rgba(9, 13, 22, 0.68)')
        scrim.addColorStop(1, 'rgba(9, 13, 22, 0.88)')
    } else {
        scrim.addColorStop(0, 'rgba(0, 0, 0, 0.42)')
        scrim.addColorStop(0.5, 'rgba(0, 0, 0, 0.25)')
        scrim.addColorStop(1, 'rgba(0, 0, 0, 0.86)')
    }
    ctx.fillStyle = scrim
    ctx.fillRect(0, 0, width, height)

    const padX = Math.round(width * 0.07)
    const contentWidth = width - padX * 2

    ctx.strokeStyle = `${accentHex}55`
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.roundRect(
        padX * 0.65,
        Math.round(height * 0.025),
        width - padX * 1.3,
        height - Math.round(height * 0.05),
        32
    )
    ctx.stroke()

    // 3. Footer metrics (ratio-aware)
    const phoneText = input.phone.trim()
    const instaText = input.instagram.trim()
    const timingsText = input.timings.trim()
    const hasMetaRow = Boolean(phoneText || instaText)
    const hasTimingsRow = Boolean(timingsText)

    const footerPadY = Math.max(20, Math.round(height * 0.018))
    const rowGap = Math.max(9, Math.round(height * 0.01))
    const nameSize = Math.max(22, Math.min(35, Math.round(width * 0.031)))
    const metaSize = Math.max(17, Math.min(25, Math.round(width * 0.022)))
    const timeSize = Math.max(16, Math.min(23, Math.round(width * 0.02)))

    const textBlockHeight =
        nameSize +
        (hasMetaRow ? rowGap + metaSize : 0) +
        (hasTimingsRow ? rowGap + timeSize : 0)

    const logoSize = Math.max(72, Math.min(112, Math.round(width * 0.095), textBlockHeight + 10))
    const footerHeight = input.showFooter
        ? Math.max(logoSize, textBlockHeight) + footerPadY * 2
        : 0
    const footerBottomPad = Math.max(26, Math.round(height * 0.03))
    const footerTop = height - footerHeight - footerBottomPad

    // 4. Top Brand Header
    const headerTop = Math.round(height * 0.048)
    const headerHeight = Math.max(94, Math.round(height * 0.068))
    const topLogoSize = Math.min(headerHeight - 24, 82)

    ctx.fillStyle = 'rgba(9, 13, 22, 0.72)'
    ctx.beginPath()
    ctx.roundRect(padX, headerTop, contentWidth, headerHeight, 22)
    ctx.fill()
    ctx.strokeStyle = `${accentHex}77`
    ctx.lineWidth = 2
    ctx.stroke()

    const headerLogoX = padX + 20
    const headerLogoY = headerTop + (headerHeight - topLogoSize) / 2
    drawBrandBadge(
        ctx,
        logoImg,
        input.gymName,
        accentHex,
        template.secondaryHex,
        headerLogoX,
        headerLogoY,
        topLogoSize,
        16
    )

    const headerCenterX =
        headerLogoX + topLogoSize + (padX + contentWidth - (headerLogoX + topLogoSize)) / 2
    const headerTextW = Math.max(220, contentWidth - topLogoSize - 64)
    ctx.textAlign = 'center'
    withTextShadow(ctx, () => {
        ctx.fillStyle = '#FFFFFF'
        drawFitSingleLine(
            ctx,
            (input.gymName || 'GYMCHAKRA FITNESS').toUpperCase(),
            headerCenterX,
            headerTop + headerHeight * 0.65,
            headerTextW,
            48,
            28,
            '800'
        )
    }, { blur: 14, offsetY: 3 })

    // 5. Anchored hero card + badge + headline + subheading + center slot + offer box
    const headerBottom = headerTop + headerHeight
    const heroTop = headerBottom + Math.round(height * 0.025)
    const heroBottom = Math.max(heroTop + 360, footerTop - Math.round(height * 0.032))
    const heroHeight = heroBottom - heroTop

    ctx.save()
    ctx.fillStyle = 'rgba(9, 13, 22, 0.42)'
    ctx.strokeStyle = `${accentHex}44`
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.roundRect(padX, heroTop, contentWidth, heroHeight, 28)
    ctx.fill()
    ctx.stroke()
    ctx.restore()

    ctx.textAlign = 'center'
    let cursorY = heroTop + Math.round(heroHeight * (input.mode === 'offer' ? 0.13 : 0.16))

    if (input.mode === 'offer' && input.badgeText.trim()) {
        const badge = input.badgeText.trim().toUpperCase()
        ctx.font = `700 24px ${FONT_STACK}`
        const badgeH = 54
        const badgeTop = cursorY - 34
        const badgeW = Math.min(contentWidth - 48, ctx.measureText(badge).width + 64)

        withTextShadow(ctx, () => {
            ctx.fillStyle = accentHex
            ctx.beginPath()
            ctx.roundRect((width - badgeW) / 2, badgeTop, badgeW, badgeH, 12)
            ctx.fill()
        }, { blur: 18, offsetY: 4 })

        ctx.fillStyle = '#090D16'
        ctx.textAlign = 'center'
        ctx.fillText(badge, width / 2, badgeTop + badgeH * 0.66)
        cursorY = badgeTop + badgeH + (input.aspectRatio === '9:16' ? 112 : 96)
    }

    const headlineFontStack = HEADLINE_FONT_STACKS[input.headlineFont ?? 'sans']
    const headlineFill = input.headlineColor || '#FFFFFF'

    const rawHeadline = input.headline || 'Happy New Year'
    let headlineSize = input.aspectRatio === '9:16' ? 96 : 80
    ctx.font = `800 ${headlineSize}px ${headlineFontStack}`
    let headlineLines = wrapLines(ctx, rawHeadline, contentWidth - 56, 2)
    if (
        headlineLines.length === 2 &&
        ctx.measureText(rawHeadline).width > (contentWidth - 56) * 1.45
    ) {
        headlineSize = Math.round(headlineSize * 0.84)
        ctx.font = `800 ${headlineSize}px ${headlineFontStack}`
        headlineLines = wrapLines(ctx, rawHeadline, contentWidth - 56, 2)
    }

    const headlineLineHeight = Math.round(headlineSize * 1.14)
    withTextShadow(ctx, () => {
        ctx.fillStyle = headlineFill
        ctx.font = `800 ${headlineSize}px ${headlineFontStack}`
        for (const line of headlineLines) {
            ctx.fillText(line, width / 2, cursorY)
            cursorY += headlineLineHeight
        }
    }, { color: 'rgba(0, 0, 0, 0.94)', blur: 30, offsetY: 8 })

    const dashGap = 32
    const dashHeight = 6
    const dashTop = cursorY - headlineLineHeight * 0.22 + dashGap
    ctx.fillStyle = accentHex
    ctx.fillRect(width / 2 - 68, dashTop, 136, dashHeight)
    cursorY = dashTop + dashHeight + dashGap + 28

    if (input.subtext.trim()) {
        const subFontSize = input.aspectRatio === '9:16' ? 34 : 30
        ctx.font = `500 ${subFontSize}px ${FONT_STACK}`
        const subLines = wrapLines(ctx, input.subtext.trim(), contentWidth * 0.92, 3)
        withTextShadow(ctx, () => {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.95)'
            ctx.font = `500 ${subFontSize}px ${FONT_STACK}`
            for (const line of subLines) {
                ctx.fillText(line, width / 2, cursorY)
                cursorY += Math.round(subFontSize * 1.38)
            }
        }, { color: 'rgba(0, 0, 0, 0.88)', blur: 16, offsetY: 4 })
    }

    const hasOffer = input.mode === 'offer' && Boolean(input.offerLine.trim())
    const offerLines = hasOffer
        ? (() => {
                ctx.font = '700 28px ' + FONT_STACK
                return wrapMultiLineOffer(ctx, input.offerLine, contentWidth - 112, 4)
            })()
        : []
    const offerLineHeight = 38
    const offerBoxHeight = hasOffer
        ? Math.max(92, offerLines.length * offerLineHeight + 38)
        : 0
    const offerReserve = hasOffer ? offerBoxHeight + 40 : 48

    const slotTop = cursorY + 32
    const slotHeight = heroBottom - slotTop - offerReserve

    if (slotHeight >= 150) {
        const slotW = Math.min(contentWidth - 64, Math.round(slotHeight * 1.15))
        const slotX = (width - slotW) / 2
        let centerDrawn = false

        if (input.centerImageDataUrl) {
            try {
                const centerImg = await loadImage(input.centerImageDataUrl)
                ctx.save()
                ctx.beginPath()
                ctx.roundRect(slotX, slotTop, slotW, slotHeight, 24)
                ctx.clip()
                drawCoverImage(ctx, centerImg, slotX, slotTop, slotW, slotHeight)
                ctx.restore()

                ctx.strokeStyle = `${accentHex}AA`
                ctx.lineWidth = 3
                ctx.beginPath()
                ctx.roundRect(slotX, slotTop, slotW, slotHeight, 24)
                ctx.stroke()
                centerDrawn = true
            } catch {
                centerDrawn = false
            }
        }

        if (!centerDrawn) {
            ctx.save()
            ctx.fillStyle = 'rgba(255, 255, 255, 0.06)'
            ctx.strokeStyle = `${template.secondaryHex}33`
            ctx.setLineDash([12, 10])
            ctx.lineWidth = 2
            ctx.beginPath()
            ctx.roundRect(slotX, slotTop, slotW, slotHeight, 24)
            ctx.fill()
            ctx.stroke()
            ctx.setLineDash([])

            ctx.fillStyle = template.secondaryHex
            ctx.font = `700 28px ${FONT_STACK}`
            ctx.fillText(template.occasion.toUpperCase(), width / 2, slotTop + slotHeight * 0.46)
            ctx.fillStyle = 'rgba(255, 255, 255, 0.72)'
            ctx.font = `500 22px ${FONT_STACK}`
            ctx.fillText(
                'Add a Center Photo for a richer story',
                width / 2,
                slotTop + slotHeight * 0.58
            )
            ctx.restore()
        }
    }

    if (hasOffer) {
        const boxY = heroBottom - offerBoxHeight - 24
        ctx.fillStyle = 'rgba(9, 13, 22, 0.82)'
        ctx.strokeStyle = `${accentHex}BB`
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.roundRect(padX + 24, boxY, contentWidth - 48, offerBoxHeight, 18)
        ctx.fill()
        ctx.stroke()

        ctx.textBaseline = 'middle'
        const firstY = boxY + offerBoxHeight / 2 - ((offerLines.length - 1) * offerLineHeight) / 2
        withTextShadow(ctx, () => {
            ctx.fillStyle = offerFill
            offerLines.forEach((line, idx) => {
                drawFitSingleLine(
                    ctx,
                    line,
                    width / 2,
                    firstY + idx * offerLineHeight,
                    contentWidth - 104,
                    30,
                    20,
                    '700'
                )
            })
        }, { blur: 10, offsetY: 2 })
        ctx.textBaseline = 'alphabetic'
    }

    // 6. Branding footer bar
    if (!input.showFooter) return

    ctx.fillStyle = 'rgba(9, 13, 22, 0.94)'
    ctx.beginPath()
    ctx.roundRect(padX, footerTop, contentWidth, footerHeight, 24)
    ctx.fill()
    ctx.strokeStyle = `${accentHex}88`
    ctx.lineWidth = 2
    ctx.stroke()

    const logoX = padX + 22
    const logoY = footerTop + (footerHeight - logoSize) / 2
    drawBrandBadge(
        ctx,
        logoImg,
        input.gymName,
        accentHex,
        template.secondaryHex,
        logoX,
        logoY,
        logoSize,
        18
    )

    const textLeftX = logoX + logoSize + 22
    const rightLimit = padX + contentWidth - 22
    const rightWidth = Math.max(120, rightLimit - textLeftX)
    let textY = footerTop + (footerHeight - textBlockHeight) / 2 + nameSize * 0.82

    ctx.textAlign = 'left'
    ctx.fillStyle = '#FFFFFF'
    drawFitSingleLine(ctx, input.gymName || 'Gym Name', textLeftX, textY, rightWidth, nameSize, 20)

    if (hasMetaRow) {
        textY += rowGap + metaSize
        let metaX = textLeftX
        const glyphSize = Math.round(metaSize * 0.86)

        if (phoneText) {
            drawGlyph(ctx, 'phone', metaX, textY - glyphSize * 0.84, glyphSize, template.secondaryHex)
            ctx.fillStyle = template.secondaryHex
            ctx.font = `600 ${metaSize}px ${FONT_STACK}`
            ctx.fillText(phoneText, metaX + glyphSize + 10, textY)
            metaX += glyphSize + 10 + ctx.measureText(phoneText).width + 26
        }

        if (instaText) {
            const handle = instaText.startsWith('@') ? instaText : `@${instaText}`
            drawGlyph(ctx, 'instagram', metaX, textY - glyphSize * 0.86, glyphSize, '#E1306C')
            ctx.fillStyle = '#FFFFFF'
            drawFitSingleLine(
                ctx,
                handle,
                metaX + glyphSize + 10,
                textY,
                Math.max(70, rightLimit - (metaX + glyphSize + 10)),
                metaSize,
                16,
                '600'
            )
        }
    }

    if (hasTimingsRow) {
        textY += rowGap + timeSize
        const glyphSize = Math.round(timeSize * 0.86)
        drawGlyph(ctx, 'clock', textLeftX, textY - glyphSize * 0.84, glyphSize, 'rgba(255,255,255,0.78)')
        ctx.fillStyle = 'rgba(255, 255, 255, 0.84)'
        drawFitSingleLine(
            ctx,
            timingsText,
            textLeftX + glyphSize + 10,
            textY,
            Math.max(90, rightWidth - (glyphSize + 10)),
            timeSize,
            15,
            '500'
        )
    }
}