import { useCallback, useEffect, useMemo, useState } from "react";
import { BarChart3, Info } from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { adminApi } from "@/api/admin";
import { ApiError } from "@/api/client";
import { ErrorState } from "@/components/StateFeedback";
import type { Order, Product, Promotion } from "@/types/api";
import { formatInr } from "@/utils/currency";

const PIE_COLORS = ["#2563EB", "#0B132B", "#10B981", "#F59E0B", "#EF4444", "#6366F1", "#64748B"];

export function AdminAnalyticsPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [totalOrders, setTotalOrders] = useState(0);
  const [products, setProducts] = useState<Product[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ordersRes, productsRes, promosRes] = await Promise.all([
        adminApi.listOrders({ page: 1, page_size: 100 }),
        adminApi.listProducts({ page: 1, page_size: 100, include_inactive: true }),
        adminApi.listPromotions(),
      ]);
      setOrders(ordersRes.items);
      setTotalOrders(ordersRes.total);
      setProducts(productsRes.items);
      setPromotions(promosRes);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load analytics data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const kpis = useMemo(() => {
    const activeOrders = orders.filter((o) => o.status !== "cancelled");
    const grossInr = activeOrders.reduce((s, o) => s + o.original_total_minor, 0);
    const discountsMinor = activeOrders.reduce((s, o) => s + o.total_discount_minor, 0);
    const netMinor = activeOrders.reduce(
      (s, o) => s + (o.final_total_minor - o.refunded_total_minor),
      0,
    );
    const aovMinor = activeOrders.length > 0 ? Math.round(netMinor / activeOrders.length) : 0;
    return {
      grossInr,
      discountsMinor,
      netMinor,
      aovMinor,
      activeOrderCount: activeOrders.length,
    };
  }, [orders]);

  const salesByDate = useMemo(() => {
    const map = new Map<string, { date: string; netInr: number; discountInr: number; orders: number }>();
    orders
      .filter((o) => o.status !== "cancelled")
      .forEach((order) => {
        const day = order.created_at.slice(0, 10);
        const entry = map.get(day) || { date: day, netInr: 0, discountInr: 0, orders: 0 };
        entry.netInr += Math.round((order.final_total_minor - order.refunded_total_minor) / 100);
        entry.discountInr += Math.round(order.total_discount_minor / 100);
        entry.orders += 1;
        map.set(day, entry);
      });
    return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [orders]);

  const orderStatusBreakdown = useMemo(() => {
    const counts: Record<string, number> = {};
    orders.forEach((o) => {
      counts[o.status] = (counts[o.status] ?? 0) + 1;
    });
    return Object.entries(counts).map(([name, value]) => ({
      name: name.replace(/_/g, " "),
      value,
    }));
  }, [orders]);

  const topProducts = useMemo(() => {
    const map = new Map<string, { sku: string; name: string; revenueInr: number; units: number }>();
    orders
      .filter((o) => o.status !== "cancelled")
      .forEach((order) => {
        order.items.forEach((item) => {
          const cur = map.get(item.sku) || { sku: item.sku, name: item.product_name, revenueInr: 0, units: 0 };
          cur.revenueInr += Math.round(item.final_minor / 100);
          cur.units += item.quantity - item.returned_quantity;
          map.set(item.sku, cur);
        });
      });
    return Array.from(map.values())
      .sort((a, b) => b.revenueInr - a.revenueInr)
      .slice(0, 8);
  }, [orders]);

  const promoPerformance = useMemo(() => {
    const map = new Map<string, { rule: string; name: string; savingsInr: number; uses: number }>();
    orders
      .filter((o) => o.status !== "cancelled")
      .forEach((order) => {
        order.applied_promotions.forEach((promo) => {
          const cur = map.get(promo.rule) || {
            rule: promo.rule,
            name: promo.name || promo.rule,
            savingsInr: 0,
            uses: 0,
          };
          cur.savingsInr += Math.round(promo.saving / 100);
          cur.uses += 1;
          map.set(promo.rule, cur);
        });
      });
    return Array.from(map.values()).sort((a, b) => b.savingsInr - a.savingsInr);
  }, [orders]);

  const inventoryByCategory = useMemo(() => {
    const map = new Map<string, { category: string; stock: number; skus: number }>();
    products.forEach((p) => {
      const cur = map.get(p.category_name) || { category: p.category_name, stock: 0, skus: 0 };
      cur.stock += p.stock_quantity;
      cur.skus += 1;
      map.set(p.category_name, cur);
    });
    return Array.from(map.values());
  }, [products]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-200" />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-2xl bg-slate-200" />
      </div>
    );
  }

  if (error) {
    return <ErrorState title="Could not load analytics" message={error} onRetry={loadAnalytics} />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-navy-900">
          <BarChart3 className="h-6 w-6 text-brand-600" />
          Sales &amp; Promotion Analytics
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Computed live from backend orders, catalog inventory, and promotion snapshots ({promotions.length} draft rules).
        </p>
      </div>

      {totalOrders > 100 && (
        <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Aggregating the latest 100 of {totalOrders} total orders via <span className="font-mono">/api/admin/orders</span>. A server-side SQL aggregation endpoint (<span className="font-mono">/api/admin/analytics</span>) is recommended for full-history aggregation at scale.
          </span>
        </div>
      )}

      {/* KPI Summary */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="text-xs font-semibold text-slate-500">Gross Merchandise Value</div>
          <div className="mt-2 text-2xl font-bold text-navy-900">{formatInr(kpis.grossInr)}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="text-xs font-semibold text-slate-500">Net Revenue (After Refunds)</div>
          <div className="mt-2 text-2xl font-bold text-navy-900">{formatInr(kpis.netMinor)}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="text-xs font-semibold text-slate-500">Promotional Savings Granted</div>
          <div className="mt-2 text-2xl font-bold text-emerald-700">
            {formatInr(kpis.discountsMinor)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="text-xs font-semibold text-slate-500">Average Order Value</div>
          <div className="mt-2 text-2xl font-bold text-navy-900">{formatInr(kpis.aovMinor)}</div>
          <div className="mt-0.5 text-xs text-slate-500">{kpis.activeOrderCount} non-cancelled order(s)</div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-sm font-bold text-navy-900">Daily Net Sales &amp; Discounts (₹)</h2>
          {salesByDate.length === 0 ? (
            <p className="py-20 text-center text-sm text-slate-500">
              No sales data recorded yet.
            </p>
          ) : (
            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%" minWidth={200} minHeight={240}>
                <AreaChart data={salesByDate}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Area type="monotone" dataKey="netInr" name="Net Sales (₹)" stroke="#2563EB" fill="#DBEAFE" />
                  <Area type="monotone" dataKey="discountInr" name="Discounts (₹)" stroke="#10B981" fill="#D1FAE5" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-sm font-bold text-navy-900">Order Status Distribution</h2>
          {orderStatusBreakdown.length === 0 ? (
            <p className="py-20 text-center text-sm text-slate-500">
              No orders placed yet.
            </p>
          ) : (
            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%" minWidth={200} minHeight={240}>
                <PieChart>
                  <Pie
                    data={orderStatusBreakdown}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={85}
                    label
                  >
                    {orderStatusBreakdown.map((entry, idx) => (
                      <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-sm font-bold text-navy-900">Top Products by Revenue (₹)</h2>
          {topProducts.length === 0 ? (
            <p className="py-20 text-center text-sm text-slate-500">
              No product sales recorded yet.
            </p>
          ) : (
            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%" minWidth={200} minHeight={240}>
                <BarChart data={topProducts} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis dataKey="sku" type="category" width={110} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="revenueInr" name="Revenue (₹)" fill="#0B132B" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-sm font-bold text-navy-900">Promotion Performance (Savings ₹)</h2>
          {promoPerformance.length === 0 ? (
            <p className="py-20 text-center text-sm text-slate-500">
              No applied promotions in recorded orders yet.
            </p>
          ) : (
            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%" minWidth={200} minHeight={240}>
                <BarChart data={promoPerformance}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="rule" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="savingsInr" name="Total Savings (₹)" fill="#2563EB" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Category Inventory Snapshot */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-sm font-bold text-navy-900">Catalog Stock by Category</h2>
        {inventoryByCategory.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">No catalog inventory available.</p>
        ) : (
          <div className="mt-4 h-60 w-full">
            <ResponsiveContainer width="100%" height="100%" minWidth={200} minHeight={220}>
              <BarChart data={inventoryByCategory}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="category" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="stock" name="Units in Stock" fill="#3B82F6" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}
