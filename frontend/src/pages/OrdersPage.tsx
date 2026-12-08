import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronLeft, ChevronRight, Receipt } from "lucide-react";
import { ApiError } from "@/api/client";
import { ordersApi } from "@/api/orders";
import { OrderStatusBadge } from "@/components/OrderStatusBadge";
import { EmptyState, ErrorState } from "@/components/StateFeedback";
import type { OrderListResponse } from "@/types/api";
import { formatInr } from "@/utils/currency";

const STATUS_OPTIONS = [
  { value: "", label: "All statuses" },
  { value: "confirmed", label: "Confirmed" },
  { value: "processing", label: "Processing" },
  { value: "shipped", label: "Shipped" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancelled" },
  { value: "partially_returned", label: "Partially Returned" },
  { value: "returned", label: "Returned" },
];

export function OrdersPage() {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("");
  const [data, setData] = useState<OrderListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await ordersApi.listOrders({
        page,
        page_size: 10,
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

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-navy-900">
            <Receipt className="h-6 w-6 text-brand-600" />
            Order History
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Track orders, inspect pinned P3 promotion breakdowns, cancel, or request partial returns.
          </p>
        </div>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          aria-label="Filter orders by status"
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-700 outline-none focus:border-brand-600"
        >
          {STATUS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="space-y-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-slate-200" />
          ))}
        </div>
      ) : error ? (
        <ErrorState title="Unable to load orders" message={error} onRetry={loadOrders} />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          title="No orders found"
          description={
            statusFilter
              ? "No orders match the selected status filter."
              : "You haven't placed any orders yet. Explore the catalog to get started."
          }
          actionLabel={statusFilter ? "Show all orders" : "Browse Catalog"}
          onAction={() => {
            if (statusFilter) {
              setStatusFilter("");
              setPage(1);
            } else {
              navigate("/products");
            }
          }}
        />
      ) : (
        <>
          <div className="space-y-4">
            {data.items.map((order) => (
              <Link
                key={order.id}
                to={`/orders/${encodeURIComponent(order.id)}`}
                className="block rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-brand-500/50 hover:shadow-md"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-sm font-bold text-navy-900">
                        {order.order_number}
                      </span>
                      <OrderStatusBadge status={order.status} />
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      Placed {new Date(order.created_at).toLocaleString("en-IN")} •{" "}
                      {order.items.reduce((sum, item) => sum + item.quantity, 0)} items • Quote{" "}
                      <span className="font-mono">{order.quote_id.slice(0, 12)}</span>
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-lg font-bold text-navy-900">
                      {formatInr(order.final_total_minor)}
                    </div>
                    {order.total_discount_minor > 0 && (
                      <div className="text-xs font-medium text-emerald-700">
                        Saved {formatInr(order.total_discount_minor)}
                      </div>
                    )}
                    {order.refunded_total_minor > 0 && (
                      <div className="text-xs font-medium text-orange-700">
                        Refunded {formatInr(order.refunded_total_minor)}
                      </div>
                    )}
                  </div>
                </div>
              </Link>
            ))}
          </div>

          {data.total_pages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-4">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-45"
              >
                <ChevronLeft className="h-4 w-4" />
                Prev
              </button>
              <span className="text-xs text-slate-600">
                Page {data.page} of {data.total_pages}
              </span>
              <button
                type="button"
                disabled={page >= data.total_pages}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-45"
              >
                Next
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
