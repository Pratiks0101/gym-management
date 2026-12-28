import { getMembershipPlans } from "@/app/actions/plans";
import { getOffers } from "@/app/actions/offers";
import { requireDashboardAuth } from "@/lib/supabase/require-dashboard-auth";
import { AddPlanForm } from "@/components/AddPlanForm";
import { PlansAndOffersTabs } from "@/components/PlansAndOffersTabs";
import ExportCsvButton from "@/components/ExportCsvButton";

export default async function PlansPage() {
    const auth = await requireDashboardAuth({
        metricLabel: 'dashboard.plans.page.auth',
        timeoutMessage: 'Session or gym details took too long to respond due to a connection issue. Retry to continue.',
    })

    if (!auth.ok) return auth.fallback

    const { role } = auth.ctx

    const isOwner = role === 'owner';
    const [plansResult, offersResult] = await Promise.all([
        getMembershipPlans(),
        getOffers(),
    ]);

    const plans = (plansResult?.data || []).map((p) => ({
        id: String(p.id),
        plan_name: String(p.plan_name),
        price: Number(p.price),
        duration_months: Number(p.duration_months),
        is_active: p.is_active ?? true,
        effective_from: p.effective_from ? String(p.effective_from).slice(0, 10) : null,
    }));
    const offers = offersResult?.data || [];

    return (
        <div className="p-4 sm:p-6 max-w-6xl mx-auto">
            <PlansAndOffersTabs
                plans={plans}
                offers={offers}
                isOwner={isOwner}
                addPlanForm={<AddPlanForm />}
                exportPlanButton={isOwner ? <ExportCsvButton resource="plans" /> : null}
            />
        </div>
    );
}