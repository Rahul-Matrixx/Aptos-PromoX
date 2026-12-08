import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, Filter, Search, X } from "lucide-react";
import { catalogApi } from "@/api/catalog";
import { ApiError } from "@/api/client";
import { ProductCard } from "@/components/ProductCard";
import { EmptyState, ErrorState, ProductGridSkeleton } from "@/components/StateFeedback";
import type { Category, ProductListResponse } from "@/types/api";

type SortOption = "newest" | "price_asc" | "price_desc" | "name_asc";

export function ProductsPage() {
  const { categorySlug } = useParams<{ categorySlug?: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const activeCategory = categorySlug || searchParams.get("category") || "";
  const activeSearch = searchParams.get("search") || "";
  const activeSort = (searchParams.get("sort") as SortOption) || "newest";
  const activePage = Math.max(1, Number(searchParams.get("page") || "1") || 1);
  const activeMinInr = searchParams.get("min_price") || "";
  const activeMaxInr = searchParams.get("max_price") || "";
  const activeInStock = searchParams.get("in_stock") === "true";

  const [searchInput, setSearchInput] = useState(activeSearch);
  const [minPriceInput, setMinPriceInput] = useState(activeMinInr);
  const [maxPriceInput, setMaxPriceInput] = useState(activeMaxInr);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [categories, setCategories] = useState<Category[]>([]);
  const [catalogData, setCatalogData] = useState<ProductListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSearchInput(activeSearch);
  }, [activeSearch]);

  useEffect(() => {
    setMinPriceInput(activeMinInr);
    setMaxPriceInput(activeMaxInr);
  }, [activeMinInr, activeMaxInr]);

  useEffect(() => {
    void catalogApi.listCategories().then(setCategories).catch(() => {});
  }, []);

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const minMinor =
        activeMinInr && !Number.isNaN(Number(activeMinInr)) && Number(activeMinInr) >= 0
          ? Math.round(Number(activeMinInr) * 100)
          : undefined;
      const maxMinor =
        activeMaxInr && !Number.isNaN(Number(activeMaxInr)) && Number(activeMaxInr) >= 0
          ? Math.round(Number(activeMaxInr) * 100)
          : undefined;

      const data = await catalogApi.listProducts({
        page: activePage,
        page_size: 12,
        search: activeSearch || undefined,
        category: activeCategory || undefined,
        min_price_minor: minMinor,
        max_price_minor: maxMinor,
        in_stock: activeInStock ? true : undefined,
        sort: activeSort,
      });
      setCatalogData(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load products.");
    } finally {
      setLoading(false);
    }
  }, [activePage, activeSearch, activeCategory, activeMinInr, activeMaxInr, activeInStock, activeSort]);

  useEffect(() => {
    void fetchProducts();
  }, [fetchProducts]);

  const currentCategoryObj = useMemo(
    () => categories.find((c) => c.slug === activeCategory || c.id === activeCategory),
    [categories, activeCategory],
  );

  const updateParams = (updates: Record<string, string | null>, resetPage = true) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([key, val]) => {
      if (val === null || val === "") {
        next.delete(key);
      } else {
        next.set(key, val);
      }
    });
    if (resetPage) {
      next.set("page", "1");
    }
    if (categorySlug) {
      // Keep category route clean if changing params other than category
      setSearchParams(next);
    } else {
      setSearchParams(next);
    }
  };

  const selectCategory = (slug: string) => {
    const next = new URLSearchParams(searchParams);
    next.delete("category");
    next.set("page", "1");
    const qs = next.toString();
    if (slug) {
      navigate(`/categories/${encodeURIComponent(slug)}${qs ? `?${qs}` : ""}`);
    } else {
      navigate(`/products${qs ? `?${qs}` : ""}`);
    }
    setMobileFiltersOpen(false);
  };

  const handleSearchSubmit = (event: FormEvent) => {
    event.preventDefault();
    updateParams({ search: searchInput.trim() || null });
  };

  const handlePriceFilterSubmit = (event: FormEvent) => {
    event.preventDefault();
    updateParams({
      min_price: minPriceInput.trim() || null,
      max_price: maxPriceInput.trim() || null,
    });
  };

  const clearAllFilters = () => {
    setSearchInput("");
    setMinPriceInput("");
    setMaxPriceInput("");
    navigate("/products");
  };

  const filterSidebar = (
    <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div>
        <h2 className="text-sm font-bold text-navy-900">Categories</h2>
        <div className="mt-3 space-y-1">
          <button
            type="button"
            onClick={() => selectCategory("")}
            className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition ${
              !activeCategory
                ? "bg-brand-50 font-semibold text-brand-700"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <span>All Categories</span>
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => selectCategory(cat.slug)}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition ${
                activeCategory === cat.slug || activeCategory === cat.id
                  ? "bg-brand-50 font-semibold text-brand-700"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <span>{cat.name}</span>
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={handlePriceFilterSubmit} className="space-y-3 border-t border-slate-100 pt-5">
        <h2 className="text-sm font-bold text-navy-900">Price Range (₹)</h2>
        <div className="grid grid-cols-2 gap-2">
          <input
            type="number"
            min="0"
            placeholder="Min ₹"
            value={minPriceInput}
            onChange={(e) => setMinPriceInput(e.target.value)}
            aria-label="Minimum price in INR"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 outline-none focus:border-brand-600"
          />
          <input
            type="number"
            min="0"
            placeholder="Max ₹"
            value={maxPriceInput}
            onChange={(e) => setMaxPriceInput(e.target.value)}
            aria-label="Maximum price in INR"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 outline-none focus:border-brand-600"
          />
        </div>
        <button
          type="submit"
          className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 text-xs font-semibold text-navy-900 transition hover:bg-slate-100"
        >
          Apply price
        </button>
      </form>

      <div className="border-t border-slate-100 pt-5">
        <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={activeInStock}
            onChange={(e) => updateParams({ in_stock: e.target.checked ? "true" : null })}
            className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
          />
          <span>In stock only</span>
        </label>
      </div>

      {(activeCategory || activeSearch || activeMinInr || activeMaxInr || activeInStock) && (
        <button
          type="button"
          onClick={clearAllFilters}
          className="w-full rounded-lg border border-red-200 bg-red-50 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-100"
        >
          Reset all filters
        </button>
      )}
    </div>
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end">
        <div>
          <nav className="text-xs text-slate-500">
            <Link to="/" className="hover:text-brand-600">
              Storefront
            </Link>{" "}
            /{" "}
            <Link to="/products" className="hover:text-brand-600">
              Catalog
            </Link>
            {currentCategoryObj && <span> / {currentCategoryObj.name}</span>}
          </nav>
          <h1 className="mt-2 text-2xl font-bold text-navy-900">
            {currentCategoryObj ? currentCategoryObj.name : "All Products"}
          </h1>
          {currentCategoryObj?.description && (
            <p className="mt-1 text-sm text-slate-600">{currentCategoryObj.description}</p>
          )}
        </div>

        {/* Search & Sort Controls */}
        <div className="flex flex-wrap items-center gap-3">
          <form onSubmit={handleSearchSubmit} className="relative flex-1 sm:w-64 sm:flex-initial">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search products or SKU..."
              aria-label="Search catalog"
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-brand-600"
            />
          </form>

          <select
            value={activeSort}
            onChange={(e) => updateParams({ sort: e.target.value })}
            aria-label="Sort products"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-brand-600"
          >
            <option value="newest">Newest</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="name_asc">Name: A to Z</option>
          </select>

          <button
            type="button"
            onClick={() => setMobileFiltersOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 lg:hidden"
          >
            {mobileFiltersOpen ? <X className="h-4 w-4" /> : <Filter className="h-4 w-4" />}
            Filters
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="mt-8 grid gap-8 lg:grid-cols-[260px_1fr]">
        <aside className={`${mobileFiltersOpen ? "block" : "hidden"} lg:block`}>
          {filterSidebar}
        </aside>

        <div className="space-y-6">
          {catalogData && !loading && !error && (
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>
                Showing {catalogData.items.length} of {catalogData.total} products
              </span>
              {catalogData.total_pages > 0 && (
                <span>
                  Page {catalogData.page} of {catalogData.total_pages}
                </span>
              )}
            </div>
          )}

          {loading ? (
            <ProductGridSkeleton count={8} />
          ) : error ? (
            <ErrorState title="Could not load products" message={error} onRetry={fetchProducts} />
          ) : !catalogData || catalogData.items.length === 0 ? (
            <EmptyState
              title="No matching products found"
              description="Try adjusting your search query, category filter, or price range."
              actionLabel="Clear filters"
              onAction={clearAllFilters}
            />
          ) : (
            <>
              <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {catalogData.items.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>

              {catalogData.total_pages > 1 && (
                <nav
                  aria-label="Pagination"
                  className="flex items-center justify-center gap-2 border-t border-slate-200 pt-6"
                >
                  <button
                    type="button"
                    disabled={catalogData.page <= 1}
                    onClick={() => updateParams({ page: String(catalogData.page - 1) }, false)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Prev
                  </button>

                  {Array.from({ length: catalogData.total_pages }).map((_, idx) => {
                    const pageNum = idx + 1;
                    return (
                      <button
                        key={pageNum}
                        type="button"
                        onClick={() => updateParams({ page: String(pageNum) }, false)}
                        className={`h-9 w-9 rounded-xl text-sm font-semibold transition ${
                          pageNum === catalogData.page
                            ? "bg-brand-600 text-white"
                            : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        {pageNum}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    disabled={catalogData.page >= catalogData.total_pages}
                    onClick={() => updateParams({ page: String(catalogData.page + 1) }, false)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Next
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </nav>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
