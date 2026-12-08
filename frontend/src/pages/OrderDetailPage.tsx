import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  CheckCircle2,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { ApiError } from "@/api/client";
import { ordersApi } from "@/api/orders";
import { OrderStatusBadge } from "@/components/OrderStatusBadge";
import { PromotionBreakdown } from "@/components/PromotionBreakdown";
import { ErrorState } from "@/components/StateFeedback";
import type { Order } from "@/types/api";
import { formatInr } from "@/utils/currency";

const CANCELLABLE_STATUSES = new Set(["confirmed", "processing"]);
const RETURNABLE_STATUSES = new Set(["confirmed", "processing", "delivered", "partially_returned"]);

export function OrderDetailPage() {
  const { orderRef = "" } = useParams<{ orderRef: string }>();

  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const [returnQuantities, setReturnQuantities] = useState<Record<number, number>>({});
  const [returnReason, setReturnReason] = useState("");
  const [submittingReturn, setSubmittingReturn] = useState(false);

  const [replayStatus, setReplayStatus] = useState<string | null>(null);
  const [replaying, setReplaying] = useState(false);

  const loadOrder = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await ordersApi.getOrder(orderRef);
      setOrder(data);
      const initialQtys: Record<number, number> = {};
      data.items.forEach((item) => {
        initialQtys[item.line_number] = 0;
      });
      setReturnQuantities(initialQtys);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load order.");
    } finally {
      setLoading(false);
    }
  }, [orderRef]);

  useEffect(() => {
    void loadOrder();
  }, [loadOrder]);

  const handleCancelOrder = async () => {
    if (!order) return;
    setActionError(null);
    setActionSuccess(null);
    setCancelling(true);
    try {
      const updated = await ordersApi.cancelOrder(order.id);
      setOrder(updated);
      setActionSuccess("Order cancelled successfully. Stock and any 30-day claims were restored.");
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Failed to cancel order.");
    } finally {
      setCancelling(false);
    }
  };

  const handleVerifyReplay = async () => {
    if (!order) return;
    setReplaying(true);
    setReplayStatus(null);
    try {
      const replay = await ordersApi.replayQuote(order.quote_id);
      setReplayStatus(
        `Verified against Rule v${replay.rule_version}: ${formatInr(replay.final_total)} exact match.`,
      );
    } catch (err) {
      setReplayStatus(err instanceof ApiError ? `Replay error: ${err.message}` : "Replay failed.");
    } finally {
      setReplaying(false);
    }
  };

  const handleReturnSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!order) return;
    setActionError(null);
    setActionSuccess(null);

    const items = Object.entries(returnQuantities)
      .filter(([, qty]) => qty > 0)
      .map(([lineNo, qty]) => ({ line_number: Number(lineNo), quantity: qty }));

    if (items.length === 0) {
      setActionError("Select at least one unit to return.");
      return;
    }

    setSubmittingReturn(true);
    try {
      const ret = await ordersApi.createReturn(order.id, {
        reason: returnReason.trim(),
        items,
      });
      setReturnReason("");
      await loadOrder();
      setActionSuccess(
        `Return ${ret.id.slice(0, 12)} processed — Refund calculated by P3 quote: ${formatInr(ret.refund_minor)}.`,
      );
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Failed to process return.");
    } finally {
      setSubmittingReturn(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10">
        <div className="h-72 animate-pulse rounded-2xl bg-slate-200" />
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <ErrorState title="Could not load order" message={error || "Order not found."} onRetry={loadOrder} />
      </div>
    );
  }

  const canCancel = CANCELLABLE_STATUSES.has(order.status);
  const hasReturnableItems =
    RETURNABLE_STATUSES.has(order.status) &&
    order.items.some((item) => item.quantity - item.returned_quantity > 0);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <Link
            to="/orders"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Orders
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="font-mono text-2xl font-bold text-navy-900">{order.order_number}</h1>
            <OrderStatusBadge status={order.status} />
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Placed {new Date(order.created_at).toLocaleString("en-IN")} • Quote{" "}
            <span className="font-mono">{order.quote_id}</span> • Rule v{order.rule_version}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={replaying}
            onClick={handleVerifyReplay}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-navy-900 transition hover:border-brand-500 hover:text-brand-600"
          >
            <ShieldCheck className="h-4 w-4 text-brand-600" />
            {replaying ? "Verifying..." : "Verify Quote Replay"}
          </button>

          {canCancel && (
            <button
              type="button"
              disabled={cancelling}
              onClick={handleCancelOrder}
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-100 disabled:opacity-50"
            >
              <Ban className="h-4 w-4" />
              {cancelling ? "Cancelling..." : "Cancel Order"}
            </button>
          )}
        </div>
      </div>

      {replayStatus && (
        <div className="flex items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 p-3.5 text-xs font-semibold text-navy-900">
          <ShieldCheck className="h-4 w-4 text-brand-600" />
          <span>{replayStatus}</span>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {actionSuccess && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{actionSuccess}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          {/* Items Table */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="text-sm font-bold text-navy-900">Line Items &amp; Quote Allocations</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Item</th>
                    <th className="px-4 py-3 text-right">Qty</th>
                    <th className="px-4 py-3 text-right">Returned</th>
                    <th className="px-4 py-3 text-right">Original</th>
                    <th className="px-4 py-3 text-right">Discount</th>
                    <th className="px-5 py-3 text-right">Final</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {order.items.map((item) => (
                    <tr key={item.id}>
                      <td className="px-5 py-3.5">
                        <div className="font-semibold text-navy-900">{item.product_name}</div>
                        <div className="font-mono text-xs text-slate-500">
                          Line #{item.line_number} • {item.sku}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right">{item.quantity}</td>
                      <td className="px-4 py-3.5 text-right text-slate-500">
                        {item.returned_quantity}
                      </td>
                      <td className="px-4 py-3.5 text-right">{formatInr(item.original_minor)}</td>
                      <td className="px-4 py-3.5 text-right text-emerald-700">
                        {item.discount_minor > 0 ? `−${formatInr(item.discount_minor)}` : "—"}
                      </td>
                      <td className="px-5 py-3.5 text-right font-semibold text-navy-900">
                        {formatInr(item.final_minor)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Partial Return Interface */}
          {hasReturnableItems && (
            <form
              onSubmit={handleReturnSubmit}
              className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-center gap-2">
                <RotateCcw className="h-4 w-4 text-brand-600" />
                <h2 className="text-sm font-bold text-navy-900">Request Partial Return</h2>
              </div>
              <p className="text-xs text-slate-600">
                Refunds are computed on the backend from the original quote&apos;s unit-level
                allocations (preserving BOGO and order-threshold splits).
              </p>

              <div className="space-y-2.5">
                {order.items.map((item) => {
                  const returnable = item.quantity - item.returned_quantity;
                  if (returnable <= 0) return null;
                  return (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-navy-900">{item.product_name}</span>{" "}
                        <span className="text-slate-500">({returnable} returnable)</span>
                      </div>
                      <label className="flex items-center gap-2">
                        <span className="text-slate-600">Return qty:</span>
                        <input
                          type="number"
                          min={0}
                          max={returnable}
                          value={returnQuantities[item.line_number] ?? 0}
                          onChange={(e) =>
                            setReturnQuantities((prev) => ({
                              ...prev,
                              [item.line_number]: Math.max(
                                0,
                                Math.min(returnable, Number(e.target.value) || 0),
                              ),
                            }))
                          }
                          aria-label={`Return quantity for ${item.product_name}`}
                          className="w-20 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-center font-semibold text-navy-900"
                        />
                      </label>
                    </div>
                  );
                })}
              </div>

              <div>
                <label htmlFor="return-reason" className="block text-xs font-semibold text-slate-700">
                  Return Reason
                </label>
                <input
                  id="return-reason"
                  type="text"
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  placeholder="e.g., Size mismatch or damaged item"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-brand-600"
                />
              </div>

              <button
                type="submit"
                disabled={submittingReturn}
                className="rounded-xl bg-navy-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-navy-800 disabled:opacity-50"
              >
                {submittingReturn ? "Submitting Return..." : "Submit Return Request"}
              </button>
            </form>
          )}

          {/* Return History */}
          {order.returns.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-sm font-bold text-navy-900">Return History</h2>
              <div className="mt-3 space-y-3">
                {order.returns.map((ret) => (
                  <div
                    key={ret.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-navy-900">{ret.id}</span>
                      <span className="font-bold text-orange-700">
                        Refund: {formatInr(ret.refund_minor)}
                      </span>
                    </div>
                    {ret.reason && <p className="mt-1 text-slate-600">Reason: {ret.reason}</p>}
                    <div className="mt-1.5 text-slate-500">
                      {ret.items.map((ri) => `${ri.sku} × ${ri.quantity} (${formatInr(ri.refund_minor)})`).join(", ")}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Summary Sidebar */}
        <aside className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-bold text-navy-900">Financial Summary</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between text-slate-600">
                <dt>Original Total</dt>
                <dd>{formatInr(order.original_total_minor)}</dd>
              </div>
              <div className="flex justify-between text-emerald-700">
                <dt>Promotion Savings</dt>
                <dd>−{formatInr(order.total_discount_minor)}</dd>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 font-bold text-navy-900">
                <dt>Net Charged</dt>
                <dd>{formatInr(order.final_total_minor)}</dd>
              </div>
              {order.refunded_total_minor > 0 && (
                <div className="flex justify-between text-orange-700">
                  <dt>Total Refunded</dt>
                  <dd>{formatInr(order.refunded_total_minor)}</dd>
                </div>
              )}
            </dl>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm text-sm">
            <h2 className="text-sm font-bold text-navy-900">Shipping Address</h2>
            <div className="mt-2 space-y-0.5 text-xs text-slate-600">
              <div className="font-semibold text-navy-900">{order.shipping_address.full_name}</div>
              <div>{order.shipping_address.line1}</div>
              {order.shipping_address.line2 && <div>{order.shipping_address.line2}</div>}
              <div>
                {order.shipping_address.city}, {order.shipping_address.state}{" "}
                {order.shipping_address.postal_code}
              </div>
              <div>{order.shipping_address.phone}</div>
            </div>
            {order.notes && (
              <p className="mt-3 border-t border-slate-100 pt-2 text-xs text-slate-500">
                Note: {order.notes}
              </p>
            )}
          </div>

          <PromotionBreakdown
            applied={order.applied_promotions}
            rejected={order.rejected_promotions}
            ruleVersion={order.rule_version}
          />
        </aside>
      </div>
    </div>
  );
}
