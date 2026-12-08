import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "@/App";
import { adminApi } from "@/api/admin";
import { authApi } from "@/api/auth";
import { cartApi } from "@/api/cart";
import { setStoredToken } from "@/api/client";
import { AuthProvider } from "@/context/AuthContext";
import { CartProvider } from "@/context/CartContext";
import type { Category, Order, Product, Promotion, User } from "@/types/api";

function renderAdmin(initialPath: string) {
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

const adminUser: User = {
  id: "U-ADMIN",
  email: "admin@promox.in",
  full_name: "Priya Nair",
  role: "admin",
  is_active: true,
  visit_count: 0,
  created_at: "2026-12-08T10:00:00Z",
};

const sampleCategories: Category[] = [
  {
    id: "CAT-1",
    name: "Clothing",
    slug: "clothing",
    description: "Apparel",
    created_at: "2026-12-08T10:00:00Z",
    updated_at: "2026-12-08T10:00:00Z",
  },
];

const sampleProducts: Product[] = [
  {
    id: "P-1",
    sku: "shirt-oxford",
    name: "Classic Oxford Shirt",
    description: "Cotton shirt",
    category_id: "CAT-1",
    category_slug: "clothing",
    category_name: "Clothing",
    price_minor: 149900,
    stock_quantity: 4,
    image_url: null,
    active: true,
    created_at: "2026-12-08T10:00:00Z",
    updated_at: "2026-12-08T10:00:00Z",
  },
];

const samplePromotions: Promotion[] = [
  {
    id: "SHIRT40",
    name: "40% Off Shirts",
    promotion_type: "item_percentage",
    priority: 10,
    exclusivity_group: null,
    eligibility: { skus: ["shirt-oxford"] },
    discount: { percent: 40 },
    active: true,
    starts_at: null,
    ends_at: null,
  },
];

const sampleOrders: Order[] = [
  {
    id: "ORD-1",
    order_number: "APX-20261208-0001",
    user_id: "U-CUST",
    quote_id: "Q-100",
    rule_version: 2,
    status: "confirmed",
    original_total_minor: 299800,
    total_discount_minor: 119920,
    final_total_minor: 179880,
    refunded_total_minor: 0,
    applied_promotions: [
      {
        rule: "SHIRT40",
        name: "40% Off Shirts",
        promotion_type: "item_percentage",
        units: ["shirt-oxford#1", "shirt-oxford#2"],
        saving: 119920,
      },
    ],
    rejected_promotions: [],
    shipping_address: {
      full_name: "Aarav Sharma",
      phone: "+919876543210",
      line1: "42 MG Road",
      city: "Bengaluru",
      state: "Karnataka",
      postal_code: "560001",
      country: "IN",
    },
    notes: "",
    cancelled_at: null,
    created_at: "2026-12-08T11:00:00Z",
    updated_at: "2026-12-08T11:00:00Z",
    items: [
      {
        id: "OI-1",
        product_id: "P-1",
        line_number: 1,
        sku: "shirt-oxford",
        product_name: "Classic Oxford Shirt",
        category_slug: "clothing",
        quantity: 2,
        returned_quantity: 0,
        unit_price_minor: 149900,
        original_minor: 299800,
        discount_minor: 119920,
        final_minor: 179880,
        unit_allocations: [],
      },
    ],
    returns: [],
  },
];

describe("Admin Dashboard & Analytics", () => {
  beforeEach(() => {
    localStorage.clear();
    setStoredToken("admin-jwt");
    vi.restoreAllMocks();
    vi.spyOn(authApi, "me").mockResolvedValue(adminUser);
    vi.spyOn(cartApi, "getCart").mockResolvedValue({
      quote_id: null,
      rule_version: 2,
      visit_number: 1,
      items: [],
      original_total_minor: 0,
      total_discount_minor: 0,
      final_total_minor: 0,
      applied: [],
      rejected: [],
      line_allocations: [],
    });
  });

  it("renders Admin Overview with real backend KPIs", async () => {
    vi.spyOn(adminApi, "getHealth").mockResolvedValue({ status: "ok", rule_version: 2 });
    vi.spyOn(adminApi, "listProducts").mockResolvedValue({
      items: sampleProducts,
      total: 1,
      page: 1,
      page_size: 100,
      total_pages: 1,
    });
    vi.spyOn(adminApi, "listPromotions").mockResolvedValue(samplePromotions);
    vi.spyOn(adminApi, "listOrders").mockResolvedValue({
      items: sampleOrders,
      total: 1,
      page: 1,
      page_size: 100,
      total_pages: 1,
    });

    renderAdmin("/admin");

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Admin Overview/i })).toBeInTheDocument();
      expect(screen.getAllByText("₹1,798.80").length).toBeGreaterThan(0);
      expect(screen.getByText(/Published Rule v2/i)).toBeInTheDocument();
      expect(screen.getByText(/1 low-stock active SKU/i)).toBeInTheDocument();
    });
  });

  it("creates a product converting INR to integer paise", async () => {
    const user = userEvent.setup();
    vi.spyOn(adminApi, "listCategories").mockResolvedValue(sampleCategories);
    vi.spyOn(adminApi, "listProducts").mockResolvedValue({
      items: sampleProducts,
      total: 1,
      page: 1,
      page_size: 10,
      total_pages: 1,
    });
    const createSpy = vi.spyOn(adminApi, "createProduct").mockResolvedValue({
      ...sampleProducts[0],
      id: "P-2",
      sku: "cap-1",
      name: "Canvas Cap",
      price_minor: 79900,
    });

    renderAdmin("/admin/products");

    await waitFor(() => {
      expect(screen.getByText("Classic Oxford Shirt")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /new product/i }));
    await user.type(screen.getByLabelText(/^sku/i), "cap-1");
    await user.type(screen.getByLabelText(/product name/i), "Canvas Cap");
    await user.type(screen.getByLabelText(/price \(inr/i), "799.00");
    await user.clear(screen.getByLabelText(/stock quantity/i));
    await user.type(screen.getByLabelText(/stock quantity/i), "20");

    await user.click(screen.getByRole("button", { name: /create product/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          sku: "cap-1",
          name: "Canvas Cap",
          category_id: "CAT-1",
          price_minor: 79900,
          stock_quantity: 20,
        }),
      );
      expect(screen.getByText(/Created product cap-1/i)).toBeInTheDocument();
    });
  });

  it("manages categories with auto-generated slug", async () => {
    const user = userEvent.setup();
    vi.spyOn(adminApi, "listCategories").mockResolvedValue(sampleCategories);
    const createCatSpy = vi.spyOn(adminApi, "createCategory").mockResolvedValue({
      id: "CAT-2",
      name: "Home Living",
      slug: "home-living",
      description: "",
      created_at: "2026-12-08T10:00:00Z",
      updated_at: "2026-12-08T10:00:00Z",
    });

    renderAdmin("/admin/categories");

    await waitFor(() => {
      expect(screen.getByText("Clothing")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /new category/i }));
    await user.type(screen.getByLabelText(/category name/i), "Home Living");
    await user.click(screen.getByRole("button", { name: /create category/i }));

    await waitFor(() => {
      expect(createCatSpy).toHaveBeenCalledWith({
        name: "Home Living",
        slug: "home-living",
        description: "",
      });
    });
  });

  it("creates, publishes, and inspects promotion rule versions", async () => {
    const user = userEvent.setup();
    vi.spyOn(adminApi, "listPromotions").mockResolvedValue(samplePromotions);
    vi.spyOn(adminApi, "listRuleVersions").mockResolvedValue([
      { version: 2, count: 1, created_at: "2026-12-08T10:00:00Z" },
    ]);
    const createPromoSpy = vi.spyOn(adminApi, "createPromotion").mockResolvedValue({
      ...samplePromotions[0],
      id: "CAP15",
      name: "15% Off Caps",
      discount: { percent: 15 },
    });
    const publishSpy = vi.spyOn(adminApi, "publishPromotions").mockResolvedValue({
      version: 3,
      count: 2,
      created_at: "2026-12-08T12:00:00Z",
    });
    const inspectSpy = vi.spyOn(adminApi, "getRuleVersion").mockResolvedValue({
      version: 2,
      rules: samplePromotions,
      created_at: "2026-12-08T10:00:00Z",
    });

    renderAdmin("/admin/promotions");

    await waitFor(() => {
      expect(screen.getByText("40% Off Shirts")).toBeInTheDocument();
      expect(screen.getByText("Version 2")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /new promotion rule/i }));
    await user.type(screen.getByLabelText(/rule id/i), "CAP15");
    await user.type(screen.getByLabelText(/promotion name/i), "15% Off Caps");
    await user.click(screen.getByRole("button", { name: /create draft/i }));

    await waitFor(() => {
      expect(createPromoSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          id: "CAP15",
          name: "15% Off Caps",
          promotion_type: "item_percentage",
        }),
      );
    });

    await user.click(screen.getByRole("button", { name: /publish active rules/i }));
    await waitFor(() => {
      expect(publishSpy).toHaveBeenCalled();
      expect(screen.getByText(/Published Rule Snapshot v3/i)).toBeInTheDocument();
    });

    await user.click(screen.getByLabelText(/inspect version 2/i));
    await waitFor(() => {
      expect(inspectSpy).toHaveBeenCalledWith(2);
      expect(screen.getByText(/Snapshot v2/i)).toBeInTheDocument();
    });
  });

  it("updates order status and renders real analytics KPIs", async () => {
    const user = userEvent.setup();
    vi.spyOn(adminApi, "listOrders").mockResolvedValue({
      items: sampleOrders,
      total: 1,
      page: 1,
      page_size: 12,
      total_pages: 1,
    });
    const statusSpy = vi.spyOn(adminApi, "updateOrderStatus").mockResolvedValue({
      ...sampleOrders[0],
      status: "shipped",
    });

    renderAdmin("/admin/orders");

    await waitFor(() => {
      expect(screen.getByText("APX-20261208-0001")).toBeInTheDocument();
    });

    await user.selectOptions(screen.getByLabelText(/status for APX-20261208-0001/i), "shipped");
    await waitFor(() => {
      expect(statusSpy).toHaveBeenCalledWith("ORD-1", "shipped");
      expect(screen.getByText(/Updated APX-20261208-0001 status to shipped/i)).toBeInTheDocument();
    });

    // Verify shipped order disables backward 'confirmed' and 'cancelled' options
    const { cleanup } = await import("@testing-library/react");
    cleanup();
    vi.spyOn(adminApi, "listOrders").mockResolvedValue({
      items: [{ ...sampleOrders[0], status: "shipped" }],
      total: 1,
      page: 1,
      page_size: 12,
      total_pages: 1,
    });
    renderAdmin("/admin/orders");
    const selectEl = (await screen.findByLabelText(/status for APX-20261208-0001/i)) as HTMLSelectElement;
    const confirmedOpt = Array.from(selectEl.options).find((o) => o.value === "confirmed");
    const deliveredOpt = Array.from(selectEl.options).find((o) => o.value === "delivered");
    expect(confirmedOpt?.disabled).toBe(true);
    expect(deliveredOpt?.disabled).toBe(false);

    vi.spyOn(adminApi, "listOrders").mockResolvedValue({
      items: sampleOrders,
      total: 1,
      page: 1,
      page_size: 100,
      total_pages: 1,
    });
    vi.spyOn(adminApi, "listProducts").mockResolvedValue({
      items: sampleProducts,
      total: 1,
      page: 1,
      page_size: 100,
      total_pages: 1,
    });
    vi.spyOn(adminApi, "listPromotions").mockResolvedValue(samplePromotions);

    renderAdmin("/admin/analytics");

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Sales & Promotion Analytics/i })).toBeInTheDocument();
      expect(screen.getByText("₹2,998.00")).toBeInTheDocument();
      expect(screen.getByText("₹1,199.20")).toBeInTheDocument();
    });
  });
});
