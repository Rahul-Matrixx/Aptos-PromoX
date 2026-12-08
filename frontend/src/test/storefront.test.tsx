import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "@/App";
import { authApi } from "@/api/auth";
import { cartApi } from "@/api/cart";
import { catalogApi } from "@/api/catalog";
import { ApiError, setStoredToken } from "@/api/client";
import { promotionsApi } from "@/api/promotions";
import { AuthProvider } from "@/context/AuthContext";
import { CartProvider } from "@/context/CartContext";
import type { Category, Product, Promotion, User } from "@/types/api";

function renderStorefront(initialPath: string) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AuthProvider>
        <CartProvider>
          <AppRoutes />
        </CartProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
}

const sampleCategories: Category[] = [
  {
    id: "CAT-1",
    name: "Clothing",
    slug: "clothing",
    description: "Apparel and essentials",
    created_at: "2026-12-08T10:00:00Z",
    updated_at: "2026-12-08T10:00:00Z",
  },
  {
    id: "CAT-2",
    name: "Footwear",
    slug: "footwear",
    description: "Sneakers and runners",
    created_at: "2026-12-08T10:00:00Z",
    updated_at: "2026-12-08T10:00:00Z",
  },
];

const sampleProduct: Product = {
  id: "P-1",
  sku: "shirt-oxford",
  name: "Classic Oxford Shirt",
  description: "Tailored 100% combed cotton shirt.",
  category_id: "CAT-1",
  category_slug: "clothing",
  category_name: "Clothing",
  price_minor: 149900,
  stock_quantity: 12,
  image_url: null,
  active: true,
  created_at: "2026-12-08T10:00:00Z",
  updated_at: "2026-12-08T10:00:00Z",
};

const samplePromos: Promotion[] = [
  {
    id: "SHIRT40",
    name: "40% Off Clothing",
    promotion_type: "category_percentage",
    priority: 10,
    exclusivity_group: null,
    eligibility: { categories: ["clothing"] },
    discount: { percent: 40 },
    active: true,
    starts_at: null,
    ends_at: null,
  },
];

const customerUser: User = {
  id: "U-1",
  email: "shopper@promox.in",
  full_name: "Riya Verma",
  role: "customer",
  is_active: true,
  visit_count: 2,
  created_at: "2026-12-08T10:00:00Z",
};

