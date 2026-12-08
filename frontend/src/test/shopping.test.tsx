import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "@/App";
import { authApi } from "@/api/auth";
import { cartApi } from "@/api/cart";
import { setStoredToken } from "@/api/client";
import { ordersApi } from "@/api/orders";
import { AuthProvider } from "@/context/AuthContext";
import { CartProvider } from "@/context/CartContext";
import type { Cart, Order, OrderReturn, User } from "@/types/api";

function renderWithAuth(initialPath: string) {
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

const customerUser: User = {
  id: "U-1",
  email: "aarav@promox.in",
  full_name: "Aarav Sharma",
  role: "customer",
  is_active: true,
  visit_count: 2,
  created_at: "2026-12-08T10:00:00Z",
};

const sampleCart: Cart = {
  quote_id: null,
  rule_version: 4,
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
      unit_price_minor: 200000,
      quantity: 2,
      stock_quantity: 10,
      active: true,
      line_number: 1,
      original_minor: 400000,
      discount_minor: 160000,
      final_minor: 240000,
    },
  ],
  original_total_minor: 400000,
  total_discount_minor: 160000,
  final_total_minor: 240000,
  applied: [
    {
      rule: "SHIRT40",
      name: "40% off shirts",
      promotion_type: "item_percentage",
      units: ["shirt-oxford#1", "shirt-oxford#2"],
      saving: 160000,
    },
  ],
  rejected: [
    {
      rule: "X-BOGO",
      name: "Buy 2 shirts get cap",
      promotion_type: "buy_x_get_y",
      reason: "worse_total",
    },
  ],
  line_allocations: [],
};

const sampleOrder: Order = {
  id: "ORD-1",
  order_number: "APX-20261208-0001",
  user_id: "U-1",
  quote_id: "Q-123456",
  rule_version: 4,
  status: "confirmed",
  original_total_minor: 400000,
  total_discount_minor: 160000,
  final_total_minor: 240000,
  refunded_total_minor: 0,
  applied_promotions: sampleCart.applied,
  rejected_promotions: sampleCart.rejected,
  shipping_address: {
    full_name: "Aarav Sharma",
    phone: "+919876543210",
    line1: "42 MG Road",
    line2: "",
    city: "Bengaluru",
    state: "Karnataka",
    postal_code: "560001",
    country: "IN",
  },
  notes: "",
  cancelled_at: null,
  created_at: "2026-12-08T10:30:00Z",
  updated_at: "2026-12-08T10:30:00Z",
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
      unit_price_minor: 200000,
      original_minor: 400000,
      discount_minor: 160000,
      final_minor: 240000,
      unit_allocations: [],
    },
  ],
  returns: [],
};

