import { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  User as UserIcon,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `text-sm font-medium transition-colors ${
    isActive ? "text-brand-600" : "text-slate-600 hover:text-navy-900"
  }`;

export function CustomerLayout() {
  const { user, logout } = useAuth();
  const { itemCount } = useCart();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = () => {
    logout();
    setMobileOpen(false);
    navigate("/");
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      {/* Top SaaS announcement bar */}
      <div className="bg-navy-900 text-xs text-slate-200">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-2 sm:px-6 lg:px-8">
          <span className="flex items-center gap-1.5 font-medium">
            <ShieldCheck className="h-3.5 w-3.5 text-brand-500" />
            Aptos PromoX — Exact Best-Price Engine &amp; INR Checkout
          </span>
          <span className="hidden text-slate-400 sm:inline">
            Automatic promotion optimization on every cart
          </span>
        </div>
      </div>

      {/* Main navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-8">
            <Link to="/" className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600 text-white shadow-sm">
                <ShoppingBag className="h-5 w-5" />
              </div>
              <div>
                <span className="text-base font-bold tracking-tight text-navy-900">
                  Aptos <span className="text-brand-600">PromoX</span>
                </span>
              </div>
            </Link>

            <nav className="hidden items-center gap-6 md:flex">
              <NavLink to="/" end className={navLinkClass}>
                Storefront
              </NavLink>
              <NavLink to="/products" className={navLinkClass}>
                Catalog
              </NavLink>
              <NavLink to="/orders" className={navLinkClass}>
                Orders
              </NavLink>
            </nav>
          </div>

          <div className="hidden items-center gap-3 md:flex">
            {user?.role === "admin" && (
              <Link
                to="/admin"
                className="inline-flex items-center gap-1.5 rounded-lg border border-navy-800/15 bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-navy-800"
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                Admin Console
              </Link>
            )}

            <Link
              to="/cart"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:border-brand-500 hover:text-brand-600"
            >
              <ShoppingCart className="h-4 w-4" />
              <span>Cart</span>
              {itemCount > 0 && (
                <span className="inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-brand-600 px-1.5 py-0.5 text-[11px] font-bold text-white">
                  {itemCount}
                </span>
              )}
            </Link>

            {user ? (
              <div className="flex items-center gap-2">
                <Link
                  to="/profile"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-sm font-medium text-navy-900 transition hover:bg-slate-200"
                >
                  <UserIcon className="h-4 w-4 text-brand-600" />
                  <span className="max-w-[140px] truncate">{user.full_name}</span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Sign out"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm text-slate-600 transition hover:bg-slate-100 hover:text-navy-900"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  to="/login"
                  className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
                >
                  Sign in
                </Link>
                <Link
                  to="/register"
                  className="rounded-lg bg-brand-600 px-3.5 py-1.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700"
                >
                  Create account
                </Link>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex items-center justify-center rounded-lg p-2 text-slate-600 hover:bg-slate-100 md:hidden"
            aria-label="Toggle navigation menu"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {/* Mobile menu */}
        {mobileOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-4 md:hidden">
            <div className="flex flex-col gap-3">
              <NavLink to="/" end onClick={() => setMobileOpen(false)} className={navLinkClass}>
                Storefront
              </NavLink>
              <NavLink to="/products" onClick={() => setMobileOpen(false)} className={navLinkClass}>
                Catalog
              </NavLink>
              <NavLink to="/cart" onClick={() => setMobileOpen(false)} className={navLinkClass}>
                Shopping Cart {itemCount > 0 ? `(${itemCount})` : ""}
              </NavLink>
              <NavLink to="/orders" onClick={() => setMobileOpen(false)} className={navLinkClass}>
                My Orders
              </NavLink>
              {user?.role === "admin" && (
                <NavLink to="/admin" onClick={() => setMobileOpen(false)} className={navLinkClass}>
                  Admin Console
                </NavLink>
              )}
              <div className="mt-2 border-t border-slate-100 pt-3">
                {user ? (
                  <div className="flex items-center justify-between">
                    <Link
                      to="/profile"
                      onClick={() => setMobileOpen(false)}
                      className="text-sm font-medium text-navy-900"
                    >
                      {user.full_name} ({user.role})
                    </Link>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="text-sm font-medium text-red-600"
                    >
                      Sign out
                    </button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <Link
                      to="/login"
                      onClick={() => setMobileOpen(false)}
                      className="flex-1 rounded-lg border border-slate-200 py-2 text-center text-sm font-medium text-slate-700"
                    >
                      Sign in
                    </Link>
                    <Link
                      to="/register"
                      onClick={() => setMobileOpen(false)}
                      className="flex-1 rounded-lg bg-brand-600 py-2 text-center text-sm font-semibold text-white"
                    >
                      Register
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 py-6 text-xs text-slate-500 sm:flex-row sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <Package className="h-4 w-4 text-brand-600" />
            <span>Aptos PromoX Commerce Platform • Powered by P3 Exact Pricing Engine</span>
          </div>
          <span>All prices displayed in INR (₹) from integer paise</span>
        </div>
      </footer>
    </div>
  );
}
