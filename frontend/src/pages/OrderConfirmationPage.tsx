import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { ArrowRight, CheckCircle2, FileText, MapPin, ShieldCheck } from "lucide-react";
import { ApiError } from "@/api/client";
import { ordersApi } from "@/api/orders";
import { OrderStatusBadge } from "@/components/OrderStatusBadge";
import { PromotionBreakdown } from "@/components/PromotionBreakdown";
import { ErrorState } from "@/components/StateFeedback";
import type { Order } from "@/types/api";
import { formatInr } from "@/utils/currency";

interface ConfirmationLocationState {
  order?: Order;
}

export function OrderConfirmationPage() {
  const { orderRef = "" } = useParams<{ orderRef: string }>();
  const location = useLocation();
  const initialOrder = (location.state as ConfirmationLocationState | null)?.order ?? null;

  const [order, setOrder] = useState<Order | null>(initialOrder);
  const [loading, setLoading] = useState(!initialOrder);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialOrder && (initialOrder.id === orderRef || initialOrder.order_number === orderRef)) {
      return;
    }
    setLoading(true);
    setError(null);
    void ordersApi
      .getOrder(orderRef)
      .then(setOrder)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load order."))
      .finally(() => setLoading(false));
  }, [orderRef, initialOrder]);

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <div className="h-64 animate-pulse rounded-2xl bg-slate-200" />
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <ErrorState title="Order not found" message={error || "Unable to load order confirmation."} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6">
      <div className="rounded-3xl border border-emerald-200 bg-white p-8 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <div>
              <span className="text-xs font-bold uppercase tracking-wide text-emerald-700">
                Order Confirmed
              </span>
              <h1 className="mt-1 text-2xl font-bold text-navy-900">
                Thank you! Order {order.order_number}
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Your order has been recorded with pinned P3 Quote{" "}
                <span className="font-mono font-semibold text-navy-900">{order.quote_id}</span>{" "}
                (Rule v{order.rule_version}).
              </p>
            </div>
          </div>
          <OrderStatusBadge status={order.status} />
        </div>

        <div className="mt-6 grid gap-4 rounded-2xl bg-slate-50 p-4 text-sm sm:grid-cols-3">
          <div>
            <div className="text-xs text-slate-500">Original Total</div>
            <div className="mt-0.5 font-semibold text-navy-900">
              {formatInr(order.original_total_minor)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Promotion Savings</div>
            <div className="mt-0.5 font-semibold text-emerald-700">
              −{formatInr(order.total_discount_minor)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Final Payable</div>
            <div className="mt-0.5 text-lg font-bold text-navy-900">
              {formatInr(order.final_total_minor)}
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            to={`/orders/${encodeURIComponent(order.id)}`}
            className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700"
          >
            <FileText className="h-4 w-4" />
            View Order Details
          </Link>
          <Link
            to="/orders"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-navy-900 transition hover:bg-slate-50"
          >
            Order History
          </Link>
          <Link
            to="/products"
            className="inline-flex items-center gap-1.5 px-3 py-2.5 text-sm font-semibold text-brand-600 hover:underline"
          >
            Continue Shopping
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="flex items-center gap-2 text-sm font-bold text-navy-900">
            <MapPin className="h-4 w-4 text-brand-600" />
            Shipping Address
          </h2>
          <div className="mt-3 space-y-1 text-sm text-slate-600">
            <div className="font-semibold text-navy-900">{order.shipping_address.full_name}</div>
            <div>{order.shipping_address.line1}</div>
            {order.shipping_address.line2 && <div>{order.shipping_address.line2}</div>}
            <div>
              {order.shipping_address.city}, {order.shipping_address.state}{" "}
              {order.shipping_address.postal_code}
            </div>
            <div>Phone: {order.shipping_address.phone}</div>
          </div>
          <div className="mt-4 flex items-center gap-1.5 text-xs text-slate-500">
            <ShieldCheck className="h-4 w-4 text-brand-600" />
            Deterministic quote preserved for partial return accuracy.
          </div>
        </div>

        <PromotionBreakdown
          applied={order.applied_promotions}
          rejected={order.rejected_promotions}
          ruleVersion={order.rule_version}
        />
      </div>
    </div>
  );
}
