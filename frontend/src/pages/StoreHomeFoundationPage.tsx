import { Link } from "react-router-dom";
import { ArrowRight, Layers, ShieldCheck, Sparkles } from "lucide-react";
import { useAuth } from "@/context/AuthContext";

export function StoreHomeFoundationPage() {
  const { user } = useAuth();

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <section className="overflow-hidden rounded-3xl bg-navy-900 px-8 py-14 text-white shadow-lg sm:px-14">
        <div className="max-w-2xl">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-600/20 px-3 py-1 text-xs font-semibold text-brand-500">
            <Sparkles className="h-3.5 w-3.5" />
            Aptos PromoX Commerce Platform
          </span>
          <h1 className="mt-5 text-3xl font-bold tracking-tight sm:text-4xl">
            Every basket priced to the exact best total.
          </h1>
          <p className="mt-4 text-base text-slate-300">
            Powered by the deterministic P3 branch-and-bound promotion optimizer with transparent
            INR savings, line-level allocations, and instant quote verification.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              to="/products"
              className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700"
            >
              Explore Catalog
              <ArrowRight className="h-4 w-4" />
            </Link>
            {!user && (
              <Link
                to="/login"
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/10"
              >
                Sign in
              </Link>
            )}
          </div>
        </div>
      </section>

      <section className="mt-10 grid gap-6 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <Layers className="h-6 w-6 text-brand-600" />
          <h2 className="mt-4 text-base font-semibold text-navy-900">Best-Price Optimization</h2>
          <p className="mt-1.5 text-sm text-slate-600">
            Automatically resolves overlapping item, category, bundle, BOGO, and order threshold
            offers in integer paise.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <ShieldCheck className="h-6 w-6 text-brand-600" />
          <h2 className="mt-4 text-base font-semibold text-navy-900">Verifiable Quotes</h2>
          <p className="mt-1.5 text-sm text-slate-600">
            Every checkout pins an immutable rule snapshot so orders and partial returns stay
            auditable.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <Sparkles className="h-6 w-6 text-brand-600" />
          <h2 className="mt-4 text-base font-semibold text-navy-900">Role-Based Workspaces</h2>
          <p className="mt-1.5 text-sm text-slate-600">
            Unified JWT authentication for customer shopping and admin promotion/catalog operations.
          </p>
        </div>
      </section>
    </div>
  );
}
