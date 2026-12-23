export type PosterMotifId =
    | 'rings-beams'
    | 'gulal'
    | 'diya-sparks'
    | 'arch-bow'
    | 'thread-weave'
    | 'kites'
    | 'mandala-gold'
    | 'tiranga'

export type MotifOption = {
    id: PosterMotifId
    label: string
    swatch: string
}

export const MOTIF_OPTIONS: MotifOption[] = [
    { id: 'rings-beams', label: 'Rings & Beams', swatch: '#F59E0B' },
    { id: 'gulal', label: 'Holi Colors', swatch: '#EC4899' },
    { id: 'diya-sparks', label: 'Diwali Sparks', swatch: '#FBBF24' },
    { id: 'arch-bow', label: 'Vijayadashami Arch', swatch: '#F97316' },
    { id: 'thread-weave', label: 'Rakhi Weave', swatch: '#FB7185' },
    { id: 'kites', label: 'Sankranti Kites', swatch: '#38BDF8' },
    { id: 'mandala-gold', label: 'Mandala Gold', swatch: '#EAB308' },
    { id: 'tiranga', label: 'Tiranga', swatch: '#FF671F' },
]

export function drawPosterMotif(
    ctx: CanvasRenderingContext2D,
    motif: PosterMotifId,
    width: number,
    height: number,
    accentHex: string,
    secondaryHex: string,
    hasCustomBg: boolean
) {
    const cx = width * 0.5
    const cy = height * 0.43
    const alpha = hasCustomBg ? 0.14 : 0.24

    ctx.save()
    ctx.globalAlpha = alpha

    switch (motif) {
        case 'gulal': {
            const blobs = [
                { x: 0.2, y: 0.26, r: 0.26, c: '#EC4899' },
                { x: 0.8, y: 0.3, r: 0.24, c: '#06B6D4' },
                { x: 0.28, y: 0.66, r: 0.22, c: '#EAB308' },
                { x: 0.75, y: 0.64, r: 0.25, c: '#A855F7' },
            ]
            for (const b of blobs) {
                const g = ctx.createRadialGradient(
                    width * b.x,
                    height * b.y,
                    10,
                    width * b.x,
                    height * b.y,
                    width * b.r
                )
                g.addColorStop(0, b.c)
                g.addColorStop(1, 'transparent')
                ctx.fillStyle = g
                ctx.fillRect(0, 0, width, height)
            }
            break
        }

        case 'diya-sparks': {
            ctx.strokeStyle = secondaryHex
            ctx.lineWidth = 2
            for (let i = 1; i <= 3; i++) {
                ctx.beginPath()
                ctx.arc(cx, cy, width * (0.14 * i), 0, Math.PI * 2)
                ctx.stroke()
            }
            const rays = 12
            ctx.strokeStyle = accentHex
            for (let i = 0; i < rays; i++) {
                const ang = (Math.PI * 2 * i) / rays
                ctx.beginPath()
                ctx.moveTo(cx + Math.cos(ang) * width * 0.24, cy + Math.sin(ang) * width * 0.24)
                ctx.lineTo(cx + Math.cos(ang) * width * 0.42, cy + Math.sin(ang) * width * 0.42)
                ctx.stroke()
            }
            break
        }

        case 'arch-bow': {
            ctx.strokeStyle = accentHex
            ctx.lineWidth = 3
            ctx.beginPath()
            ctx.arc(cx, height * 0.56, width * 0.38, Math.PI, 0)
            ctx.stroke()

            ctx.strokeStyle = secondaryHex
            ctx.lineWidth = 2
            ctx.beginPath()
            ctx.moveTo(cx - width * 0.34, cy)
            ctx.lineTo(cx + width * 0.34, cy)
            ctx.moveTo(cx, cy - height * 0.14)
            ctx.lineTo(cx, cy + height * 0.14)
            ctx.stroke()
            break
        }

        case 'thread-weave': {
            ctx.strokeStyle = secondaryHex
            ctx.lineWidth = 3
            for (const offset of [-28, 0, 28]) {
                ctx.beginPath()
                for (let x = 0; x <= width; x += 36) {
                    const y = cy + offset + Math.sin(x / 95) * 26
                    if (x === 0) ctx.moveTo(x, y)
                    else ctx.lineTo(x, y)
                }
                ctx.stroke()
            }
            break
        }

        case 'kites': {
            const kites = [
                { x: 0.24, y: 0.28, s: 56, c: accentHex },
                { x: 0.78, y: 0.34, s: 46, c: secondaryHex },
                { x: 0.68, y: 0.62, s: 42, c: accentHex },
            ]
            for (const k of kites) {
                const kx = width * k.x
                const ky = height * k.y
                ctx.fillStyle = k.c
                ctx.beginPath()
                ctx.moveTo(kx, ky - k.s)
                ctx.lineTo(kx + k.s * 0.75, ky)
                ctx.lineTo(kx, ky + k.s)
                ctx.lineTo(kx - k.s * 0.75, ky)
                ctx.closePath()
                ctx.fill()
            }
            break
        }

        case 'mandala-gold': {
            ctx.strokeStyle = accentHex
            for (const r of [0.18, 0.28, 0.38]) {
                ctx.lineWidth = 2
                ctx.beginPath()
                ctx.arc(cx, cy, width * r, 0, Math.PI * 2)
                ctx.stroke()
            }
            ctx.strokeStyle = secondaryHex
            for (let i = 0; i < 16; i++) {
                const ang = (Math.PI * 2 * i) / 16
                ctx.beginPath()
                ctx.moveTo(cx + Math.cos(ang) * width * 0.18, cy + Math.sin(ang) * width * 0.18)
                ctx.lineTo(cx + Math.cos(ang) * width * 0.38, cy + Math.sin(ang) * width * 0.38)
                ctx.stroke()
            }
            break
        }

        case 'rings-beams':
        default: {
            ctx.fillStyle = accentHex
            ctx.beginPath()
            ctx.moveTo(width * 0.1, 0)
            ctx.lineTo(width * 0.34, 0)
            ctx.lineTo(width * 0.05, height * 0.65)
            ctx.lineTo(-width * 0.15, height * 0.65)
            ctx.closePath()
            ctx.fill()

            ctx.strokeStyle = secondaryHex
            ctx.lineWidth = 2
            ctx.beginPath()
            ctx.arc(cx, cy, width * 0.34, 0, Math.PI * 2)
            ctx.stroke()

            ctx.strokeStyle = accentHex
            ctx.lineWidth = 1.5
            ctx.setLineDash([10, 14])
            ctx.beginPath()
            ctx.arc(cx, cy, width * 0.41, 0, Math.PI * 2)
            ctx.stroke()
            ctx.setLineDash([])
            break
        }

        case 'tiranga': {
            const grad = ctx.createLinearGradient(0, 0, width * 0.65, height)
            grad.addColorStop(0, '#FF671F')
            grad.addColorStop(0.48, '#FFFFFF')
            grad.addColorStop(0.55, '#F8FAFC')
            grad.addColorStop(1, '#046A38')
            ctx.fillStyle = grad
            ctx.fillRect(0, 0, width, height)

            const sheen = ctx.createRadialGradient(width * 0.5, height * 0.35, 20, width * 0.5, height * 0.35, width * 0.85)
            sheen.addColorStop(0, 'rgba(255, 255, 255, 0.22)')
            sheen.addColorStop(1, 'rgba(9, 13, 22, 0.35)')
            ctx.fillStyle = sheen
            ctx.fillRect(0, 0, width, height)
            break
        }
    }

    ctx.restore()
}