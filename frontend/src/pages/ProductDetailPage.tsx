import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Minus,
  Plus,
  ShoppingCart,
  Tag,
} from "lucide-react";
import { catalogApi } from "@/api/catalog";
import { ApiError } from "@/api/client";
import { promotionsApi } from "@/api/promotions";
import { ProductCard } from "@/components/ProductCard";
import { ProductImage } from "@/components/ProductImage";
import { describePromotionBadge } from "@/components/PromoBannerSection";
import { ErrorState, ProductGridSkeleton } from "@/components/StateFeedback";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import type { Product, Promotion } from "@/types/api";
import { formatInr } from "@/utils/currency";

export function ProductDetailPage() {
  const { productRef = "" } = useParams<{ productRef: string }>();
  const { user } = useAuth();
  const { addToCart } = useCart();
  const navigate = useNavigate();
  const location = useLocation();

  const [product, setProduct] = useState<Product | null>(null);
  const [related, setRelated] = useState<Product[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [quantity, setQuantity] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [cartError, setCartError] = useState<string | null>(null);
  const [addedFeedback, setAddedFeedback] = useState(false);

  const loadProduct = useCallback(async () => {
    setLoading(true);
    setError(null);
    setAddedFeedback(false);
    setCartError(null);
    setQuantity(1);
    try {
      const item = await catalogApi.getProduct(productRef);
      setProduct(item);

      const [relatedRes, promoSnap] = await Promise.all([
        catalogApi.listProducts({ category: item.category_slug, page_size: 4 }).catch(() => null),
        promotionsApi.getPublishedSnapshot().catch(() => ({ version: 0, rules: [], created_at: null })),
      ]);

      if (relatedRes) {
        setRelated(relatedRes.items.filter((p) => p.id !== item.id).slice(0, 4));
      }
      setPromotions(promoSnap.rules);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to load product.");
    } finally {
      setLoading(false);
    }
  }, [productRef]);

  useEffect(() => {
    void loadProduct();
  }, [loadProduct]);

  const eligibleOffers = useMemo(() => {
    if (!product) return [];
    return promotions.filter((rule) => {
      const eligibility = rule.eligibility as { skus?: string[]; categories?: string[] };
      const skus = eligibility.skus ?? [];
      const cats = eligibility.categories ?? [];
      const skuOk = skus.length === 0 || skus.includes(product.sku);
      const catOk = cats.length === 0 || cats.includes(product.category_slug);
      return skuOk && catOk;
    });
  }, [product, promotions]);

  const handleAddToCart = async () => {
    if (!product) return;
    setCartError(null);
    if (!user) {
      navigate("/login", { state: { from: location } });
      return;
    }
    setAdding(true);
    try {
      await addToCart({ product_id: product.id, quantity });
      setAddedFeedback(true);
    } catch (err) {
      setCartError(err instanceof ApiError ? err.message : "Failed to add item to cart.");
    } finally {
      setAdding(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-2">
          <div className="aspect-[4/3] animate-pulse rounded-3xl bg-slate-200" />
          <div className="space-y-4">
            <div className="h-6 w-32 animate-pulse rounded bg-slate-200" />
            <div className="h-10 w-3/4 animate-pulse rounded bg-slate-200" />
            <div className="h-24 w-full animate-pulse rounded bg-slate-200" />
          </div>
        </div>
        <ProductGridSkeleton count={4} />
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <ErrorState
          title="Product not available"
          message={error || "The requested product could not be found."}
          onRetry={loadProduct}
        />
        <div className="mt-6 text-center">
          <Link to="/products" className="text-sm font-semibold text-brand-600 hover:underline">
            ← Back to Catalog
          </Link>
        </div>
      </div>
    );
  }

  const outOfStock = product.stock_quantity <= 0;

  return (
    <div className="mx-auto max-w-7xl space-y-14 px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <Link
          to="/products"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-brand-600"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to catalog
        </Link>

        <div className="mt-6 grid gap-10 lg:grid-cols-2">
          {/* Product Image */}
          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <ProductImage
              src={product.image_url}
              alt={product.name}
              loading="eager"
              className="aspect-[4/3] w-full object-cover"
              iconClassName="h-16 w-16"
            />
          </div>

          {/* Product Details & Add to Cart */}
          <div className="flex flex-col justify-between space-y-6">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <Link
                  to={`/categories/${encodeURIComponent(product.category_slug)}`}
                  className="rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-100"
                >
                  {product.category_name}
                </Link>
                <span className="rounded-full bg-slate-100 px-3 py-1 font-mono text-xs text-slate-600">
                  SKU: {product.sku}
                </span>
                {outOfStock ? (
                  <span className="rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-red-600">
                    Out of stock
                  </span>
                ) : (
                  <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                    {product.stock_quantity} in stock
                  </span>
                )}
              </div>

              <h1 className="mt-4 text-3xl font-bold tracking-tight text-navy-900">
                {product.name}
              </h1>
              <div className="mt-4 text-3xl font-bold text-navy-900">
                {formatInr(product.price_minor)}
              </div>
              <p className="mt-4 text-sm leading-relaxed text-slate-600">
                {product.description || "No description provided for this catalog item."}
              </p>

              {/* Eligible published promotions */}
              {eligibleOffers.length > 0 && (
                <div className="mt-6 rounded-2xl border border-brand-100 bg-brand-50/60 p-4">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-brand-700">
                    <Tag className="h-3.5 w-3.5" />
                    Eligible Published Promotions
                  </div>
                  <ul className="mt-2.5 space-y-1.5">
                    {eligibleOffers.map((offer) => (
                      <li key={offer.id} className="flex items-center justify-between text-xs text-navy-900">
                        <span className="font-medium">{offer.name}</span>
                        <span className="rounded-full bg-white px-2.5 py-0.5 font-semibold text-brand-700 shadow-sm">
                          {describePromotionBadge(offer)}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2.5 text-[11px] text-slate-600">
                    Exact best-price combination is computed automatically in your cart by the P3
                    engine.
                  </p>
                </div>
              )}
            </div>

            <div className="space-y-4 border-t border-slate-200 pt-6">
              {cartError && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{cartError}</span>
                </div>
              )}

              {addedFeedback && (
                <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
                  <span className="flex items-center gap-2 font-medium">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    Added {quantity} × {product.name} to cart.
                  </span>
                  <Link to="/cart" className="font-semibold text-emerald-700 underline">
                    View Cart
                  </Link>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-4">
                <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    disabled={outOfStock || quantity <= 1}
                    aria-label="Decrease quantity"
                    className="p-3 text-slate-600 hover:text-navy-900 disabled:opacity-40"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="min-w-[2.5rem] text-center text-sm font-semibold text-navy-900">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.min(product.stock_quantity, q + 1))}
                    disabled={outOfStock || quantity >= product.stock_quantity}
                    aria-label="Increase quantity"
                    className="p-3 text-slate-600 hover:text-navy-900 disabled:opacity-40"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>

                <button
                  type="button"
                  disabled={outOfStock || adding}
                  onClick={handleAddToCart}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-brand-600 px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                >
                  <ShoppingCart className="h-4 w-4" />
                  {outOfStock
                    ? "Out of Stock"
                    : adding
                      ? "Adding to Cart..."
                      : user
                        ? "Add to Cart"
                        : "Sign in to Add to Cart"}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Related Products */}
      {related.length > 0 && (
        <section className="space-y-4 border-t border-slate-200 pt-10">
          <h2 className="text-lg font-bold text-navy-900">More in {product.category_name}</h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {related.map((item) => (
              <ProductCard key={item.id} product={item} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
