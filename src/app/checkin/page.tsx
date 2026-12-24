import { cookies } from "next/headers"
import CheckInClient, { type RememberedMember } from "@/components/CheckInClient"
import { getStaticCheckInMetadata, type StaticCheckInMetadata } from "@/app/actions/attendance"

const COOKIE_PREFIX = 'gym_remembered_member_'

function isValidRememberedMember(value: unknown): value is RememberedMember {
    if (!value || typeof value !== 'object') return false
    const candidate = value as Record<string, unknown>
    return (
        typeof candidate.phone === 'string' &&
        candidate.phone.length > 0 &&
        typeof candidate.fullName === 'string' &&
        candidate.fullName.length > 0
    )
}

function parseRememberedMember(rawValue: string | undefined): RememberedMember | null {
    if (!rawValue) return null
    try {
        const parsed: unknown = JSON.parse(decodeURIComponent(rawValue))
        if (isValidRememberedMember(parsed)) {
            return {
                memberId: typeof parsed.memberId === 'string' ? parsed.memberId : '',
                fullName: parsed.fullName,
                phone: parsed.phone,
            }
        }
    } catch {
        return null
    }
    return null
}

export default async function MobileCheckInPage({
    searchParams,
}: {
    searchParams: Promise<{ gym?: string; token?: string; mode?: string }>
}) {
    const resolvedParams = await searchParams
    const gymId = resolvedParams.gym ?? null
    const token = resolvedParams.token ?? null
    const isStaticMode = resolvedParams.mode === 'static'

    let initialRememberedMember: RememberedMember | null = null
    if (gymId) {
        const cookieStore = await cookies()
        const cookieVal = cookieStore.get(`${COOKIE_PREFIX}${gymId}`)?.value
        initialRememberedMember = parseRememberedMember(cookieVal)
    }

    let staticMeta: StaticCheckInMetadata | null = null
    if (isStaticMode) {
        staticMeta = gymId && token
            ? await getStaticCheckInMetadata(gymId, token)
            : {
                valid: false,
                code: 'INVALID_TOKEN',
                message: 'Invalid or missing QR code parameters. Please scan the QR code again.',
            }
    }

    return (
        <CheckInClient
            key={`${gymId ?? ''}:${isStaticMode ? 'static' : 'dynamic'}`}
            gymId={gymId}
            token={token}
            mode={isStaticMode ? 'static_gps' : 'dynamic_qr'}
            staticMeta={staticMeta}
            initialRememberedMember={initialRememberedMember}
        />
    )
}