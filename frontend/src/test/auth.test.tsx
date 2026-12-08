import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "@/App";
import { authApi } from "@/api/auth";
import { adminApi } from "@/api/admin";
import { catalogApi } from "@/api/catalog";
import { promotionsApi } from "@/api/promotions";
import { ApiError, setStoredToken } from "@/api/client";
import { AuthProvider } from "@/context/AuthContext";
import { CartProvider } from "@/context/CartContext";
import type { User } from "@/types/api";

function renderApp(initialPath: string) {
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
  email: "customer@example.com",
  full_name: "Aarav Sharma",
  role: "customer",
  is_active: true,
  visit_count: 1,
  created_at: "2026-12-08T10:00:00Z",
};

const adminUser: User = {
  id: "U-2",
  email: "admin@example.com",
  full_name: "Priya Nair",
  role: "admin",
  is_active: true,
  visit_count: 0,
  created_at: "2026-12-08T10:00:00Z",
};

describe("Frontend auth and routing foundation", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    setStoredToken(null);
  });

  it("validates login form and displays API errors", async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, "login").mockRejectedValueOnce(new ApiError("invalid email or password", 401));

    renderApp("/login");

    await user.click(screen.getByRole("button", { name: /sign in/i }));
    expect(screen.getByRole("alert")).toHaveTextContent("Please enter both email and password.");

    await user.type(screen.getByLabelText(/email address/i), "bad@example.com");
    await user.type(screen.getByLabelText(/password/i), "wrongpass");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("invalid email or password");
    });
  });

  it("signs in an admin and redirects to the admin console", async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, "login").mockResolvedValueOnce({
      access_token: "admin-jwt",
      token_type: "bearer",
      expires_in: 86400,
      user: adminUser,
    });
    vi.spyOn(authApi, "me").mockResolvedValue(adminUser);
    vi.spyOn(adminApi, "getHealth").mockResolvedValue({ status: "ok", rule_version: 1 });
    vi.spyOn(adminApi, "listProducts").mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 100,
      total_pages: 0,
    });
    vi.spyOn(adminApi, "listPromotions").mockResolvedValue([]);
    vi.spyOn(adminApi, "listOrders").mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 100,
      total_pages: 0,
    });

    renderApp("/login");

    await user.type(screen.getByLabelText(/email address/i), adminUser.email);
    await user.type(screen.getByLabelText(/password/i), "AdminPassword123!");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Admin Overview/i })).toBeInTheDocument();
    });
  });

  it("validates registration form and registers a customer", async () => {
    const user = userEvent.setup();
    const regSpy = vi.spyOn(authApi, "register").mockResolvedValueOnce({
      access_token: "cust-jwt",
      token_type: "bearer",
      expires_in: 86400,
      user: customerUser,
    });
    vi.spyOn(authApi, "me").mockResolvedValue(customerUser);
    vi.spyOn(catalogApi, "listCategories").mockResolvedValue([]);
    vi.spyOn(catalogApi, "listProducts").mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 8,
      total_pages: 0,
    });
    vi.spyOn(promotionsApi, "getPublishedSnapshot").mockResolvedValue({
      version: 0,
      rules: [],
      created_at: null,
    });

    renderApp("/register");

    await user.type(screen.getByLabelText(/full name/i), "Aarav Sharma");
    await user.type(screen.getByLabelText(/email address/i), "customer@example.com");
    await user.type(screen.getByLabelText(/^password$/i), "short");
    await user.type(screen.getByLabelText(/confirm password/i), "short");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    expect(screen.getByRole("alert")).toHaveTextContent("at least 8 characters");

    await user.clear(screen.getByLabelText(/^password$/i));
    await user.clear(screen.getByLabelText(/confirm password/i));
    await user.type(screen.getByLabelText(/^password$/i), "Password123!");
    await user.type(screen.getByLabelText(/confirm password/i), "Password123!");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => {
      expect(regSpy).toHaveBeenCalledWith({
        full_name: "Aarav Sharma",
        email: "customer@example.com",
        password: "Password123!",
      });
      expect(screen.getByText(/Smart savings on every basket/i)).toBeInTheDocument();
    });
  });

  it("protects admin routes from unauthenticated and customer users", async () => {
    renderApp("/admin");
    expect(screen.getByRole("heading", { name: /Sign in to Aptos PromoX/i })).toBeInTheDocument();

    setStoredToken("cust-jwt");
    vi.spyOn(authApi, "me").mockResolvedValueOnce(customerUser);

    renderApp("/admin");
    await waitFor(() => {
      expect(screen.getByText(/Access Restricted/i)).toBeInTheDocument();
    });
  });
});
