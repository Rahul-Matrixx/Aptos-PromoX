import { Link } from "react-router-dom";
import { Sparkles, Tag } from "lucide-react";
import type { Promotion } from "@/types/api";
import { formatInr } from "@/utils/currency";

export function describePromotionBadge(rule: Promotion): string {
  const discount = rule.discount as Record<string, number | undefined>;
  switch (rule.promotion_type) {
    case "item_percentage":
    case "category_percentage":
      return `${discount.percent ?? 0}% OFF`;
    case "item_fixed":
    case "category_fixed":
      return `${formatInr(discount.amount_minor ?? 0)} OFF`;
    case "buy_x_get_y":
      return `Buy ${discount.buy_quantity ?? 1} Get ${discount.get_quantity ?? 1}`;
    case "bundle":
      return `Bundle ${discount.quantity ?? 2} for ${formatInr(discount.bundle_price_minor ?? 0)}`;
    case "order_threshold":
      return discount.percent !== undefined
        ? `${discount.percent}% OFF Orders ≥ ${formatInr(discount.threshold_minor ?? 0)}`
        : `${formatInr(discount.amount_minor ?? 0)} OFF Orders ≥ ${formatInr(discount.threshold_minor ?? 0)}`;
    case "nth_visit":
      return discount.percent !== undefined
        ? `Visit #${discount.visit_number ?? 1}: ${discount.percent}% OFF`
        : `Visit #${discount.visit_number ?? 1}: ${formatInr(discount.amount_minor ?? 0)} OFF`;
    case "once_per_30_days":
      return discount.percent !== undefined
        ? `${discount.percent}% OFF (30-Day Claim)`
        : `${formatInr(discount.amount_minor ?? 0)} OFF (30-Day Claim)`;
    default:
      return "Special Offer";
  }
}

export function PromoBannerSection({
  version,
  rules,
  loading,
}: {
  version: number;
  rules: Promotion[];
  loading: boolean;
}) {
  if (loading) {
    return (
      <div className="grid gap-4 md:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-32 animate-pulse rounded-2xl bg-slate-200" />
        ))}
      </div>
    );
  }

  if (!rules.length) {
    return null;
  }

  return (
    <section aria-label="Active published promotions" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-brand-600" />
          <h2 className="text-lg font-bold text-navy-900">Live Published Promotions</h2>
        </div>
        <span className="rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
          Rule Snapshot v{version}
        </span>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {rules.slice(0, 6).map((rule) => {
          const eligibility = rule.eligibility as { categories?: string[]; skus?: string[] };
          const targetCategory = eligibility.categories?.[0];
          const targetSku = eligibility.skus?.[0];
          const ctaPath = targetCategory
            ? `/categories/${encodeURIComponent(targetCategory)}`
            : targetSku
              ? `/products/${encodeURIComponent(targetSku)}`
              : "/products";

          return (
            <Link
              key={rule.id}
              to={ctaPath}
              className="group flex flex-col justify-between rounded-2xl border border-navy-800/10 bg-gradient-to-br from-navy-900 to-navy-800 p-5 text-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-brand-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                    <Tag className="h-3 w-3" />
                    {describePromotionBadge(rule)}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">{rule.id}</span>
                </div>
                <h3 className="mt-3 text-base font-semibold text-white group-hover:text-brand-100">
                  {rule.name}
                </h3>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                <span>
                  {targetCategory
                    ? `Category: ${targetCategory}`
                    : targetSku
                      ? `SKU: ${targetSku}`
                      : "Storewide eligible"}
                </span>
                <span className="font-semibold text-brand-500 group-hover:underline">
                  Shop eligible →
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