describe("Customer Storefront", () => {
  beforeEach(() => {
    localStorage.clear();
    setStoredToken(null);
    vi.restoreAllMocks();
  });

  it("renders homepage with live categories, promotional banners, and INR products", async () => {
    vi.spyOn(catalogApi, "listCategories").mockResolvedValue(sampleCategories);
    vi.spyOn(catalogApi, "listProducts").mockResolvedValue({
      items: [sampleProduct],
      total: 1,
      page: 1,
      page_size: 8,
      total_pages: 1,
    });
    vi.spyOn(promotionsApi, "getPublishedSnapshot").mockResolvedValue({
      version: 3,
      rules: samplePromos,
      created_at: "2026-12-08T10:00:00Z",
    });

    renderStorefront("/");

    await waitFor(() => {
      expect(screen.getByText("40% Off Clothing")).toBeInTheDocument();
      expect(screen.getByText("Rule Snapshot v3")).toBeInTheDocument();
      expect(screen.getByText("Classic Oxford Shirt")).toBeInTheDocument();
      expect(screen.getByText("₹1,499.00")).toBeInTheDocument();
      expect(screen.getByText("Footwear")).toBeInTheDocument();
    });
  });

  it("shows error state and retries on catalog failure", async () => {
    const user = userEvent.setup();
    vi.spyOn(catalogApi, "listCategories").mockRejectedValueOnce(new ApiError("service unavailable", 503));
    vi.spyOn(catalogApi, "listProducts").mockResolvedValueOnce({
      items: [sampleProduct],
      total: 1,
      page: 1,
      page_size: 8,
      total_pages: 1,
    });
    vi.spyOn(promotionsApi, "getPublishedSnapshot").mockResolvedValue({
      version: 0,
      rules: [],
      created_at: null,
    });

    renderStorefront("/");

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("service unavailable");
    });

    vi.spyOn(catalogApi, "listCategories").mockResolvedValueOnce(sampleCategories);
    vi.spyOn(catalogApi, "listProducts").mockResolvedValueOnce({
      items: [sampleProduct],
      total: 1,
      page: 1,
      page_size: 8,
      total_pages: 1,
    });

    await user.click(screen.getByRole("button", { name: /try again/i }));
    await waitFor(() => {
      expect(screen.getByText("Classic Oxford Shirt")).toBeInTheDocument();
    });
  });

  it("supports catalog search, category filtering, and pagination", async () => {
    const user = userEvent.setup();
    vi.spyOn(catalogApi, "listCategories").mockResolvedValue(sampleCategories);
    const listSpy = vi.spyOn(catalogApi, "listProducts").mockResolvedValue({
      items: [sampleProduct],
      total: 15,
      page: 1,
      page_size: 12,
      total_pages: 2,
    });

    renderStorefront("/products");

    await waitFor(() => {
      expect(screen.getByText("Classic Oxford Shirt")).toBeInTheDocument();
      expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
    });

    const searchBox = screen.getByLabelText(/search catalog/i);
    await user.type(searchBox, "oxford{Enter}");

    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledWith(
        expect.objectContaining({ search: "oxford", page: 1 }),
      );
    });

    await user.click(screen.getByRole("button", { name: "2" }));
    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledWith(expect.objectContaining({ page: 2 }));
    });
  });

  it("displays product detail and adds selected quantity to cart for signed-in customer", async () => {
    const user = userEvent.setup();
    setStoredToken("cust-token");
    vi.spyOn(authApi, "me").mockResolvedValue(customerUser);
    vi.spyOn(cartApi, "getCart").mockResolvedValue({
      quote_id: null,
      rule_version: 3,
      visit_number: 3,
      items: [],
      original_total_minor: 0,
      total_discount_minor: 0,
      final_total_minor: 0,
      applied: [],
      rejected: [],
      line_allocations: [],
    });
    const addSpy = vi.spyOn(cartApi, "addItem").mockResolvedValue({
      quote_id: null,
      rule_version: 3,
      visit_number: 3,
      items: [
        {
          id: "CI-1",
          product_id: "P-1",
          sku: "shirt-oxford",
          name: "Classic Oxford Shirt",
          category_slug: "clothing",
          category_name: "Clothing",
          image_url: null,
          unit_price_minor: 149900,
          quantity: 2,
          stock_quantity: 12,
          active: true,
          line_number: 1,
          original_minor: 299800,
          discount_minor: 119920,
          final_minor: 179880,
        },
      ],
      original_total_minor: 299800,
      total_discount_minor: 119920,
      final_total_minor: 179880,
      applied: [],
      rejected: [],
      line_allocations: [],
    });
    vi.spyOn(catalogApi, "getProduct").mockResolvedValue(sampleProduct);
    vi.spyOn(catalogApi, "listProducts").mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 4,
      total_pages: 0,
    });
    vi.spyOn(promotionsApi, "getPublishedSnapshot").mockResolvedValue({
      version: 3,
      rules: samplePromos,
      created_at: "2026-12-08T10:00:00Z",
    });

    renderStorefront("/products/shirt-oxford");

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Classic Oxford Shirt" })).toBeInTheDocument();
      expect(screen.getByText("Eligible Published Promotions")).toBeInTheDocument();
    });

    await user.click(screen.getByLabelText(/increase quantity/i));
    await user.click(screen.getByRole("button", { name: /add to cart/i }));

    await waitFor(() => {
      expect(addSpy).toHaveBeenCalledWith({ product_id: "P-1", quantity: 2 });
      expect(screen.getByText(/Added 2 × Classic Oxford Shirt to cart/i)).toBeInTheDocument();
    });
  });

  it("falls back gracefully when a product image fails to load", async () => {
    const { fireEvent } = await import("@testing-library/react");
    vi.spyOn(catalogApi, "listCategories").mockResolvedValue(sampleCategories);
    vi.spyOn(catalogApi, "listProducts").mockResolvedValue({
      items: [{ ...sampleProduct, image_url: "https://invalid.example.test/broken.png" }],
      total: 1,
      page: 1,
      page_size: 8,
      total_pages: 1,
    });
    vi.spyOn(promotionsApi, "getPublishedSnapshot").mockResolvedValue({
      version: 0,
      rules: [],
      created_at: null,
    });

    renderStorefront("/");

    const img = await screen.findByAltText("Classic Oxford Shirt");
    fireEvent.error(img);
    expect(screen.queryByAltText("Classic Oxford Shirt")).not.toBeInTheDocument();
  });
});
