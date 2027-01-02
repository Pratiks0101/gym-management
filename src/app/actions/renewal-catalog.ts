'use server'

import { getMembershipPlans } from '@/app/actions/plans'
import { getOffers } from '@/app/actions/offers'

export async function getRenewalCatalog() {
    const [plansRes, offersRes] = await Promise.all([
        getMembershipPlans(),
        getOffers(),
    ])

    return {
        plansRes,
        offersRes,
    }
}