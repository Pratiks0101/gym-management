export function loadImage(file: Blob): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const img = document.createElement('img')
        const objectUrl = URL.createObjectURL(file)

        img.onload = () => {
            URL.revokeObjectURL(objectUrl)
            resolve(img)
        }
        img.onerror = () => {
            URL.revokeObjectURL(objectUrl)
            reject(new Error('Failed to load image. Please try another file.'))
        }

        img.src = objectUrl
    })
}

/**
 * Centre-crops to the target aspect ratio and scales to the target size. Returns a
 * lossless PNG so transparency survives until the final encode.
 */
export async function cropImageToCover(
    file: File,
    targetWidth: number,
    targetHeight: number
): Promise<File> {
    const img = await loadImage(file)
    const targetRatio = targetWidth / targetHeight
    const sourceRatio = img.width / img.height

    let sx = 0, sy = 0, sWidth = img.width, sHeight = img.height

    if (sourceRatio > targetRatio) {
        // image is wider than target, crop the sides
        sWidth = Math.round(img.height * targetRatio)
        sx = Math.round((img.width - sWidth) / 2)
    } else if (sourceRatio < targetRatio) {
        // image is taller than target, crop the top and bottom
        sHeight = Math.round(img.width / targetRatio)
        sy = Math.round((img.height - sHeight) / 2)
    }

    const canvas = document.createElement('canvas')
    canvas.width = targetWidth
    canvas.height = targetHeight

    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Could not get canvas context')

    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, sx, sy, sWidth, sHeight, 0, 0, targetWidth, targetHeight)

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('Failed to encode image')

    const baseName = file.name.replace(/\.[^/.]+$/, '') || 'image'
    return new File([blob], `${baseName}.png`, { type: 'image/png' })
}