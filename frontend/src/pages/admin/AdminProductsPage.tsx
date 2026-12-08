import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { adminApi } from "@/api/admin";
import { ApiError } from "@/api/client";
import { EmptyState, ErrorState } from "@/components/StateFeedback";
import type { Category, Product, ProductListResponse } from "@/types/api";
import { formatInr } from "@/utils/currency";

interface ProductFormState {
  sku: string;
  name: string;
  description: string;
  category_id: string;
  price_inr: string;
  stock_quantity: string;
  image_url: string;
  active: boolean;
}

const emptyForm = (defaultCategoryId: string): ProductFormState => ({
  sku: "",
  name: "",
  description: "",
  category_id: defaultCategoryId,
  price_inr: "",
  stock_quantity: "0",
  image_url: "",
  active: true,
});

export function AdminProductsPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [data, setData] = useState<ProductListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [includeInactive, setIncludeInactive] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [form, setForm] = useState<ProductFormState>(() => emptyForm(""));
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const loadCategories = useCallback(async () => {
    const cats = await adminApi.listCategories().catch(() => []);
    setCategories(cats);
    return cats;
  }, []);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.listProducts({
        page,
        page_size: 10,
        search: search.trim() || undefined,
        category: categoryFilter || undefined,
        include_inactive: includeInactive,
        sort: "newest",
      });
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load products.");
    } finally {
      setLoading(false);
    }
  }, [page, search, categoryFilter, includeInactive]);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  const openCreateModal = () => {
    setEditingProduct(null);
    setForm(emptyForm(categories[0]?.id || ""));
    setModalOpen(true);
  };

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    setForm({
      sku: product.sku,
      name: product.name,
      description: product.description,
      category_id: product.category_id,
      price_inr: (product.price_minor / 100).toFixed(2),
      stock_quantity: String(product.stock_quantity),
      image_url: product.image_url || "",
      active: product.active,
    });
    setModalOpen(true);
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    setFeedback(null);

    const parsedInr = Number(form.price_inr);
    const parsedStock = Number(form.stock_quantity);
    if (!form.sku.trim() || !form.name.trim() || !form.category_id) {
      setFeedback({ type: "error", text: "SKU, name, and category are required." });
      return;
    }
    if (Number.isNaN(parsedInr) || parsedInr < 0) {
      setFeedback({ type: "error", text: "Price in INR must be a valid non-negative number." });
      return;
    }
    if (!Number.isInteger(parsedStock) || parsedStock < 0) {
      setFeedback({ type: "error", text: "Stock quantity must be a non-negative integer." });
      return;
    }

    const payload = {
      sku: form.sku.trim(),
      name: form.name.trim(),
      description: form.description.trim(),
      category_id: form.category_id,
      price_minor: Math.round(parsedInr * 100),
      stock_quantity: parsedStock,
      image_url: form.image_url.trim() || null,
      active: form.active,
    };

    setSaving(true);
    try {
      if (editingProduct) {
        await adminApi.updateProduct(editingProduct.id, payload);
        setFeedback({ type: "success", text: `Updated product ${payload.sku}.` });
      } else {
        await adminApi.createProduct(payload);
        setFeedback({ type: "success", text: `Created product ${payload.sku}.` });
      }
      setModalOpen(false);
      await loadProducts();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof ApiError ? err.message : "Failed to save product.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (product: Product) => {
    setFeedback(null);
    try {
      await adminApi.deleteProduct(product.id);
      setFeedback({ type: "success", text: `Deleted product ${product.sku}.` });
      await loadProducts();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof ApiError ? err.message : "Failed to delete product.",
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Product Management</h1>
          <p className="mt-1 text-sm text-slate-600">
            Create, edit, search, and manage stock and INR pricing (stored as integer paise).
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700"
        >
          <Plus className="h-4 w-4" />
          New Product
        </button>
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

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by SKU, name, description..."
            aria-label="Search admin products"
            className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-brand-600"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by category"
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="">All Categories</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.slug}>
              {cat.name}
            </option>
          ))}
        </select>

        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={includeInactive}
            onChange={(e) => {
              setIncludeInactive(e.target.checked);
              setPage(1);
            }}
            className="h-4 w-4 rounded border-slate-300 text-brand-600"
          />
          Include inactive
        </label>
      </div>

      {/* Products Table */}
      {loading ? (
        <div className="h-64 animate-pulse rounded-2xl bg-slate-200" />
      ) : error ? (
        <ErrorState title="Could not load products" message={error} onRetry={loadProducts} />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          title="No products found"
          description="Create your first product or adjust your search/category filters."
          actionLabel="Create Product"
          onAction={openCreateModal}
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Product</th>
                  <th className="px-4 py-3.5">Category</th>
                  <th className="px-4 py-3.5 text-right">Price</th>
                  <th className="px-4 py-3.5 text-right">Stock</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((product) => (
                  <tr key={product.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-navy-900">{product.name}</div>
                      <div className="font-mono text-xs text-slate-500">{product.sku}</div>
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">{product.category_name}</td>
                    <td className="px-4 py-3.5 text-right font-semibold text-navy-900">
                      {formatInr(product.price_minor)}
                    </td>
                    <td className="px-4 py-3.5 text-right">{product.stock_quantity}</td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          product.active
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {product.active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(product)}
                          aria-label={`Edit ${product.name}`}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-brand-600"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(product)}
                          aria-label={`Delete ${product.name}`}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.total_pages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-600">
              <span>
                Page {data.page} of {data.total_pages} ({data.total} total)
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

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-navy-900">
                {editingProduct ? `Edit ${editingProduct.sku}` : "Create Product"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="prod-sku" className="block text-xs font-semibold text-slate-700">
                    SKU *
                  </label>
                  <input
                    id="prod-sku"
                    type="text"
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-600"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="prod-cat" className="block text-xs font-semibold text-slate-700">
                    Category *
                  </label>
                  <select
                    id="prod-cat"
                    value={form.category_id}
                    onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-600"
                    required
                  >
                    <option value="">Select category</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="prod-name" className="block text-xs font-semibold text-slate-700">
                  Product Name *
                </label>
                <input
                  id="prod-name"
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-600"
                  required
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="prod-price" className="block text-xs font-semibold text-slate-700">
                    Price (INR ₹) *
                  </label>
                  <input
                    id="prod-price"
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.price_inr}
                    onChange={(e) => setForm({ ...form, price_inr: e.target.value })}
                    placeholder="1499.00"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-600"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="prod-stock" className="block text-xs font-semibold text-slate-700">
                    Stock Quantity *
                  </label>
                  <input
                    id="prod-stock"
                    type="number"
                    min="0"
                    value={form.stock_quantity}
                    onChange={(e) => setForm({ ...form, stock_quantity: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-600"
                    required
                  />
                </div>
              </div>

              <div>
                <label htmlFor="prod-img" className="block text-xs font-semibold text-slate-700">
                  Image URL
                </label>
                <input
                  id="prod-img"
                  type="url"
                  value={form.image_url}
                  onChange={(e) => setForm({ ...form, image_url: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-600"
                />
              </div>

              <div>
                <label htmlFor="prod-desc" className="block text-xs font-semibold text-slate-700">
                  Description
                </label>
                <textarea
                  id="prod-desc"
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-600"
                />
              </div>

              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => setForm({ ...form, active: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-brand-600"
                />
                Active in customer storefront
              </label>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                >
                  {saving ? "Saving..." : editingProduct ? "Save Changes" : "Create Product"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
