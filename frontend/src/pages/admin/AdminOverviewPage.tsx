import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  IndianRupee,
  Package,
  Receipt,
  Tag,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { adminApi } from "@/api/admin";
import { ApiError } from "@/api/client";
import { OrderStatusBadge } from "@/components/OrderStatusBadge";
import { ErrorState } from "@/components/StateFeedback";
import type { Order, Product, Promotion } from "@/types/api";
import { formatInr } from "@/utils/currency";

export function AdminOverviewPage() {
  const [health, setHealth] = useState<{ status: string; rule_version: number } | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [productTotal, setProductTotal] = useState(0);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [orderTotal, setOrderTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [healthRes, productsRes, promosRes, ordersRes] = await Promise.all([
        adminApi.getHealth(),
        adminApi.listProducts({ page: 1, page_size: 100, include_inactive: true }),
        adminApi.listPromotions(),
        adminApi.listOrders({ page: 1, page_size: 100 }),
      ]);
      setHealth(healthRes);
      setProducts(productsRes.items);
      setProductTotal(productsRes.total);
      setPromotions(promosRes);
      setOrders(ordersRes.items);
      setOrderTotal(ordersRes.total);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load admin overview.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const metrics = useMemo(() => {
    const nonCancelled = orders.filter((o) => o.status !== "cancelled");
    const netRevenueMinor = nonCancelled.reduce(
      (sum, o) => sum + (o.final_total_minor - o.refunded_total_minor),
      0,
    );
    const totalSavingsMinor = nonCancelled.reduce((sum, o) => sum + o.total_discount_minor, 0);
    const lowStockCount = products.filter((p) => p.active && p.stock_quantity <= 5).length;
    const activePromosCount = promotions.filter((p) => p.active).length;
    return {
      netRevenueMinor,
      totalSavingsMinor,
      lowStockCount,
      activePromosCount,
    };
  }, [orders, products, promotions]);

  const statusChartData = useMemo(() => {
    const counts: Record<string, number> = {};
    orders.forEach((order) => {
      counts[order.status] = (counts[order.status] ?? 0) + 1;
    });
    return Object.entries(counts).map(([status, count]) => ({
      status: status.replace(/_/g, " "),
      count,
    }));
  }, [orders]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-slate-200" />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-2xl bg-slate-200" />
      </div>
    );
  }

  if (error) {
    return <ErrorState title="Could not load overview" message={error} onRetry={loadOverview} />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Admin Overview</h1>
          <p className="mt-1 text-sm text-slate-600">
            Live metrics aggregated from catalog, promotions, and order records.
          </p>
        </div>
        {health && (
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-emerald-700">
            <Activity className="h-3.5 w-3.5" />
            API {health.status.toUpperCase()} • Published Rule v{health.rule_version}
          </div>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Net Order Revenue</span>
            <IndianRupee className="h-4 w-4 text-brand-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-navy-900">
            {formatInr(metrics.netRevenueMinor)}
          </div>
          <div className="mt-1 text-xs text-emerald-700">
            {formatInr(metrics.totalSavingsMinor)} promo savings granted
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Total Orders</span>
            <Receipt className="h-4 w-4 text-brand-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-navy-900">{orderTotal}</div>
          <Link
            to="/admin/orders"
            className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline"
          >
            Manage orders <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Catalog Products</span>
            <Package className="h-4 w-4 text-brand-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-navy-900">{productTotal}</div>
          <div className="mt-1 text-xs text-amber-700">
            {metrics.lowStockCount} low-stock active SKU(s)
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Draft Promotions</span>
            <Tag className="h-4 w-4 text-brand-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-navy-900">{promotions.length}</div>
          <div className="mt-1 text-xs text-slate-600">
            {metrics.activePromosCount} active • Snapshot v{health?.rule_version ?? 0}
          </div>
        </div>
      </div>

      {/* Charts + Recent Orders */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-navy-900">Orders by Status</h2>
            <Link to="/admin/analytics" className="text-xs font-semibold text-brand-600 hover:underline">
              Full analytics →
            </Link>
          </div>
          {statusChartData.length === 0 ? (
            <p className="py-16 text-center text-sm text-slate-500">
              No orders recorded yet.
            </p>
          ) : (
            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={statusChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="status" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#2563EB" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-navy-900">Recent Orders</h2>
            <Link to="/admin/orders" className="text-xs font-semibold text-brand-600 hover:underline">
              View all →
            </Link>
          </div>
          {orders.length === 0 ? (
            <p className="py-16 text-center text-sm text-slate-500">No orders placed yet.</p>
          ) : (
            <div className="mt-4 divide-y divide-slate-100">
              {orders.slice(0, 6).map((order) => (
                <div key={order.id} className="flex items-center justify-between py-3 text-sm">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-navy-900">
                        {order.order_number}
                      </span>
                      <OrderStatusBadge status={order.status} />
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {new Date(order.created_at).toLocaleString("en-IN")}
                    </div>
                  </div>
                  <div className="text-right font-semibold text-navy-900">
                    {formatInr(order.final_total_minor)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
