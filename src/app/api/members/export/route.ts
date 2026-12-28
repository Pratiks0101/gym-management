import { toCsv } from '@/lib/csv'
import { csvResponse, fetchAllPages, formatExportDate, requireExportOwner } from '@/lib/csv-export'
import { getIstTodayIso } from '@/lib/dates'

export async function GET() {
    const auth = await requireExportOwner()
    if (auth.error) return auth.error

    try {
        const [members, plans] = await Promise.all([
            fetchAllPages((after) => {
                let query = auth.supabase
                    .from('members')
                    .select('id, full_name, phone, email, gender, photo_url, status, created_at')
                    .eq('gym_id', auth.gymId)
                    .order('id')
                    .limit(500)
                if (after) query = query.gt('id', after)
                return query
            }),
            fetchAllPages((after) => {
                let query = auth.supabase
                    .from('membership_plans')
                    .select('id, plan_name')
                    .eq('gym_id', auth.gymId)
                    .order('id')
                    .limit(500)
                if (after) query = query.gt('id', after)
                return query
            }),
        ])

        const planNames = new Map(plans.map((plan) => [plan.id, plan.plan_name]))
        const todayIstKey = getIstTodayIso()
        const subscriptionsByMember = new Map<string, {
            id: string
            member_id: string
            plan_id: string | null
            start_date: string | null
            end_date: string | null
            total_amount: number | null
            amount_paid: number | null
            discount: number | null
            due_amount: number | null
            payment_status: string | null
            status: string | null
            created_at: string | null
        }>()

        for (let offset = 0; offset < members.length; offset += 100) {
            const ids = members.slice(offset, offset + 100).map((member) => member.id)
            const subscriptions = await fetchAllPages((after) => {
                let query = auth.supabase
                    .from('subscriptions')
                    .select('id, member_id, plan_id, start_date, end_date, total_amount, amount_paid, discount, due_amount, payment_status, status, created_at')
                    .eq('gym_id', auth.gymId)
                    .in('member_id', ids)
                    .order('id')
                    .limit(500)
                if (after) query = query.gt('id', after)
                return query
            })

            for (const sub of subscriptions) {
                const current = subscriptionsByMember.get(sub.member_id)
                const end = sub.end_date?.slice(0, 10) ?? ''
                const currentEnd = current?.end_date?.slice(0, 10) ?? ''
                const createdAt = sub.created_at ? Date.parse(sub.created_at) : -Infinity
                const currentCreatedAt = current?.created_at ? Date.parse(current.created_at) : -Infinity
                if (Number.isNaN(createdAt) || Number.isNaN(currentCreatedAt)) {
                    throw new Error('Invalid subscription creation date')
                }
                if (!current || end > currentEnd
                    || (end === currentEnd && createdAt > currentCreatedAt)
                    || (end === currentEnd && createdAt === currentCreatedAt && sub.id > current.id)) {
                    subscriptionsByMember.set(sub.member_id, sub)
                }
            }
        }

        return csvResponse(toCsv([
            ['member_id', 'full_name', 'phone', 'email', 'gender', 'photo_url', 'member_status', 'created_at',
                'plan_name', 'start_date', 'end_date', 'total_amount', 'amount_paid', 'discount', 'due_amount', 'payment_status', 'status'],
            ...members.map((member) => {
                const sub = subscriptionsByMember.get(member.id)
                const effectiveStatus = !sub
                    ? 'none'
                    : !sub.end_date || sub.end_date.slice(0, 10) < todayIstKey
                        ? 'expired'
                        : sub.status || 'active'
                return [
                    member.id, member.full_name, member.phone, member.email, member.gender, member.photo_url,
                    member.status, formatExportDate(member.created_at),
                    sub?.plan_id ? planNames.get(sub.plan_id) : '',
                    formatExportDate(sub?.start_date), formatExportDate(sub?.end_date),
                    sub?.total_amount, sub?.amount_paid, sub?.discount, sub?.due_amount, sub?.payment_status,
                    effectiveStatus,
                ]
            }),
        ]), 'members')
    } catch (error) {
        console.error('[members export]:', error)
        return Response.json({ error: 'Could not export members. Please try again.' }, { status: 500 })
    }
}
