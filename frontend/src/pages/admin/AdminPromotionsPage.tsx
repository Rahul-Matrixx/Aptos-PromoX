import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  Eye,
  History,
  Plus,
  Rocket,
  Trash2,
  X,
} from "lucide-react";
import { adminApi, type PromotionPayload } from "@/api/admin";
import { ApiError } from "@/api/client";
import type { RuleVersionSummary } from "@/api/promotions";
import { describePromotionBadge } from "@/components/PromoBannerSection";
import { EmptyState, ErrorState } from "@/components/StateFeedback";
import type { Promotion, PromotionType } from "@/types/api";

const PROMOTION_TYPES: { value: PromotionType; label: string }[] = [
  { value: "item_percentage", label: "Item Percentage (%)" },
  { value: "item_fixed", label: "Item Fixed (paise)" },
  { value: "category_percentage", label: "Category Percentage (%)" },
  { value: "category_fixed", label: "Category Fixed (paise)" },
  { value: "buy_x_get_y", label: "Buy X Get Y Free" },
  { value: "bundle", label: "Bundle Fixed Price" },
  { value: "order_threshold", label: "Order Threshold" },
  { value: "nth_visit", label: "Nth Visit Offer" },
  { value: "once_per_30_days", label: "Once Per 30 Days" },
];

interface PromoFormState {
  id: string;
  name: string;
  promotion_type: PromotionType;
  priority: string;
  exclusivity_group: string;
  active: boolean;
  skus: string;
  categories: string;
  customer_ids: string;
  discount_mode: "percent" | "amount_minor";
  percent: string;
  amount_minor: string;
  buy_quantity: string;
  get_quantity: string;
  buy_skus: string;
  get_skus: string;
  bundle_quantity: string;
  bundle_price_minor: string;
  threshold_minor: string;
  visit_number: string;
  starts_at: string;
  ends_at: string;
}

const defaultPromoForm = (): PromoFormState => ({
  id: "",
  name: "",
  promotion_type: "item_percentage",
  priority: "100",
  exclusivity_group: "",
  active: true,
  skus: "",
  categories: "",
  customer_ids: "",
  discount_mode: "percent",
  percent: "20",
  amount_minor: "5000",
  buy_quantity: "2",
  get_quantity: "1",
  buy_skus: "",
  get_skus: "",
  bundle_quantity: "2",
  bundle_price_minor: "199900",
  threshold_minor: "200000",
  visit_number: "1",
  starts_at: "",
  ends_at: "",
});

