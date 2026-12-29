// Shared by the browser compression helper and the upload server actions.

export type UploadImageKind = 'logo' | 'banner' | 'memberPhoto'

export const MAX_UPLOAD_BYTES: Record<UploadImageKind, number> = {
    logo: 200 * 1024,
    banner: 500 * 1024,
    memberPhoto: 150 * 1024,
}

export const IMAGE_CACHE_CONTROL = '31536000' // 1 year; safe because every upload gets a new timestamped path

const EXTENSIONS: Record<string, string> = {
    'image/webp': 'webp',
    'image/jpeg': 'jpg',
    'image/png': 'png',
}

export function getImageExtension(mimeType: string): string | null {
    return EXTENSIONS[mimeType] ?? null
}

export function validateImageUpload(file: File, kind: UploadImageKind): string | null {
    if (!getImageExtension(file.type)) {
        return 'Only WebP, JPEG or PNG images are allowed'
    }
    if (file.size > MAX_UPLOAD_BYTES[kind]) {
        return `Image exceeds the maximum size of ${MAX_UPLOAD_BYTES[kind] / 1024} KB`
    }
    return null
}
