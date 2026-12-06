import { getMembers } from "@/app/actions/members";
import { getMembershipPlans } from "@/app/actions/plans";
import { getAuthGymContext } from "@/lib/supabase/auth-context";
import { redirect } from "next/navigation";
import RegisterMemberForm from "@/components/RegisterMemberForm";
import MembersTableList from "@/components/MembersTableList";

export default async function MembersPage() {
    const { user, gym, role } = await getAuthGymContext();
    if (!user) redirect('/login');
    if (!gym || !role) redirect('/access-pending');

    const isOwner = role === 'owner';

    const [membersRes, plansRes] = await Promise.all([
        getMembers(),
        getMembershipPlans(),
    ]);

    const members = (membersRes.data || []).map((member) => {
        const rawSubs = Array.isArray(member.subscriptions) ? member.subscriptions : [];
        const subscriptions = rawSubs
            .filter(
                (subscription): subscription is typeof subscription & { id: string } =>
                    Boolean(subscription) && "id" in subscription && typeof subscription.id === "string"
            )
            .map((sub) => {
                const rawPlan = sub.membership_plans;
                const planObj = Array.isArray(rawPlan) ? (rawPlan[0] ?? null) : (rawPlan ?? null);

                return {
                    ...sub,
                    membership_plans: planObj
                        ? {
                            id: String((planObj as { id?: string | number }).id ?? sub.id),
                            price: Number((planObj as { price?: number | string | null }).price ?? 0),
                            plan_name: planObj.plan_name ?? null,
                            duration_months: planObj.duration_months ?? null,
                        }
                        : null,
                };
            });

        return {
            ...member,
            subscriptions,
        };
    });

    const plans = (plansRes.data || []).map((plan) => ({
        ...plan,
        id: String(plan.id),
        price: Number(plan.price ?? 0),
    }));
    const activePlans = plans.filter((p) => p.is_active !== false);

    return (
        <div className="p-4 sm:p-6 space-y-8 max-w-7xl mx-auto">
            <div>
                <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
                    Members
                </h1>
                <p className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm mt-1">
                    Register new gym members and view active subscriptions.
                </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm h-fit">
                    <h2 className="text-lg font-bold mb-4 text-slate-900 dark:text-white">
                        Register New Member
                    </h2>

                    {activePlans.length === 0 ? (
                        <div className="p-4 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-sm rounded-lg border border-amber-200 dark:border-amber-900/60">
                            Please create at least one active <strong className="font-semibold">Membership Plan</strong> before registering members.
                        </div>
                    ) : (
                        <RegisterMemberForm plans={activePlans} />
                    )}
                </div>

                <div className="lg:col-span-2 space-y-4">
                    <MembersTableList
                        initialMembers={members}
                        activePlans={activePlans}
                        isOwner={isOwner}
                    />
                </div>
            </div>
        </div>
    );
}