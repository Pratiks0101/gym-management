import imageCompression from 'browser-image-compression'
import { cropImageToCover, loadImage } from './image-crop'
import { getImageExtension, MAX_UPLOAD_BYTES, validateImageUpload, type UploadImageKind } from './image-limits'

type ImagePreset = {
    kind: UploadImageKind
    maxWidthOrHeight: number
    maxSizeMB: number
    quality: number
    crop?: { width: number; height: number }
}

export const IMAGE_PRESETS = {
    logo: { kind: 'logo', maxWidthOrHeight: 512, maxSizeMB: 0.05, quality: 0.85 },
    banner: { kind: 'banner', maxWidthOrHeight: 1600, maxSizeMB: 0.2, quality: 0.8 },
    bannerCover: {
        kind: 'banner',
        maxWidthOrHeight: 1600,
        maxSizeMB: 0.15,
        quality: 0.8,
        crop: { width: 1600, height: 533 },
    },
    memberPhoto: {
        kind: 'memberPhoto',
        maxWidthOrHeight: 256,
        maxSizeMB: 0.03,
        quality: 0.8,
        crop: { width: 256, height: 256 },
    },
} satisfies Record<string, ImagePreset>

export type ImagePresetName = keyof typeof IMAGE_PRESETS

// Safari cannot encode WebP from a canvas and silently returns PNG instead.
function canEncodeWebp() {
    return document.createElement('canvas').toDataURL('image/webp').startsWith('data:image/webp')
}

async function hasTransparency(file: File): Promise<boolean> {
    if (file.type === 'image/jpeg') return false

    const img = await loadImage(file)
    const scale = Math.min(1, 512 / Math.max(img.width, img.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.width * scale))
    canvas.height = Math.max(1, Math.round(img.height * scale))

    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Could not get canvas context')
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)

    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
    for (let i = 3; i < data.length; i += 4) {
        if (data[i] < 255) return true
    }
    return false
}

/**
 * Resizes and re-encodes an image before upload. Always returns a new file (WebP,
 * or JPEG/PNG where WebP is unsupported) and throws rather than falling back to
 * the original.
 */
export async function compressImage(file: File, presetName: ImagePresetName): Promise<File> {
    const preset: ImagePreset = IMAGE_PRESETS[presetName]

    const source = preset.crop
        ? await cropImageToCover(file, preset.crop.width, preset.crop.height)
        : file

    const fileType = canEncodeWebp()
        ? 'image/webp'
        : (await hasTransparency(source))
            ? 'image/png'
            : 'image/jpeg'

    const encode = (alwaysKeepResolution: boolean) =>
        imageCompression(source, {
            maxWidthOrHeight: preset.maxWidthOrHeight,
            maxSizeMB: preset.maxSizeMB,
            initialQuality: preset.quality,
            fileType,
            // The default worker loads the library from a public CDN.
            useWebWorker: false,
            alwaysKeepResolution,
        })

    // PNG has no real quality setting, so it must be allowed to shrink to meet the target.
    let output = await encode(fileType !== 'image/png')
    // Very detailed images can miss the cap on quality alone, so shrink those too.
    if (output.size > MAX_UPLOAD_BYTES[preset.kind]) output = await encode(false)

    const extension = getImageExtension(output.type)
    if (!extension) throw new Error('Failed to compress image. Please try another file.')

    const baseName = file.name.replace(/\.[^/.]+$/, '') || presetName
    const result = new File([output], `${baseName}.${extension}`, { type: output.type })

    const invalid = validateImageUpload(result, preset.kind)
    if (invalid) throw new Error(`${invalid} even after compression. Please choose a simpler image.`)

    return result
}
