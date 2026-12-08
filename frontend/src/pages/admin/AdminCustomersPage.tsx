import { useCallback, useEffect, useMemo, useState } from "react";
import { Info, Users } from "lucide-react";
import { adminApi } from "@/api/admin";
import { ApiError } from "@/api/client";
import { EmptyState, ErrorState } from "@/components/StateFeedback";
import type { Order } from "@/types/api";
import { formatInr } from "@/utils/currency";

interface CustomerSummary {
  userId: string;
  recipientName: string;
  orderCount: number;
  netSpentMinor: number;
  totalSavingsMinor: number;
  lastOrderAt: string;
}

export function AdminCustomersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [totalOrders, setTotalOrders] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadCustomersFromOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.listOrders({ page: 1, page_size: 100 });
      setOrders(res.items);
      setTotalOrders(res.total);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load customer order activity.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCustomersFromOrders();
  }, [loadCustomersFromOrders]);

  const customers = useMemo<CustomerSummary[]>(() => {
    const map = new Map<string, CustomerSummary>();
    orders.forEach((order) => {
      const existing = map.get(order.user_id);
      const net =
        order.status === "cancelled" ? 0 : order.final_total_minor - order.refunded_total_minor;
      const savings = order.status === "cancelled" ? 0 : order.total_discount_minor;

      if (!existing) {
        map.set(order.user_id, {
          userId: order.user_id,
          recipientName: order.shipping_address.full_name || "Customer",
          orderCount: 1,
          netSpentMinor: net,
          totalSavingsMinor: savings,
          lastOrderAt: order.created_at,
        });
      } else {
        existing.orderCount += 1;
        existing.netSpentMinor += net;
        existing.totalSavingsMinor += savings;
        if (order.created_at > existing.lastOrderAt) {
          existing.lastOrderAt = order.created_at;
        }
      }
    });
    return Array.from(map.values()).sort((a, b) => b.netSpentMinor - a.netSpentMinor);
  }, [orders]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-navy-900">
          <Users className="h-6 w-6 text-brand-600" />
          Customer Activity
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Ordering customers aggregated from live order records.
        </p>
      </div>

      <div className="flex items-start gap-2.5 rounded-2xl border border-brand-200 bg-brand-50/70 p-4 text-xs text-navy-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
        <div>
          Showing customers with recorded orders from <span className="font-mono">/api/admin/orders</span>
          {totalOrders > 100 ? ` (latest 100 of ${totalOrders} orders)` : ""}. A dedicated{" "}
          <span className="font-mono">GET /api/admin/customers</span> endpoint is not yet present on
          the backend to list registered accounts without orders.
        </div>
      </div>

      {loading ? (
        <div className="h-56 animate-pulse rounded-2xl bg-slate-200" />
      ) : error ? (
        <ErrorState title="Could not load customers" message={error} onRetry={loadCustomersFromOrders} />
      ) : customers.length === 0 ? (
        <EmptyState
          title="No customer orders recorded yet"
          description="Customers will appear here once orders are placed through checkout."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3.5">Customer</th>
                <th className="px-4 py-3.5 text-right">Orders</th>
                <th className="px-4 py-3.5 text-right">Net Spent</th>
                <th className="px-4 py-3.5 text-right">Promo Savings</th>
                <th className="px-5 py-3.5 text-right">Last Order</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {customers.map((c) => (
                <tr key={c.userId} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3.5">
                    <div className="font-semibold text-navy-900">{c.recipientName}</div>
                    <div className="font-mono text-xs text-slate-500">{c.userId}</div>
                  </td>
                  <td className="px-4 py-3.5 text-right font-semibold">{c.orderCount}</td>
                  <td className="px-4 py-3.5 text-right font-semibold text-navy-900">
                    {formatInr(c.netSpentMinor)}
                  </td>
                  <td className="px-4 py-3.5 text-right text-emerald-700">
                    {formatInr(c.totalSavingsMinor)}
                  </td>
                  <td className="px-5 py-3.5 text-right text-xs text-slate-600">
                    {new Date(c.lastOrderAt).toLocaleDateString("en-IN")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
