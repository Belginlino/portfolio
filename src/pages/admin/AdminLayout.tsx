import { lazy, Suspense, useEffect, useState } from "react";
import {
  Activity,
  ArrowLeft,
  BarChart3,
  FileText,
  Globe,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  RefreshCw,
  ShieldAlert,
  Users,
} from "lucide-react";
import { getStoredAdminKey, setStoredAdminKey } from "./api";

const Dashboard = lazy(() => import("./Dashboard"));
const Visitors = lazy(() => import("./Visitors"));
const Sessions = lazy(() => import("./Sessions"));
const Pages = lazy(() => import("./Pages"));
const Sources = lazy(() => import("./Sources"));
const Reports = lazy(() => import("./Reports"));

export type AdminTab = "overview" | "visitors" | "sessions" | "pages" | "sources" | "reports";

const tabs: Array<{ id: AdminTab; label: string; path: string; icon: typeof LayoutDashboard }> = [
  { id: "overview", label: "Overview", path: "/admin", icon: LayoutDashboard },
  { id: "visitors", label: "Visitors", path: "/admin/visitors", icon: Users },
  { id: "sessions", label: "Sessions", path: "/admin/sessions", icon: Activity },
  { id: "pages", label: "Pages & Projects", path: "/admin/pages", icon: BarChart3 },
  { id: "sources", label: "Sources & Geo", path: "/admin/sources", icon: Globe },
  { id: "reports", label: "Reports & Leads", path: "/admin/reports", icon: FileText },
];

function getTabFromPathname(pathname: string): AdminTab {
  const clean = pathname.replace(/\/+$/, "");
  const found = tabs.find((t) => t.path === clean);
  return found ? found.id : "overview";
}

