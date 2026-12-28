import { toCsv } from '@/lib/csv'
import { csvResponse, fetchAllPages, formatExportDate, requireExportOwner } from '@/lib/csv-export'

export async function GET() {
    const auth = await requireExportOwner()
    if (auth.error) return auth.error

    try {
        const plans = await fetchAllPages((after) => {
            let query = auth.supabase
                .from('membership_plans')
                .select('id, plan_name, duration_months, price, is_active, effective_from')
                .eq('gym_id', auth.gymId)
                .order('id')
                .limit(500)
            if (after) query = query.gt('id', after)
            return query
        })

        return csvResponse(toCsv([
            ['name', 'duration_months', 'price', 'is_active', 'effective_from'],
            ...plans.map((plan) => [
                plan.plan_name,
                plan.duration_months,
                plan.price,
                plan.is_active,
                formatExportDate(plan.effective_from),
            ]),
        ]), 'plans')
    } catch (error) {
        console.error('[plans export]:', error)
        return Response.json({ error: 'Could not export plans. Please try again.' }, { status: 500 })
    }
}
