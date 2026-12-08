import { CheckCircle2, Info, XCircle } from "lucide-react";
import type { PromotionAppliedDetail, PromotionRejectedDetail } from "@/types/api";
import { formatInr } from "@/utils/currency";

const REJECTION_REASON_LABELS: Record<string, string> = {
  exclusive_with: "Excluded by mutually exclusive offer",
  worse_total: "Superseded by higher total savings",
  already_redeemed: "Already claimed within 30 days",
  ineligible: "Cart does not meet offer eligibility",
  priority_tie_break: "Tie-broken by rule priority",
};

export function formatRejectionReason(reason: string): string {
  return REJECTION_REASON_LABELS[reason] || reason;
}

export function PromotionBreakdown({
  applied,
  rejected,
  ruleVersion,
}: {
  applied: PromotionAppliedDetail[];
  rejected: PromotionRejectedDetail[];
  ruleVersion?: number;
}) {
  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-navy-900">P3 Promotion Breakdown</h3>
        {ruleVersion !== undefined && (
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
            Rules v{ruleVersion}
          </span>
        )}
      </div>

      {/* Applied Offers */}
      <div>
        <div className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
          Applied ({applied.length})
        </div>
        {applied.length === 0 ? (
          <p className="mt-1.5 text-xs text-slate-500">No promotional discounts applied to this basket.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {applied.map((offer) => (
              <li
                key={offer.rule}
                className="flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2.5"
              >
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <div>
                    <div className="text-xs font-semibold text-navy-900">
                      {offer.name || offer.rule}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-600">
                      {offer.rule}
                      {offer.promotion_type ? ` • ${offer.promotion_type}` : ""}
                    </div>
                  </div>
                </div>
                <span className="shrink-0 text-xs font-bold text-emerald-700">
                  −{formatInr(offer.saving)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Rejected Offers */}
      <div>
        <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Evaluated &amp; Not Applied ({rejected.length})
        </div>
        {rejected.length === 0 ? (
          <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500">
            <Info className="h-3.5 w-3.5" />
            No competing or ineligible offers recorded.
          </p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {rejected.map((offer) => (
              <li
                key={`${offer.rule}-${offer.reason}`}
                className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
              >
                <div className="flex items-start gap-2">
                  <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <div>
                    <div className="font-medium text-slate-700">{offer.name || offer.rule}</div>
                    <div className="text-[11px] text-slate-500">
                      {formatRejectionReason(offer.reason)}
                    </div>
                  </div>
                </div>
                <span className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                  {offer.reason}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
