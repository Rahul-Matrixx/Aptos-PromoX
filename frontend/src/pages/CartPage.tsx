import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { ApiError } from "@/api/client";
import { ProductImage } from "@/components/ProductImage";
import { PromotionBreakdown } from "@/components/PromotionBreakdown";
import { EmptyState, ErrorState } from "@/components/StateFeedback";
import { useCart } from "@/context/CartContext";
import { formatInr } from "@/utils/currency";

export function CartPage() {
  const { cart, loading, refreshCart, updateCartItem, removeCartItem, clearCart, createCartQuote } =
    useCart();
  const navigate = useNavigate();

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    setLoadError(null);
    void refreshCart().then((res) => {
      if (!res) {
        // Ignore if unauthenticated; ProtectedRoute guards this route.
      }
    });
  }, [refreshCart]);

  const handleQuantityChange = async (sku: string, nextQty: number) => {
    setActionError(null);
    setBusyKey(sku);
    try {
      await updateCartItem(sku, nextQty);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Failed to update quantity.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleRemove = async (sku: string) => {
    setActionError(null);
    setBusyKey(sku);
    try {
      await removeCartItem(sku);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Failed to remove item.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleClear = async () => {
    setActionError(null);
    setBusyKey("CLEAR_ALL");
    try {
      await clearCart();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Failed to clear cart.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleProceedToCheckout = async () => {
    setActionError(null);
    setBusyKey("CHECKOUT");
    try {
      const lockedQuote = await createCartQuote();
      navigate("/checkout", { state: { quoteId: lockedQuote.quote_id } });
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Unable to generate checkout quote.");
    } finally {
      setBusyKey(null);
    }
  };

  if (loading && !cart) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="h-8 w-48 animate-pulse rounded bg-slate-200" />
        <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_380px]">
          <div className="h-64 animate-pulse rounded-2xl bg-slate-200" />
          <div className="h-80 animate-pulse rounded-2xl bg-slate-200" />
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <ErrorState title="Could not load cart" message={loadError} onRetry={() => void refreshCart()} />
      </div>
    );
  }

  if (!cart || cart.items.length === 0) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <EmptyState
          title="Your shopping cart is empty"
          description="Add products from the catalog to see live P3 best-price promotions applied automatically."
          actionLabel="Browse Catalog"
          onAction={() => navigate("/products")}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-navy-900">
            <ShoppingBag className="h-6 w-6 text-brand-600" />
            Shopping Cart
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Live pricing via Aptos P3 Optimizer • Visit #{cart.visit_number} • Rule Snapshot v
            {cart.rule_version}
          </p>
        </div>

        <button
          type="button"
          disabled={busyKey === "CLEAR_ALL"}
          onClick={handleClear}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Clear Cart
        </button>
      </div>

      {actionError && (
        <div
          role="alert"
          className="mt-6 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_400px]">
        {/* Cart Items */}
        <div className="space-y-4">
          {cart.items.map((item) => {
            const isBusy = busyKey === item.sku;
            return (
              <div
                key={item.id}
                className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center gap-4">
                  <Link
                    to={`/products/${encodeURIComponent(item.sku)}`}
                    className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-slate-100"
                  >
                    <ProductImage
                      src={item.image_url}
                      alt={item.name}
                      iconClassName="h-6 w-6"
                    />
                  </Link>
                  <div>
                    <Link
                      to={`/products/${encodeURIComponent(item.sku)}`}
                      className="text-base font-semibold text-navy-900 hover:text-brand-600"
                    >
                      {item.name}
                    </Link>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {item.category_name} • <span className="font-mono">{item.sku}</span>
                    </div>
                    <div className="mt-1.5 text-xs text-slate-600">
                      Unit price: <span className="font-semibold">{formatInr(item.unit_price_minor)}</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 sm:justify-end">
                  <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleQuantityChange(item.sku, item.quantity - 1)}
                      aria-label={`Decrease quantity for ${item.name}`}
                      className="p-2 text-slate-600 hover:text-navy-900 disabled:opacity-40"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="min-w-[2.25rem] text-center text-sm font-semibold text-navy-900">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      disabled={isBusy || item.quantity >= item.stock_quantity}
                      onClick={() => void handleQuantityChange(item.sku, item.quantity + 1)}
                      aria-label={`Increase quantity for ${item.name}`}
                      className="p-2 text-slate-600 hover:text-navy-900 disabled:opacity-40"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="min-w-[110px] text-right">
                    <div className="text-base font-bold text-navy-900">
                      {formatInr(item.final_minor)}
                    </div>
                    {item.discount_minor > 0 && (
                      <div className="text-xs text-emerald-700">
                        <span className="mr-1.5 text-slate-400 line-through">
                          {formatInr(item.original_minor)}
                        </span>
                        −{formatInr(item.discount_minor)}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleRemove(item.sku)}
                    aria-label={`Remove ${item.name}`}
                    className="rounded-lg p-2 text-slate-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Summary & Promotion Breakdown */}
        <aside className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-bold text-navy-900">Order Summary</h2>
            <dl className="mt-4 space-y-2.5 text-sm">
              <div className="flex items-center justify-between text-slate-600">
                <dt>Original Subtotal</dt>
                <dd className="font-medium text-navy-900">
                  {formatInr(cart.original_total_minor)}
                </dd>
              </div>
              <div className="flex items-center justify-between text-emerald-700">
                <dt>Promotion Savings</dt>
                <dd className="font-semibold">−{formatInr(cart.total_discount_minor)}</dd>
              </div>
              <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-base font-bold text-navy-900">
                <dt>Payable Total</dt>
                <dd>{formatInr(cart.final_total_minor)}</dd>
              </div>
            </dl>

            <button
              type="button"
              disabled={busyKey === "CHECKOUT"}
              onClick={handleProceedToCheckout}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700 disabled:opacity-60"
            >
              {busyKey === "CHECKOUT" ? "Locking Quote..." : "Proceed to Checkout"}
              <ArrowRight className="h-4 w-4" />
            </button>
            <p className="mt-2.5 text-center text-[11px] text-slate-500">
              Creates a pinned P3 quote before order confirmation.
            </p>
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
