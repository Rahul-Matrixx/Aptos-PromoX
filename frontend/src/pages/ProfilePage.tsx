import { useCallback, useEffect, useState } from "react";
import { Award, Mail, ShieldCheck, Tag, User as UserIcon } from "lucide-react";
import { authApi } from "@/api/auth";
import { ApiError } from "@/api/client";
import { ordersApi, type RedemptionRecord } from "@/api/orders";
import { ErrorState } from "@/components/StateFeedback";
import type { User } from "@/types/api";

export function ProfilePage() {
  const [profile, setProfile] = useState<User | null>(null);
  const [redemptions, setRedemptions] = useState<RedemptionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const me = await authApi.me();
      setProfile(me);
      const claims = await ordersApi.listRedemptions(me.id).catch(() => []);
      setRedemptions(claims);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load profile.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <div className="h-56 animate-pulse rounded-2xl bg-slate-200" />
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <ErrorState title="Could not load profile" message={error || "Profile unavailable."} onRetry={loadProfile} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
              <UserIcon className="h-7 w-7" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-navy-900">{profile.full_name}</h1>
              <p className="flex items-center gap-1.5 text-sm text-slate-600">
                <Mail className="h-3.5 w-3.5" />
                {profile.email}
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full bg-navy-900 px-3 py-1 text-xs font-semibold capitalize text-white">
            <ShieldCheck className="h-3.5 w-3.5 text-brand-500" />
            {profile.role}
          </span>
        </div>

        <div className="mt-6 grid gap-4 border-t border-slate-100 pt-6 sm:grid-cols-3">
          <div className="rounded-xl bg-slate-50 p-4">
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <Award className="h-3.5 w-3.5 text-brand-600" />
              Completed Visits
            </div>
            <div className="mt-1 text-2xl font-bold text-navy-900">{profile.visit_count}</div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              Next order evaluates Visit #{profile.visit_count + 1}
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 p-4">
            <div className="text-xs text-slate-500">Account Status</div>
            <div className="mt-1 text-lg font-bold text-emerald-700">
              {profile.is_active ? "Active" : "Inactive"}
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-slate-500">{profile.id}</div>
          </div>

          <div className="rounded-xl bg-slate-50 p-4">
            <div className="text-xs text-slate-500">Member Since</div>
            <div className="mt-1 text-base font-bold text-navy-900">
              {new Date(profile.created_at).toLocaleDateString("en-IN")}
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="flex items-center gap-2 text-base font-bold text-navy-900">
          <Tag className="h-4 w-4 text-brand-600" />
          30-Day Promotion Claim Ledger
        </h2>
        {redemptions.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            No once-per-30-days promotion claims recorded yet.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Promotion</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Reference</th>
                  <th className="px-4 py-2.5">Claimed At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {redemptions.map((claim) => (
                  <tr key={claim.id}>
                    <td className="px-4 py-2.5 font-mono font-semibold text-navy-900">
                      {claim.promotion_id}
                    </td>
                    <td className="px-4 py-2.5 capitalize">{claim.status}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-500">{claim.branch_id}</td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {new Date(claim.created_at).toLocaleString("en-IN")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
