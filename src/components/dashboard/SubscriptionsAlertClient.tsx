'use client'

import { ExpiringSubscriptionsWidget } from '@/components/dashboard/ExpiringSubscriptionsWidget'
import { ExpiredMembersWidget } from '@/components/dashboard/ExpiredMembersWidget'
import { OffersRetryBanner } from '@/components/dashboard/OffersRetryBanner'
import { useRenewalCatalog } from '@/hooks/useRenewalCatalog'

type AlertMember = Parameters<typeof ExpiringSubscriptionsWidget>[0]['expiringSoon'][number]
type ExpiredMember = Parameters<typeof ExpiredMembersWidget>[0]['expiredMembers'][number]

export function SubscriptionsAlertClient({
    expiringSoon,
    expiredMembers,
    gymName,
    todayIso,
    }: {
    expiringSoon: AlertMember[]
    expiredMembers: ExpiredMember[]
    gymName: string
    todayIso: string
    }) {
    const { plans, offers, isLoading, error, ensureCatalogLoaded } = useRenewalCatalog(todayIso)

    return (
        <div className="space-y-4">
        {error && <OffersRetryBanner message={error} />}
        <ExpiringSubscriptionsWidget
            expiringSoon={expiringSoon}
            gymName={gymName}
            plans={plans as never}
            offers={offers}
            onBeforeRenew={ensureCatalogLoaded}
            isCatalogLoading={isLoading}
        />
        <ExpiredMembersWidget
            expiredMembers={expiredMembers}
            gymName={gymName}
            plans={plans as never}
            offers={offers}
            onBeforeRenew={ensureCatalogLoaded}
            isCatalogLoading={isLoading}
        />
        </div>
    )
}