describe("Customer Shopping Experience", () => {
  beforeEach(() => {
    localStorage.clear();
    setStoredToken("cust-token");
    vi.restoreAllMocks();
    vi.spyOn(authApi, "me").mockResolvedValue(customerUser);
  });

  it("renders cart with applied & rejected promotions, updates quantity, and locks quote for checkout", async () => {
    const user = userEvent.setup();
    vi.spyOn(cartApi, "getCart").mockResolvedValue(sampleCart);
    const updateSpy = vi.spyOn(cartApi, "updateItem").mockResolvedValue({
      ...sampleCart,
      items: [{ ...sampleCart.items[0], quantity: 3 }],
    });
    const quoteSpy = vi.spyOn(cartApi, "createCartQuote").mockResolvedValue({
      ...sampleCart,
      quote_id: "Q-LOCKED-1",
    });

    renderWithAuth("/cart");

    await waitFor(() => {
      expect(screen.getByText("Classic Oxford Shirt")).toBeInTheDocument();
      expect(screen.getByText("40% off shirts")).toBeInTheDocument();
      expect(screen.getByText("Buy 2 shirts get cap")).toBeInTheDocument();
      expect(screen.getByText("Superseded by higher total savings")).toBeInTheDocument();
      expect(screen.getAllByText("₹2,400.00").length).toBeGreaterThan(0);
    });

    await user.click(screen.getByLabelText(/increase quantity for classic oxford shirt/i));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith("shirt-oxford", 3);
    });

    await user.click(screen.getByRole("button", { name: /proceed to checkout/i }));
    await waitFor(() => {
      expect(quoteSpy).toHaveBeenCalled();
      expect(screen.getByRole("heading", { name: /checkout/i })).toBeInTheDocument();
    });
  });

  it("places order on checkout and shows order confirmation", async () => {
    const user = userEvent.setup();
    vi.spyOn(cartApi, "getCart").mockResolvedValue({ ...sampleCart, quote_id: "Q-LOCKED-1" });
    const checkoutSpy = vi.spyOn(ordersApi, "checkout").mockResolvedValue(sampleOrder);

    renderWithAuth("/checkout");

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /checkout/i })).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText(/phone number/i), "+919876543210");
    await user.type(screen.getByLabelText(/address line 1/i), "42 MG Road");
    await user.type(screen.getByLabelText(/city/i), "Bengaluru");
    await user.type(screen.getByLabelText(/state/i), "Karnataka");
    await user.type(screen.getByLabelText(/pin code/i), "560001");

    await user.click(screen.getByRole("button", { name: /place order/i }));

    await waitFor(() => {
      expect(checkoutSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          quote_id: "Q-LOCKED-1",
          shipping_address: expect.objectContaining({
            full_name: "Aarav Sharma",
            city: "Bengaluru",
            postal_code: "560001",
          }),
        }),
      );
      expect(screen.getByText(/Thank you! Order APX-20261208-0001/i)).toBeInTheDocument();
    });
  });

  it("supports order history, quote replay verification, partial returns, and cancellation", async () => {
    const user = userEvent.setup();
    vi.spyOn(cartApi, "getCart").mockResolvedValue({ ...sampleCart, items: [] });
    vi.spyOn(ordersApi, "listOrders").mockResolvedValue({
      items: [sampleOrder],
      total: 1,
      page: 1,
      page_size: 10,
      total_pages: 1,
    });
    vi.spyOn(ordersApi, "getOrder").mockResolvedValue(sampleOrder);
    const replaySpy = vi.spyOn(ordersApi, "replayQuote").mockResolvedValue({
      quote_id: "Q-123456",
      rule_version: 4,
      original_total: 400000,
      final_total: 240000,
      total_discount: 160000,
    });
    const sampleReturn: OrderReturn = {
      id: "RET-1",
      order_id: "ORD-1",
      user_id: "U-1",
      reason: "Too large",
      items: [{ line_number: 1, sku: "shirt-oxford", quantity: 1, refund_minor: 120000 }],
      refund_minor: 120000,
      created_at: "2026-12-08T11:00:00Z",
    };
    const returnSpy = vi.spyOn(ordersApi, "createReturn").mockResolvedValue(sampleReturn);
    const cancelSpy = vi.spyOn(ordersApi, "cancelOrder").mockResolvedValue({
      ...sampleOrder,
      status: "cancelled",
    });

    renderWithAuth("/orders");

    await waitFor(() => {
      expect(screen.getByText("APX-20261208-0001")).toBeInTheDocument();
    });

    await user.click(screen.getByText("APX-20261208-0001"));

    await waitFor(() => {
      expect(screen.getByText(/Line Items & Quote Allocations/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /verify quote replay/i }));
    await waitFor(() => {
      expect(replaySpy).toHaveBeenCalledWith("Q-123456");
      expect(screen.getByText(/Verified against Rule v4/i)).toBeInTheDocument();
    });

    const qtyInput = screen.getByLabelText(/return quantity for classic oxford shirt/i);
    await user.clear(qtyInput);
    await user.type(qtyInput, "1");
    await user.type(screen.getByLabelText(/return reason/i), "Too large");
    await user.click(screen.getByRole("button", { name: /submit return request/i }));

    await waitFor(() => {
      expect(returnSpy).toHaveBeenCalledWith("ORD-1", {
        reason: "Too large",
        items: [{ line_number: 1, quantity: 1 }],
      });
      expect(screen.getByText(/Refund calculated by P3 quote: ₹1,200.00/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /cancel order/i }));
    await waitFor(() => {
      expect(cancelSpy).toHaveBeenCalledWith("ORD-1");
      expect(screen.getByText(/Order cancelled successfully/i)).toBeInTheDocument();
    });
  });

  it("renders customer profile from /api/auth/me and redemption history", async () => {
    vi.spyOn(cartApi, "getCart").mockResolvedValue({ ...sampleCart, items: [] });
    vi.spyOn(ordersApi, "listRedemptions").mockResolvedValue([
      {
        id: "RED-1",
        promotion_id: "ONCE30",
        branch_id: "ORD-1",
        status: "redeemed",
        created_at: "2026-12-08T10:30:00Z",
        expires_at: "2026-12-08T10:45:00Z",
      },
    ]);

    renderWithAuth("/profile");

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Aarav Sharma" })).toBeInTheDocument();
      expect(screen.getByText("aarav@promox.in")).toBeInTheDocument();
      expect(screen.getByText("Next order evaluates Visit #3")).toBeInTheDocument();
      expect(screen.getByText("ONCE30")).toBeInTheDocument();
    });
  });
});