function splitCsv(value: string): string[] {
  return value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function toLocalDatetimeInput(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function AdminPromotionsPage() {
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [versions, setVersions] = useState<RuleVersionSummary[]>([]);
  const [inspectedVersion, setInspectedVersion] = useState<{
    version: number;
    rules: Promotion[];
    created_at: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingPromo, setEditingPromo] = useState<Promotion | null>(null);
  const [form, setForm] = useState<PromoFormState>(() => defaultPromoForm());
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [promos, versionList] = await Promise.all([
        adminApi.listPromotions(),
        adminApi.listRuleVersions(),
      ]);
      setPromotions(promos);
      setVersions(versionList);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load promotions.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openCreate = () => {
    setEditingPromo(null);
    setForm(defaultPromoForm());
    setModalOpen(true);
  };

  const openEdit = (promo: Promotion) => {
    const elig = promo.eligibility as { skus?: string[]; categories?: string[]; customer_ids?: string[] };
    const disc = promo.discount as {
      percent?: number;
      amount_minor?: number;
      buy_quantity?: number;
      get_quantity?: number;
      buy_skus?: string[];
      get_skus?: string[];
      quantity?: number;
      bundle_price_minor?: number;
      threshold_minor?: number;
      visit_number?: number;
    };
    setEditingPromo(promo);
    setForm({
      id: promo.id,
      name: promo.name,
      promotion_type: promo.promotion_type,
      priority: String(promo.priority),
      exclusivity_group: promo.exclusivity_group || "",
      active: promo.active,
      skus: (elig.skus || []).join(", "),
      categories: (elig.categories || []).join(", "),
      customer_ids: (elig.customer_ids || []).join(", "),
      discount_mode: disc.amount_minor !== undefined && disc.percent === undefined ? "amount_minor" : "percent",
      percent: String(disc.percent ?? 10),
      amount_minor: String(disc.amount_minor ?? 0),
      buy_quantity: String(disc.buy_quantity ?? 2),
      get_quantity: String(disc.get_quantity ?? 1),
      buy_skus: (disc.buy_skus || []).join(", "),
      get_skus: (disc.get_skus || []).join(", "),
      bundle_quantity: String(disc.quantity ?? 2),
      bundle_price_minor: String(disc.bundle_price_minor ?? 0),
      threshold_minor: String(disc.threshold_minor ?? 0),
      visit_number: String(disc.visit_number ?? 1),
      starts_at: toLocalDatetimeInput(promo.starts_at),
      ends_at: toLocalDatetimeInput(promo.ends_at),
    });
    setModalOpen(true);
  };

  const buildPayload = (): PromotionPayload => {
    const eligibility: Record<string, unknown> = {};
    const skus = splitCsv(form.skus);
    const categories = splitCsv(form.categories);
    const customerIds = splitCsv(form.customer_ids);
    if (skus.length) eligibility.skus = skus;
    if (categories.length) eligibility.categories = categories;
    if (customerIds.length) eligibility.customer_ids = customerIds;

    const discount: Record<string, unknown> = {};
    const t = form.promotion_type;
    if (t === "item_percentage" || t === "category_percentage") {
      discount.percent = Number(form.percent);
    } else if (t === "item_fixed" || t === "category_fixed") {
      discount.amount_minor = Number(form.amount_minor);
    } else if (t === "buy_x_get_y") {
      discount.buy_quantity = Number(form.buy_quantity);
      discount.get_quantity = Number(form.get_quantity);
      const buySkus = splitCsv(form.buy_skus);
      const getSkus = splitCsv(form.get_skus);
      if (buySkus.length) discount.buy_skus = buySkus;
      if (getSkus.length) discount.get_skus = getSkus;
    } else if (t === "bundle") {
      discount.quantity = Number(form.bundle_quantity);
      discount.bundle_price_minor = Number(form.bundle_price_minor);
    } else if (t === "order_threshold") {
      discount.threshold_minor = Number(form.threshold_minor);
      if (form.discount_mode === "percent") {
        discount.percent = Number(form.percent);
      } else {
        discount.amount_minor = Number(form.amount_minor);
      }
    } else if (t === "nth_visit") {
      discount.visit_number = Number(form.visit_number);
      if (form.discount_mode === "percent") {
        discount.percent = Number(form.percent);
      } else {
        discount.amount_minor = Number(form.amount_minor);
      }
    } else if (t === "once_per_30_days") {
      if (form.discount_mode === "percent") {
        discount.percent = Number(form.percent);
      } else {
        discount.amount_minor = Number(form.amount_minor);
      }
    }

    return {
      id: form.id.trim(),
      name: form.name.trim(),
      promotion_type: t,
      priority: Number(form.priority) || 100,
      exclusivity_group: form.exclusivity_group.trim() || null,
      eligibility,
      discount,
      active: form.active,
      starts_at: form.starts_at ? new Date(form.starts_at).toISOString() : null,
      ends_at: form.ends_at ? new Date(form.ends_at).toISOString() : null,
    };
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    setFeedback(null);
    if (!form.id.trim() || !form.name.trim()) {
      setFeedback({ type: "error", text: "Rule ID and Name are required." });
      return;
    }
    setSaving(true);
    try {
      const payload = buildPayload();
      if (editingPromo) {
        await adminApi.updatePromotion(editingPromo.id, payload);
        setFeedback({ type: "success", text: `Updated draft rule ${payload.id}. Publish to activate.` });
      } else {
        await adminApi.createPromotion(payload);
        setFeedback({ type: "success", text: `Created draft rule ${payload.id}. Publish to activate.` });
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof ApiError ? err.message : "Failed to save promotion rule.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (promo: Promotion) => {
    setFeedback(null);
    try {
      await adminApi.deletePromotion(promo.id);
      setFeedback({ type: "success", text: `Deleted draft rule ${promo.id}. Publish to update snapshot.` });
      await loadData();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof ApiError ? err.message : "Failed to delete promotion.",
      });
    }
  };

  const handlePublish = async () => {
    setFeedback(null);
    setPublishing(true);
    try {
      const res = await adminApi.publishPromotions();
      setFeedback({
        type: "success",
        text: `Published Rule Snapshot v${res.version} with ${res.count} active rule(s).`,
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof ApiError ? err.message : "Failed to publish promotions.",
      });
    } finally {
      setPublishing(false);
    }
  };

  const handleInspectVersion = async (version: number) => {
    setFeedback(null);
    try {
      const details = await adminApi.getRuleVersion(version);
      setInspectedVersion(details);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof ApiError ? err.message : "Failed to load rule version.",
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">P3 Promotion Management</h1>
          <p className="mt-1 text-sm text-slate-600">
            Configure draft promotion rules and atomically publish immutable rule snapshots.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={publishing}
            onClick={handlePublish}
            className="inline-flex items-center gap-2 rounded-xl bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-navy-800 disabled:opacity-60"
          >
            <Rocket className="h-4 w-4 text-brand-500" />
            {publishing ? "Publishing..." : "Publish Active Rules"}
          </button>

          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700"
          >
            <Plus className="h-4 w-4" />
            New Promotion Rule
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`flex items-center gap-2 rounded-xl border p-3.5 text-sm ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {loading ? (
        <div className="h-64 animate-pulse rounded-2xl bg-slate-200" />
      ) : error ? (
        <ErrorState title="Could not load promotions" message={error} onRetry={loadData} />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
          {/* Draft Rules Table */}
          <div>
            {promotions.length === 0 ? (
              <EmptyState
                title="No promotion rules configured"
                description="Create a promotion rule and publish it to activate discounts in the P3 pricing engine."
                actionLabel="Create Promotion Rule"
                onAction={openCreate}
              />
            ) : (
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="border-b border-slate-200 px-5 py-4">
                  <h2 className="text-sm font-bold text-navy-900">
                    Draft Promotion Rules ({promotions.length})
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                      <tr>
                        <th className="px-5 py-3">Rule</th>
                        <th className="px-4 py-3">Offer</th>
                        <th className="px-4 py-3 text-right">Priority</th>
                        <th className="px-4 py-3">Group</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-5 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {promotions.map((promo) => (
                        <tr key={promo.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3.5">
                            <div className="font-semibold text-navy-900">{promo.name}</div>
                            <div className="font-mono text-xs text-slate-500">
                              {promo.id} • {promo.promotion_type}
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-700">
                              {describePromotionBadge(promo)}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono text-xs">
                            {promo.priority}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs text-slate-600">
                            {promo.exclusivity_group || "—"}
                          </td>
                          <td className="px-4 py-3.5">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                promo.active
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-slate-100 text-slate-600"
                              }`}
                            >
                              {promo.active ? "Active" : "Draft/Off"}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEdit(promo)}
                                aria-label={`Edit ${promo.id}`}
                                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-brand-600"
                              >
                                <Edit3 className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDelete(promo)}
                                aria-label={`Delete ${promo.id}`}
                                className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Version History */}
          <aside className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="flex items-center gap-2 text-sm font-bold text-navy-900">
                <History className="h-4 w-4 text-brand-600" />
                Published Rule Versions
              </h2>
              {versions.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500">
                  No snapshots published yet. Click &ldquo;Publish Active Rules&rdquo; to publish v1.
                </p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {versions.map((ver, idx) => (
                    <li
                      key={ver.version}
                      className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2 font-semibold text-navy-900">
                          <span>Version {ver.version}</span>
                          {idx === 0 && (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                              LIVE
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {ver.count} rules • {new Date(ver.created_at).toLocaleString("en-IN")}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleInspectVersion(ver.version)}
                        aria-label={`Inspect version ${ver.version}`}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-brand-600"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {inspectedVersion && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase text-navy-900">
                    Snapshot v{inspectedVersion.version} ({inspectedVersion.rules.length} rules)
                  </h3>
                  <button
                    type="button"
                    onClick={() => setInspectedVersion(null)}
                    className="text-xs text-slate-500 hover:text-navy-900"
                  >
                    Close
                  </button>
                </div>
                <pre className="mt-3 max-h-64 overflow-auto rounded-xl bg-navy-950 p-3 text-[11px] text-slate-200">
                  {JSON.stringify(inspectedVersion.rules, null, 2)}
                </pre>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Rule Builder Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-navy-900">
                {editingPromo ? `Edit Rule ${editingPromo.id}` : "Create Promotion Rule"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="promo-id" className="block text-xs font-semibold text-slate-700">
                    Rule ID *
                  </label>
                  <input
                    id="promo-id"
                    type="text"
                    disabled={Boolean(editingPromo)}
                    value={form.id}
                    onChange={(e) => setForm({ ...form, id: e.target.value })}
                    placeholder="SHIRT40"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm disabled:bg-slate-100"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="promo-type" className="block text-xs font-semibold text-slate-700">
                    Promotion Type *
                  </label>
                  <select
                    id="promo-type"
                    value={form.promotion_type}
                    onChange={(e) =>
                      setForm({ ...form, promotion_type: e.target.value as PromotionType })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  >
                    {PROMOTION_TYPES.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="promo-name" className="block text-xs font-semibold text-slate-700">
                  Promotion Name *
                </label>
                <input
                  id="promo-name"
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="40% off cotton shirts"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  required
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="promo-priority" className="block text-xs font-semibold text-slate-700">
                    Priority (lower wins ties)
                  </label>
                  <input
                    id="promo-priority"
                    type="number"
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="promo-group" className="block text-xs font-semibold text-slate-700">
                    Exclusivity Group (optional)
                  </label>
                  <input
                    id="promo-group"
                    type="text"
                    value={form.exclusivity_group}
                    onChange={(e) => setForm({ ...form, exclusivity_group: e.target.value })}
                    placeholder="seasonal-offers"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {/* Dynamic Discount Config */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                <div className="text-xs font-bold uppercase text-navy-900">Discount Parameters</div>

                {(form.promotion_type === "item_percentage" ||
                  form.promotion_type === "category_percentage") && (
                  <div>
                    <label htmlFor="promo-percent" className="block text-xs font-semibold text-slate-700">
                      Percent (0–100) *
                    </label>
                    <input
                      id="promo-percent"
                      type="number"
                      min="0"
                      max="100"
                      value={form.percent}
                      onChange={(e) => setForm({ ...form, percent: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                )}

                {(form.promotion_type === "item_fixed" ||
                  form.promotion_type === "category_fixed") && (
                  <div>
                    <label htmlFor="promo-amount" className="block text-xs font-semibold text-slate-700">
                      Fixed Discount (paise) *
                    </label>
                    <input
                      id="promo-amount"
                      type="number"
                      min="0"
                      value={form.amount_minor}
                      onChange={(e) => setForm({ ...form, amount_minor: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                )}

                {form.promotion_type === "buy_x_get_y" && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Buy Quantity</label>
                      <input
                        type="number"
                        min="1"
                        value={form.buy_quantity}
                        onChange={(e) => setForm({ ...form, buy_quantity: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Get Quantity</label>
                      <input
                        type="number"
                        min="1"
                        value={form.get_quantity}
                        onChange={(e) => setForm({ ...form, get_quantity: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Buy SKUs (CSV)</label>
                      <input
                        type="text"
                        value={form.buy_skus}
                        onChange={(e) => setForm({ ...form, buy_skus: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Get SKUs (CSV)</label>
                      <input
                        type="text"
                        value={form.get_skus}
                        onChange={(e) => setForm({ ...form, get_skus: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                )}

                {form.promotion_type === "bundle" && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Bundle Quantity (≥2)</label>
                      <input
                        type="number"
                        min="2"
                        value={form.bundle_quantity}
                        onChange={(e) => setForm({ ...form, bundle_quantity: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Bundle Price (paise)</label>
                      <input
                        type="number"
                        min="0"
                        value={form.bundle_price_minor}
                        onChange={(e) => setForm({ ...form, bundle_price_minor: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                )}

                {(form.promotion_type === "order_threshold" ||
                  form.promotion_type === "nth_visit" ||
                  form.promotion_type === "once_per_30_days") && (
                  <div className="grid gap-3 sm:grid-cols-3">
                    {form.promotion_type === "order_threshold" && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700">Threshold (paise)</label>
                        <input
                          type="number"
                          min="0"
                          value={form.threshold_minor}
                          onChange={(e) => setForm({ ...form, threshold_minor: e.target.value })}
                          className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                        />
                      </div>
                    )}
                    {form.promotion_type === "nth_visit" && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700">Visit Number</label>
                        <input
                          type="number"
                          min="1"
                          value={form.visit_number}
                          onChange={(e) => setForm({ ...form, visit_number: e.target.value })}
                          className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                        />
                      </div>
                    )}
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Reward Type</label>
                      <select
                        value={form.discount_mode}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            discount_mode: e.target.value as "percent" | "amount_minor",
                          })
                        }
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                      >
                        <option value="percent">Percent (%)</option>
                        <option value="amount_minor">Fixed (paise)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        {form.discount_mode === "percent" ? "Percent" : "Amount (paise)"}
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={form.discount_mode === "percent" ? form.percent : form.amount_minor}
                        onChange={(e) =>
                          setForm(
                            form.discount_mode === "percent"
                              ? { ...form, percent: e.target.value }
                              : { ...form, amount_minor: e.target.value },
                          )
                        }
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Eligibility & Schedule */}
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="promo-skus" className="block text-xs font-semibold text-slate-700">
                    Eligible SKUs (CSV)
                  </label>
                  <input
                    id="promo-skus"
                    type="text"
                    value={form.skus}
                    onChange={(e) => setForm({ ...form, skus: e.target.value })}
                    placeholder="shirt-classic-oxford"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="promo-categories" className="block text-xs font-semibold text-slate-700">
                    Eligible Categories (CSV)
                  </label>
                  <input
                    id="promo-categories"
                    type="text"
                    value={form.categories}
                    onChange={(e) => setForm({ ...form, categories: e.target.value })}
                    placeholder="clothing, footwear"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="promo-customers" className="block text-xs font-semibold text-slate-700">
                    Eligible Customer IDs (CSV)
                  </label>
                  <input
                    id="promo-customers"
                    type="text"
                    value={form.customer_ids}
                    onChange={(e) => setForm({ ...form, customer_ids: e.target.value })}
                    placeholder="U-123, U-456"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="promo-starts" className="block text-xs font-semibold text-slate-700">
                    Starts At (local time, optional)
                  </label>
                  <input
                    id="promo-starts"
                    type="datetime-local"
                    value={form.starts_at}
                    onChange={(e) => setForm({ ...form, starts_at: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="promo-ends" className="block text-xs font-semibold text-slate-700">
                    Ends At (local time, optional)
                  </label>
                  <input
                    id="promo-ends"
                    type="datetime-local"
                    value={form.ends_at}
                    onChange={(e) => setForm({ ...form, ends_at: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => setForm({ ...form, active: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-brand-600"
                />
                Include in next published rule snapshot
              </label>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                >
                  {saving ? "Saving..." : editingPromo ? "Update Draft" : "Create Draft"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
