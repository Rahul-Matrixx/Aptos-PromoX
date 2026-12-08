import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, LayoutGrid, Search, ShieldCheck, Sparkles } from "lucide-react";
import { catalogApi } from "@/api/catalog";
import { ApiError } from "@/api/client";
import { promotionsApi } from "@/api/promotions";
import { ProductCard } from "@/components/ProductCard";
import { PromoBannerSection } from "@/components/PromoBannerSection";
import { EmptyState, ErrorState, ProductGridSkeleton } from "@/components/StateFeedback";
import type { Category, Product, Promotion } from "@/types/api";

export function HomePage() {
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState("");
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [promoSnapshot, setPromoSnapshot] = useState<{ version: number; rules: Promotion[] }>({
    version: 0,
    rules: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStorefront = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [catsRes, prodsRes, promosRes] = await Promise.all([
        catalogApi.listCategories(),
        catalogApi.listProducts({ page: 1, page_size: 8, sort: "newest" }),
        promotionsApi.getPublishedSnapshot().catch(() => ({ version: 0, rules: [], created_at: null })),
      ]);
      setCategories(catsRes);
      setProducts(prodsRes.items);
      setPromoSnapshot({ version: promosRes.version, rules: promosRes.rules });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load storefront catalog.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStorefront();
  }, [loadStorefront]);

  const handleSearch = (event: FormEvent) => {
    event.preventDefault();
    const query = searchTerm.trim();
    navigate(query ? `/products?search=${encodeURIComponent(query)}` : "/products");
  };

  return (
    <div className="mx-auto max-w-7xl space-y-12 px-4 py-8 sm:px-6 lg:px-8">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-navy-950 via-navy-900 to-navy-800 px-6 py-12 text-white shadow-lg sm:px-12 sm:py-16">
        <div className="relative z-10 max-w-2xl">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-600/20 px-3 py-1 text-xs font-semibold text-brand-500">
            <Sparkles className="h-3.5 w-3.5" />
            Deterministic Best-Price Commerce
          </span>
          <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-5xl">
            Smart savings on every basket, calculated automatically.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-slate-300 sm:text-base">
            Browse curated categories and let the Aptos P3 pricing engine resolve overlapping item,
            category, bundle, and order-level offers in real time.
          </p>

          <form onSubmit={handleSearch} className="mt-7 flex max-w-lg flex-col gap-2.5 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search shirts, sneakers, audio, SKU..."
                aria-label="Search products"
                className="w-full rounded-xl border border-white/15 bg-white/10 py-3 pl-10 pr-4 text-sm text-white placeholder-slate-300 backdrop-blur outline-none transition focus:border-brand-500 focus:bg-white focus:text-navy-900 focus:placeholder-slate-400"
              />
            </div>
            <button
              type="submit"
              className="rounded-xl bg-brand-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700"
            >
              Search
            </button>
          </form>

          <div className="mt-6 flex flex-wrap items-center gap-4 text-xs text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-brand-500" />
              Integer-paise accuracy
            </span>
            <span>•</span>
            <span>Exact branch-and-bound offer selection</span>
          </div>
        </div>
      </section>

      {/* Live Published Promotional Banners */}
      <PromoBannerSection
        version={promoSnapshot.version}
        rules={promoSnapshot.rules}
        loading={loading}
      />

      {/* Category Navigation */}
      <section aria-label="Shop by category" className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <LayoutGrid className="h-5 w-5 text-brand-600" />
            <h2 className="text-lg font-bold text-navy-900">Shop by Category</h2>
          </div>
          <Link to="/products" className="text-sm font-semibold text-brand-600 hover:text-brand-700">
            All products →
          </Link>
        </div>

        {loading ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {[0, 1, 2, 3, 4].map((idx) => (
              <div key={idx} className="h-24 animate-pulse rounded-2xl bg-slate-200" />
            ))}
          </div>
        ) : categories.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
            {categories.map((cat) => (
              <Link
                key={cat.id}
                to={`/categories/${encodeURIComponent(cat.slug)}`}
                className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-brand-500 hover:shadow-md"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-navy-900 group-hover:text-brand-600">
                    {cat.name}
                  </h3>
                  <ArrowRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-brand-600" />
                </div>
                <p className="mt-1.5 line-clamp-2 text-xs text-slate-500">
                  {cat.description || `Browse ${cat.name} items`}
                </p>
              </Link>
            ))}
          </div>
        ) : null}
      </section>

      {/* Featured Catalog */}
      <section aria-label="Featured products" className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-navy-900">Featured Catalog</h2>
            <p className="text-sm text-slate-500">Active products available for immediate dispatch</p>
          </div>
          <Link
            to="/products"
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-navy-900 transition hover:border-brand-500 hover:text-brand-600"
          >
            Browse full catalog
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {loading ? (
          <ProductGridSkeleton count={8} />
        ) : error ? (
          <ErrorState title="Could not load storefront" message={error} onRetry={loadStorefront} />
        ) : products.length === 0 ? (
          <EmptyState
            title="No products available yet"
            description="Products added by an administrator will appear here automatically."
          />
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
