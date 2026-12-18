import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { AdminApiError, adminFetch, type SessionRow } from "./api";

interface Props {
  days: number;
  refreshTick: number;
  onAuthError: (status: number, message: string) => void;
}

interface SessionsResponse {
  page: number;
  limit: number;
  total: number;
  sessions: SessionRow[];
}

export default function Sessions({ days, refreshTick, onAuthError }: Props) {
  const [data, setData] = useState<SessionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");

  useEffect(() => {
    setPage(1);
  }, [days, search]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    const params = new URLSearchParams({
      days: String(days),
      page: String(page),
      limit: "15",
      search,
    });

    adminFetch<SessionsResponse>(`/api/admin/sessions?${params.toString()}`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof AdminApiError && (err.status === 401 || err.status === 503)) {
          onAuthError(err.status, err.message);
          return;
        }
        setError(err instanceof Error ? err.message : "Failed to load sessions");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [days, page, search, refreshTick, onAuthError]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <div className="space-y-4">
      <div className="relative w-full sm:max-w-xs">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737373]" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search session, landing page, source..."
          className="w-full rounded-xl border border-white/10 bg-[#141414] py-2 pl-9 pr-3 text-xs text-white placeholder-[#737373] outline-none focus:border-[#FF6A1A]"
        />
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
              <th className="px-4 py-3">Session ID</th>
              <th className="px-4 py-3">Landing → Exit</th>
              <th className="px-4 py-3">Source</th>
              <th className="px-4 py-3">Location</th>
              <th className="px-4 py-3">Views / Duration</th>
              <th className="px-4 py-3">Started</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {loading ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-[#9A9A9A]">
                  Loading sessions...
                </td>
              </tr>
            ) : !data || data.sessions.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-[#9A9A9A]">
                  No sessions recorded in this period.
                </td>
              </tr>
            ) : (
              data.sessions.map((s) => (
                <tr key={s.session_id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3">
                    <div className="font-mono text-white">{s.session_id}</div>
                    <div className="font-mono text-[10px] text-[#737373]">
                      {s.is_returning ? "Returning" : "New"} · {s.device_category} · {s.browser}
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono text-[#E0E0E0]">
                    {s.landing_page} → {s.exit_page || s.landing_page}
                  </td>
                  <td className="px-4 py-3 text-[#A3A3A3]">{s.source_category}</td>
                  <td className="px-4 py-3 text-[#A3A3A3]">
                    {s.region && s.region !== "Unknown" ? `${s.region}, ` : ""}
                    {s.country || "Unknown"}
                  </td>
                  <td className="px-4 py-3 font-mono text-white">
                    {s.page_views} views · {s.duration_seconds}s
                  </td>
                  <td className="px-4 py-3 text-[#9A9A9A]">
                    {new Date(s.started_at).toLocaleString()}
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
            Page {data.page} of {totalPages} ({data.total} sessions)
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
