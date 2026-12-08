import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AlertCircle, CheckCircle2, Lock, RefreshCw, ShieldCheck } from "lucide-react";
import { ApiError } from "@/api/client";
import { ordersApi } from "@/api/orders";
import { PromotionBreakdown } from "@/components/PromotionBreakdown";
import { EmptyState } from "@/components/StateFeedback";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { formatInr } from "@/utils/currency";

interface CheckoutLocationState {
  quoteId?: string | null;
}

export function CheckoutPage() {
  const { user, refreshUser } = useAuth();
  const { cart, loading, refreshCart, createCartQuote, clearLocalCart } = useCart();
  const navigate = useNavigate();
  const location = useLocation();
  const locState = location.state as CheckoutLocationState | null;

  const [quoteId, setQuoteId] = useState<string | null>(locState?.quoteId ?? null);
  const [fullName, setFullName] = useState(user?.full_name || "");
  const [phone, setPhone] = useState("");
  const [line1, setLine1] = useState("");
  const [line2, setLine2] = useState("");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [staleQuote, setStaleQuote] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user?.full_name && !fullName) {
      setFullName(user.full_name);
    }
  }, [user, fullName]);

  useEffect(() => {
    if (!cart) {
      void refreshCart();
    } else if (cart.quote_id && !quoteId) {
      setQuoteId(cart.quote_id);
    }
  }, [cart, quoteId, refreshCart]);

  const handleRefreshQuote = async () => {
    setError(null);
    setStaleQuote(false);
    try {
      const updated = await createCartQuote();
      setQuoteId(updated.quote_id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to refresh quote.");
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setStaleQuote(false);

    if (!fullName.trim() || !phone.trim() || !line1.trim() || !city.trim() || !stateName.trim() || !postalCode.trim()) {
      setError("Please fill in all required shipping address fields.");
      return;
    }

    setSubmitting(true);
    try {
      const order = await ordersApi.checkout({
        quote_id: quoteId,
        shipping_address: {
          full_name: fullName.trim(),
          phone: phone.trim(),
          line1: line1.trim(),
          line2: line2.trim(),
          city: city.trim(),
          state: stateName.trim(),
          postal_code: postalCode.trim(),
          country: "IN",
        },
        notes: notes.trim(),
      });
      clearLocalCart();
      await refreshUser();
      navigate(`/orders/${encodeURIComponent(order.id)}/confirmation`, {
        replace: true,
        state: { order },
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.status === 409 && err.message.toLowerCase().includes("quote")) {
          setStaleQuote(true);
        }
      } else {
        setError("Checkout failed. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && !cart) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12">
        <div className="h-72 animate-pulse rounded-2xl bg-slate-200" />
      </div>
    );
  }

  if (!cart || cart.items.length === 0) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <EmptyState
          title="No items ready for checkout"
          description="Your shopping cart is currently empty. Add products before checking out."
          actionLabel="Browse Catalog"
          onAction={() => navigate("/products")}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="border-b border-slate-200 pb-5">
        <Link to="/cart" className="text-xs font-semibold text-brand-600 hover:underline">
          ← Back to Cart
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-navy-900">Checkout</h1>
        <p className="mt-1 text-sm text-slate-600">
          Confirm delivery details and place your order with pinned P3 pricing.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error}
          </span>
          {staleQuote && (
            <button
              type="button"
              onClick={handleRefreshQuote}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 shadow-sm ring-1 ring-red-200 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh Quote
            </button>
          )}
        </div>
      )}

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_400px]">
        {/* Shipping & Customer Form */}
        <form onSubmit={handleSubmit} className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm" noValidate>
          <div>
            <h2 className="text-base font-bold text-navy-900">Customer &amp; Shipping Details</h2>
            <p className="mt-1 text-xs text-slate-500">
              Account: <span className="font-medium text-slate-700">{user?.email}</span>
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="ship-name" className="block text-xs font-semibold text-slate-700">
                Recipient Full Name *
              </label>
              <input
                id="ship-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-brand-600"
                required
              />
            </div>
            <div>
              <label htmlFor="ship-phone" className="block text-xs font-semibold text-slate-700">
                Phone Number *
              </label>
              <input
                id="ship-phone"
                type="tel"
                placeholder="+91 98765 43210"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-brand-600"
                required
              />
            </div>
          </div>

          <div>
            <label htmlFor="ship-line1" className="block text-xs font-semibold text-slate-700">
              Address Line 1 *
            </label>
            <input
              id="ship-line1"
              type="text"
              placeholder="House / Flat, Street"
              value={line1}
              onChange={(e) => setLine1(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-brand-600"
              required
            />
          </div>

          <div>
            <label htmlFor="ship-line2" className="block text-xs font-semibold text-slate-700">
              Address Line 2 (Optional)
            </label>
            <input
              id="ship-line2"
              type="text"
              placeholder="Landmark, Apartment"
              value={line2}
              onChange={(e) => setLine2(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-brand-600"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="ship-city" className="block text-xs font-semibold text-slate-700">
                City *
              </label>
              <input
                id="ship-city"
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-brand-600"
                required
              />
            </div>
            <div>
              <label htmlFor="ship-state" className="block text-xs font-semibold text-slate-700">
                State *
              </label>
              <input
                id="ship-state"
                type="text"
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-brand-600"
                required
              />
            </div>
            <div>
              <label htmlFor="ship-postal" className="block text-xs font-semibold text-slate-700">
                PIN Code *
              </label>
              <input
                id="ship-postal"
                type="text"
                value={postalCode}
                onChange={(e) => setPostalCode(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-brand-600"
                required
              />
            </div>
          </div>

          <div>
            <label htmlFor="ship-notes" className="block text-xs font-semibold text-slate-700">
              Delivery Instructions (Optional)
            </label>
            <textarea
              id="ship-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Any delivery notes..."
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-brand-600"
            />
          </div>

          <div className="rounded-xl border border-brand-100 bg-brand-50/70 p-4 text-xs text-navy-900">
            <div className="flex items-center gap-2 font-semibold">
              <ShieldCheck className="h-4 w-4 text-brand-600" />
              Direct Order Confirmation (No External Payment Gateway)
            </div>
            <p className="mt-1 text-slate-600">
              Orders are confirmed directly against validated stock, pinned P3 quotes, and 30-day
              promotion claims.
            </p>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700 disabled:opacity-60"
          >
            <Lock className="h-4 w-4" />
            {submitting ? "Placing Order..." : `Place Order (${formatInr(cart.final_total_minor)})`}
          </button>
        </form>

        {/* Order Summary Sidebar */}
        <aside className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-navy-900">Order Summary</h2>
              {quoteId && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3 w-3" />
                  {quoteId.slice(0, 12)}
                </span>
              )}
            </div>

            <ul className="mt-4 divide-y divide-slate-100">
              {cart.items.map((item) => (
                <li key={item.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <div className="font-semibold text-navy-900">
                      {item.name} × {item.quantity}
                    </div>
                    <div className="text-slate-500">{item.sku}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-semibold text-navy-900">{formatInr(item.final_minor)}</div>
                    {item.discount_minor > 0 && (
                      <div className="text-[11px] text-emerald-700">
                        −{formatInr(item.discount_minor)}
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>

            <dl className="mt-4 space-y-2 border-t border-slate-200 pt-4 text-sm">
              <div className="flex justify-between text-slate-600">
                <dt>Original Total</dt>
                <dd>{formatInr(cart.original_total_minor)}</dd>
              </div>
              <div className="flex justify-between text-emerald-700">
                <dt>Promotional Discount</dt>
                <dd>−{formatInr(cart.total_discount_minor)}</dd>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-navy-900">
                <dt>Total Payable</dt>
                <dd>{formatInr(cart.final_total_minor)}</dd>
              </div>
            </dl>
          </div>

          <PromotionBreakdown
            applied={cart.applied}
            rejected={cart.rejected}
            ruleVersion={cart.rule_version}
          />
        </aside>
      </div>
    </div>
  );
}
