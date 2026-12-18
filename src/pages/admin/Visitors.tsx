import { useEffect, useState } from "react";
import { Search, Trash2 } from "lucide-react";
import { AdminApiError, adminFetch, type VisitorRow } from "./api";

interface Props {
  days: number;
  refreshTick: number;
  onAuthError: (status: number, message: string) => void;
}

interface VisitorsResponse {
  page: number;
  limit: number;
  total: number;
  visitors: VisitorRow[];
}

export default function Visitors({ days, refreshTick, onAuthError }: Props) {
  const [data, setData] = useState<VisitorsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState<"all" | "new" | "returning">("all");
  const [localTick, setLocalTick] = useState(0);

  useEffect(() => {
    setPage(1);
  }, [days, search, filterType]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    const params = new URLSearchParams({
      days: String(days),
      page: String(page),
      limit: "15",
      type: filterType,
      search,
    });

    adminFetch<VisitorsResponse>(`/api/admin/visitors?${params.toString()}`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof AdminApiError && (err.status === 401 || err.status === 503)) {
          onAuthError(err.status, err.message);
          return;
        }
        setError(err instanceof Error ? err.message : "Failed to load visitors");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [days, page, search, filterType, refreshTick, localTick, onAuthError]);

  const handleDeleteVisitor = async (visitorId: string) => {
    try {
      await adminFetch(`/api/admin/visitor/${encodeURIComponent(visitorId)}`, {
        method: "DELETE",
      });
      setLocalTick((t) => t + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete visitor");
    }
  };

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737373]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ID, country, browser, source..."
            className="w-full rounded-xl border border-white/10 bg-[#141414] py-2 pl-9 pr-3 text-xs text-white placeholder-[#737373] outline-none focus:border-[#FF6A1A]"
          />
        </div>

        <div className="flex items-center gap-2">
          {(["all", "new", "returning"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setFilterType(t)}
              className={`rounded-xl px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                filterType === t
                  ? "bg-[#FF6A1A] text-white"
                  : "border border-white/10 bg-[#141414] text-[#9A9A9A] hover:text-white"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-300">
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-white/10 bg-[#141414]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-white/10 font-mono text-[11px] uppercase text-[#9A9A9A]">
            <tr>
              <th className="px-4 py-3">Visitor ID</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Location</th>
              <th className="px-4 py-3">Device / Browser</th>
              <th className="px-4 py-3">Source</th>
              <th className="px-4 py-3">Sessions / Views</th>
              <th className="px-4 py-3">Last Seen</th>
              <th className="px-4 py-3 text-right">Privacy</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {loading ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-[#9A9A9A]">
                  Loading visitors...
                </td>
              </tr>
            ) : !data || data.visitors.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-[#9A9A9A]">
                  No visitors found for the selected filter.
                </td>
              </tr>
            ) : (
              data.visitors.map((v) => (
                <tr key={v.visitor_id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3 font-mono text-white">{v.visitor_id}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] ${
                        v.total_sessions > 1
                          ? "bg-sky-500/10 text-sky-400"
                          : "bg-emerald-500/10 text-emerald-400"
                      }`}
                    >
                      {v.total_sessions > 1 ? "Returning" : "New"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-[#A3A3A3]">
                    {v.region && v.region !== "Unknown" ? `${v.region}, ` : ""}
                    {v.country || "Unknown"}
                  </td>
                  <td className="px-4 py-3 text-[#A3A3A3]">
                    {v.device_category || "Unknown"} · {v.browser || "Unknown"} ({v.os || "Unknown"}
                    )
                  </td>
                  <td className="px-4 py-3 text-[#A3A3A3]">{v.last_source || "Direct"}</td>
                  <td className="px-4 py-3 font-mono text-white">
                    {v.total_sessions} / {v.total_page_views}
                  </td>
                  <td className="px-4 py-3 text-[#9A9A9A]">
                    {new Date(v.last_seen).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleDeleteVisitor(v.visitor_id)}
                      title="Delete anonymous visitor record"
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1 text-[11px] text-[#9A9A9A] transition-colors hover:border-red-500/40 hover:text-red-400"
                    >
                      <Trash2 className="h-3 w-3" />
                      Delete
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {data && data.total > data.limit && (
        <div className="flex items-center justify-between text-xs text-[#9A9A9A]">
          <span>
            Page {data.page} of {totalPages} ({data.total} visitors)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-xl border border-white/10 bg-[#141414] px-3 py-1.5 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-xl border border-white/10 bg-[#141414] px-3 py-1.5 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
