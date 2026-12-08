import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Check, ShoppingCart } from "lucide-react";
import { ApiError } from "@/api/client";
import { ProductImage } from "@/components/ProductImage";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import type { Product } from "@/types/api";
import { formatInr } from "@/utils/currency";

interface ProductCardProps {
  product: Product;
}

export function ProductCard({ product }: ProductCardProps) {
  const { user } = useAuth();
  const { addToCart } = useCart();
  const navigate = useNavigate();
  const location = useLocation();

  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const outOfStock = product.stock_quantity <= 0;

  const handleAddToCart = async () => {
    setError(null);
    if (!user) {
      navigate("/login", { state: { from: location } });
      return;
    }
    setAdding(true);
    try {
      await addToCart({ sku: product.sku, quantity: 1 });
      setAdded(true);
      setTimeout(() => setAdded(false), 1800);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not add to cart");
    } finally {
      setAdding(false);
    }
  };

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-brand-500/40 hover:shadow-md">
      <Link
        to={`/products/${encodeURIComponent(product.sku)}`}
        className="relative block aspect-[4/3] overflow-hidden bg-slate-100"
      >
        <ProductImage
          src={product.image_url}
          alt={product.name}
          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
        />
        <span className="absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-navy-900 shadow-sm">
          {product.category_name}
        </span>
      </Link>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
          <span className="truncate font-mono">{product.sku}</span>
          {outOfStock ? (
            <span className="rounded-full bg-red-50 px-2 py-0.5 font-semibold text-red-600">
              Out of stock
            </span>
          ) : product.stock_quantity <= 5 ? (
            <span className="rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-700">
              Only {product.stock_quantity} left
            </span>
          ) : (
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
              In stock
            </span>
          )}
        </div>

        <Link
          to={`/products/${encodeURIComponent(product.sku)}`}
          className="mt-2 line-clamp-1 text-base font-semibold text-navy-900 hover:text-brand-600"
        >
          {product.name}
        </Link>
        <p className="mt-1 line-clamp-2 flex-1 text-xs leading-relaxed text-slate-600">
          {product.description || "Curated catalog item eligible for PromoX best-price rules."}
        </p>

        {error && (
          <p className="mt-2 text-xs font-medium text-red-600" role="alert">
            {error}
          </p>
        )}

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <span className="text-lg font-bold text-navy-900">
            {formatInr(product.price_minor)}
          </span>
          <button
            type="button"
            disabled={outOfStock || adding}
            onClick={handleAddToCart}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              added
                ? "bg-emerald-600 text-white"
                : "bg-brand-600 text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
            }`}
          >
            {added ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Added
              </>
            ) : (
              <>
                <ShoppingCart className="h-3.5 w-3.5" />
                {adding ? "Adding..." : "Add to Cart"}
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  );
}
