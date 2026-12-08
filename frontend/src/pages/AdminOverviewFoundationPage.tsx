import { Link } from "react-router-dom";
import { BarChart3, FolderTree, Package, Receipt, Tag, Users } from "lucide-react";
import { useAuth } from "@/context/AuthContext";

const modules = [
  { to: "/admin/products", title: "Products", desc: "Manage SKU catalog, INR pricing, and stock.", icon: Package },
  { to: "/admin/categories", title: "Categories", desc: "Organize product taxonomy and slugs.", icon: FolderTree },
  { to: "/admin/promotions", title: "Promotions", desc: "Configure & publish P3 rule versions.", icon: Tag },
  { to: "/admin/orders", title: "Orders", desc: "Track fulfillments, cancellations, and returns.", icon: Receipt },
  { to: "/admin/customers", title: "Customers", desc: "Inspect customer accounts and visit counts.", icon: Users },
  { to: "/admin/analytics", title: "Analytics", desc: "Revenue, savings, and promo insights.", icon: BarChart3 },
];

export function AdminOverviewFoundationPage() {
  const { user } = useAuth();

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-xl font-bold text-navy-900">Admin Console Overview</h1>
        <p className="mt-1 text-sm text-slate-600">
          Signed in as <span className="font-semibold text-navy-900">{user?.full_name}</span> (
          {user?.email}). Select a workspace module below.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {modules.map(({ to, title, desc, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            className="group rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-brand-500 hover:shadow-md"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 transition group-hover:bg-brand-600 group-hover:text-white">
              <Icon className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-base font-semibold text-navy-900">{title}</h2>
            <p className="mt-1 text-sm text-slate-600">{desc}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