export default function AdminLayout() {
  const [activeTab, setActiveTab] = useState<AdminTab>(() =>
    getTabFromPathname(window.location.pathname),
  );
  const [days, setDays] = useState<number>(30);
  const [refreshTick, setRefreshTick] = useState<number>(0);
  const [authRequired, setAuthRequired] = useState<{ status: number; message: string } | null>(
    null,
  );
  const [tokenInput, setTokenInput] = useState<string>("");

  useEffect(() => {
    document.title = "Admin Analytics | Belgin Lino";
    const metaRobots = document.querySelector('meta[name="robots"]');
    if (metaRobots) {
      metaRobots.setAttribute("content", "noindex, nofollow");
    }

    const onPopState = () => {
      setActiveTab(getTabFromPathname(window.location.pathname));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const navigateTab = (tab: AdminTab) => {
    const target = tabs.find((t) => t.id === tab);
    if (target && window.location.pathname !== target.path) {
      window.history.pushState({}, "", target.path);
    }
    setActiveTab(tab);
  };

  const handleAuthError = (status: number, message: string) => {
    setAuthRequired({ status, message });
  };

  const handleSaveToken = (e: React.FormEvent) => {
    e.preventDefault();
    setStoredAdminKey(tokenInput);
    setAuthRequired(null);
    setRefreshTick((t) => t + 1);
  };

  const handleClearToken = () => {
    setStoredAdminKey("");
    setTokenInput("");
    setRefreshTick((t) => t + 1);
  };

  const hasStoredKey = Boolean(getStoredAdminKey());

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-[#F5F5F5]">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0A0A0A]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <a
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#141414] px-3 py-1.5 text-xs font-medium text-[#A3A3A3] transition-colors hover:border-[#FF6A1A]/50 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Portfolio
            </a>
            <div>
              <h1 className="font-display text-base font-bold tracking-tight text-white sm:text-lg">
                BELGIN <span className="text-[#FF6A1A]">Intelligence</span>
              </h1>
              <p className="font-mono text-[11px] text-[#9A9A9A]">
                Private Visitor Analytics · Cloudflare D1
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Date range"
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              className="rounded-xl border border-white/10 bg-[#141414] px-3 py-1.5 text-xs font-medium text-white outline-none focus:border-[#FF6A1A]"
            >
              <option value={7}>Last 7 days</option>
              <option value={14}>Last 14 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
            </select>

            <button
              type="button"
              onClick={() => setRefreshTick((t) => t + 1)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#141414] px-3 py-1.5 text-xs font-medium text-[#E0E0E0] transition-colors hover:border-[#FF6A1A]/50 hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>

            {hasStoredKey && (
              <button
                type="button"
                onClick={handleClearToken}
                title="Clear session admin key"
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#141414] px-3 py-1.5 text-xs font-medium text-[#9A9A9A] transition-colors hover:border-red-500/40 hover:text-red-400"
              >
                <LogOut className="h-3.5 w-3.5" />
                Lock
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav
          aria-label="Admin sections"
          className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 pb-2.5 sm:px-6"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => navigateTab(tab.id)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors ${
                  active
                    ? "bg-[#FF6A1A] text-white shadow-[0_0_15px_rgba(255,106,26,0.3)]"
                    : "text-[#9A9A9A] hover:bg-[#141414] hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        {authRequired ? (
          <div className="mx-auto max-w-md rounded-2xl border border-white/10 bg-[#141414] p-6 shadow-xl">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#FF6A1A]/30 bg-[#FF6A1A]/10 text-[#FF6A1A]">
                {authRequired.status === 503 ? (
                  <ShieldAlert className="h-5 w-5" />
                ) : (
                  <Lock className="h-5 w-5" />
                )}
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-white">
                  Admin Authentication Required
                </h2>
                <p className="text-xs text-[#9A9A9A]">{authRequired.message}</p>
              </div>
            </div>

            <p className="mt-4 text-xs leading-relaxed text-[#A3A3A3]">
              In production, protect <code className="text-[#FF6A1A]">/admin</code> and{" "}
              <code className="text-[#FF6A1A]">/api/admin/*</code> with{" "}
              <strong>Cloudflare Access</strong>. For local testing or API-key access, enter your{" "}
              <code className="text-white">ADMIN_API_KEY</code> Worker secret below (stored only in
              this tab&apos;s <code className="text-white">sessionStorage</code>).
            </p>

            <form onSubmit={handleSaveToken} className="mt-4 space-y-3">
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737373]" />
                <input
                  type="password"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="Enter ADMIN_API_KEY"
                  className="w-full rounded-xl border border-white/10 bg-[#0A0A0A] py-2.5 pl-9 pr-3 text-xs text-white placeholder-[#737373] outline-none focus:border-[#FF6A1A]"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-xl bg-[#FF6A1A] py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#FF7B2E]"
              >
                Unlock Dashboard
              </button>
            </form>
          </div>
        ) : (
          <Suspense
            fallback={
              <div className="rounded-2xl border border-white/10 bg-[#141414] p-8 text-center text-xs text-[#9A9A9A]">
                Loading analytics module...
              </div>
            }
          >
            {activeTab === "overview" && (
              <Dashboard days={days} refreshTick={refreshTick} onAuthError={handleAuthError} />
            )}
            {activeTab === "visitors" && (
              <Visitors days={days} refreshTick={refreshTick} onAuthError={handleAuthError} />
            )}
            {activeTab === "sessions" && (
              <Sessions days={days} refreshTick={refreshTick} onAuthError={handleAuthError} />
            )}
            {activeTab === "pages" && (
              <Pages days={days} refreshTick={refreshTick} onAuthError={handleAuthError} />
            )}
            {activeTab === "sources" && (
              <Sources days={days} refreshTick={refreshTick} onAuthError={handleAuthError} />
            )}
            {activeTab === "reports" && (
              <Reports days={days} refreshTick={refreshTick} onAuthError={handleAuthError} />
            )}
          </Suspense>
        )}
      </main>
    </div>
  );
}
