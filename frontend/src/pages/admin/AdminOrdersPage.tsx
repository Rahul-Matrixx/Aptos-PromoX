import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  X,
} from "lucide-react";
import { adminApi } from "@/api/admin";
import { ApiError } from "@/api/client";
import { OrderStatusBadge } from "@/components/OrderStatusBadge";
import { PromotionBreakdown } from "@/components/PromotionBreakdown";
import { EmptyState, ErrorState } from "@/components/StateFeedback";
import type { Order, OrderListResponse } from "@/types/api";
import { formatInr } from "@/utils/currency";

type EditableStatus = "confirmed" | "processing" | "shipped" | "delivered" | "cancelled";

const STATUS_TRANSITIONS: EditableStatus[] = [
  "confirmed",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
];

const ALLOWED_STATUS_OPTIONS: Record<string, Set<EditableStatus>> = {
  confirmed: new Set(["confirmed", "processing", "shipped", "delivered", "cancelled"]),
  processing: new Set(["processing", "shipped", "delivered", "cancelled"]),
  shipped: new Set(["shipped", "delivered"]),
  delivered: new Set(["delivered"]),
};

export function AdminOrdersPage() {
  const [data, setData] = useState<OrderListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("");
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.listOrders({
        page,
        page_size: 12,
        status: statusFilter || undefined,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load orders.");
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const handleStatusChange = async (order: Order, nextStatus: EditableStatus) => {
    setFeedback(null);
    setUpdatingId(order.id);
    try {
      const updated = await adminApi.updateOrderStatus(order.id, nextStatus);
      setFeedback({
        type: "success",
        text: `Updated ${order.order_number} status to ${updated.status}.`,
      });
      if (selectedOrder?.id === order.id) {
        setSelectedOrder(updated);
      }
      await loadOrders();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof ApiError ? err.message : "Failed to update order status.",
      });
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Order Management</h1>
          <p className="mt-1 text-sm text-slate-600">
            Inspect pinned quotes, fulfillment status, and customer returns.
          </p>
        </div>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          aria-label="Filter admin orders by status"
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-700"
        >
          <option value="">All Statuses</option>
          <option value="confirmed">Confirmed</option>
          <option value="processing">Processing</option>
          <option value="shipped">Shipped</option>
          <option value="delivered">Delivered</option>
          <option value="cancelled">Cancelled</option>
          <option value="partially_returned">Partially Returned</option>
          <option value="returned">Returned</option>
        </select>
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
        <ErrorState title="Could not load orders" message={error} onRetry={loadOrders} />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          title="No orders found"
          description="Orders placed by customers will appear here."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Order</th>
                  <th className="px-4 py-3.5">Customer</th>
                  <th className="px-4 py-3.5 text-right">Final Total</th>
                  <th className="px-4 py-3.5 text-right">Savings</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5">Update Status</th>
                  <th className="px-5 py-3.5 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((order) => {
                  const lockedStatus =
                    order.status === "cancelled" ||
                    order.status === "returned" ||
                    order.status === "partially_returned";
                  return (
                    <tr key={order.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <div className="font-mono font-semibold text-navy-900">
                          {order.order_number}
                        </div>
                        <div className="text-xs text-slate-500">
                          {new Date(order.created_at).toLocaleDateString("en-IN")} • v
                          {order.rule_version}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="text-sm font-medium text-navy-900">
                          {order.shipping_address.full_name}
                        </div>
                        <div className="font-mono text-xs text-slate-500">
                          {order.user_id.slice(0, 12)}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-semibold text-navy-900">
                        {formatInr(order.final_total_minor)}
                      </td>
                      <td className="px-4 py-3.5 text-right text-emerald-700">
                        {order.total_discount_minor > 0
                          ? `−${formatInr(order.total_discount_minor)}`
                          : "—"}
                      </td>
                      <td className="px-4 py-3.5">
                        <OrderStatusBadge status={order.status} />
                      </td>
                      <td className="px-4 py-3.5">
                        <select
                          aria-label={`Status for ${order.order_number}`}
                          disabled={lockedStatus || updatingId === order.id}
                          value={
                            STATUS_TRANSITIONS.includes(order.status as EditableStatus)
                              ? order.status
                              : "confirmed"
                          }
                          onChange={(e) =>
                            void handleStatusChange(order, e.target.value as EditableStatus)
                          }
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 disabled:bg-slate-100 disabled:opacity-60"
                        >
                          {STATUS_TRANSITIONS.map((st) => {
                            const allowed = ALLOWED_STATUS_OPTIONS[order.status]?.has(st) ?? false;
                            return (
                              <option key={st} value={st} disabled={!allowed}>
                                {st}
                              </option>
                            );
                          })}
                        </select>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedOrder(order)}
                          aria-label={`View ${order.order_number}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-navy-900 hover:bg-slate-100"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Details
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {data.total_pages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-600">
              <span>
                Page {data.page} of {data.total_pages} ({data.total} orders)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 disabled:opacity-45"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                <button
                  type="button"
                  disabled={page >= data.total_pages}
                  onClick={() => setPage((p) => p + 1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 disabled:opacity-45"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Order Detail Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-2.5">
                  <h2 className="font-mono text-lg font-bold text-navy-900">
                    {selectedOrder.order_number}
                  </h2>
                  <OrderStatusBadge status={selectedOrder.status} />
                </div>
                <p className="text-xs text-slate-500">
                  Quote {selectedOrder.quote_id} • Rule v{selectedOrder.rule_version}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              {selectedOrder.items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5"
                >
                  <div>
                    <div className="font-semibold text-navy-900">
                      {item.product_name} × {item.quantity}
                    </div>
                    <div className="font-mono text-slate-500">{item.sku}</div>
                  </div>
                  <div className="text-right font-semibold text-navy-900">
                    {formatInr(item.final_minor)}
                    {item.discount_minor > 0 && (
                      <div className="text-[11px] font-normal text-emerald-700">
                        −{formatInr(item.discount_minor)}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <PromotionBreakdown
              applied={selectedOrder.applied_promotions}
              rejected={selectedOrder.rejected_promotions}
              ruleVersion={selectedOrder.rule_version}
            />

            <div className="flex items-center justify-between border-t border-slate-100 pt-4">
              <Link
                to={`/orders/${encodeURIComponent(selectedOrder.id)}`}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 hover:underline"
              >
                Open Full Order &amp; Return View
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-navy-900"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
