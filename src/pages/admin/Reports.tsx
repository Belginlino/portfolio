import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { AdminApiError, adminFetch } from "./api";

interface Props {
  days: number;
  refreshTick: number;
  onAuthError: (status: number, message: string) => void;
}

interface ReportsResponse {
  days: number;
  dailyReports: Array<{
    stat_date: string;
    total_sessions: number;
    unique_visitors: number;
    new_visitors: number;
    returning_sessions: number;
    total_page_views: number;
    contact_submissions: number;
  }>;
  notifications: Array<{
    id: number;
    notification_type: string;
    target_key: string;
    status: string;
    details: string | null;
    created_at: string;
  }>;
  leads: Array<{
    id: number;
    visitor_id: string | null;
    session_id: string | null;
    page_path: string | null;
    source_category: string | null;
    submitted_at: string;
  }>;
}

export default function Reports({ days, refreshTick, onAuthError }: Props) {
  const [data, setData] = useState<ReportsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cleanupMsg, setCleanupMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    adminFetch<ReportsResponse>(`/api/admin/reports?days=${days}`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof AdminApiError && (err.status === 401 || err.status === 503)) {
          onAuthError(err.status, err.message);
          return;
        }
        setError(err instanceof Error ? err.message : "Failed to load reports");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [days, refreshTick, onAuthError]);

  const handleRetentionCleanup = async () => {
    setCleanupMsg(null);
    try {
      const res = await adminFetch<{
        retentionDays: number;
        deleted: { events: number; sessions: number; visitors: number };
      }>("/api/admin/cleanup", { method: "POST" });
      setCleanupMsg(
        `Retention cleanup (${res.retentionDays}d): removed ${res.deleted.events} events, ${res.deleted.sessions} sessions, ${res.deleted.visitors} visitors.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cleanup failed");
    }
  };

  if (loading) {
    return <div className="h-64 animate-pulse rounded-2xl border border-white/10 bg-[#141414]" />;
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-xs text-red-300">
        {error}
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      {/* Retention Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#141414] p-4">
        <div>
          <h2 className="font-display text-sm font-bold text-white">
            Data Retention &amp; Privacy Control
          </h2>
          <p className="text-xs text-[#9A9A9A]">
            Automated cleanup runs daily via Cron; you can also trigger retention pruning manually.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRetentionCleanup}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0A0A0A] px-3.5 py-2 text-xs font-medium text-[#E0E0E0] transition-colors hover:border-[#FF6A1A]/50 hover:text-white"
        >
          <Trash2 className="h-3.5 w-3.5 text-[#FF6A1A]" />
          Run Retention Cleanup
        </button>
      </div>

      {cleanupMsg && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">
          {cleanupMsg}
        </div>
      )}

      {/* Daily Reports Table */}
      <div className="rounded-2xl border border-white/10 bg-[#141414] p-5">
        <h2 className="font-display text-sm font-bold uppercase tracking-wider text-white">
          Daily Summary Aggregates
        </h2>
        {data.dailyReports.length === 0 ? (
          <p className="mt-4 text-xs text-[#9A9A9A]">No daily aggregates recorded yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 font-mono text-[11px] uppercase text-[#9A9A9A]">
                <tr>
                  <th className="py-2.5">Date (IST)</th>
                  <th className="py-2.5 text-right">Sessions</th>
                  <th className="py-2.5 text-right">Unique</th>
                  <th className="py-2.5 text-right">New</th>
                  <th className="py-2.5 text-right">Returning</th>
                  <th className="py-2.5 text-right">Views</th>
                  <th className="py-2.5 text-right">Leads</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {data.dailyReports.map((r) => (
                  <tr key={r.stat_date}>
                    <td className="py-2.5 font-mono text-white">{r.stat_date}</td>
                    <td className="py-2.5 text-right font-mono text-[#FF6A1A]">
                      {r.total_sessions}
                    </td>
                    <td className="py-2.5 text-right font-mono text-[#A3A3A3]">
                      {r.unique_visitors}
                    </td>
                    <td className="py-2.5 text-right font-mono text-[#A3A3A3]">{r.new_visitors}</td>
                    <td className="py-2.5 text-right font-mono text-[#A3A3A3]">
                      {r.returning_sessions}
                    </td>
                    <td className="py-2.5 text-right font-mono text-white">{r.total_page_views}</td>
                    <td className="py-2.5 text-right font-mono text-emerald-400">
                      {r.contact_submissions}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Contact Leads & Telegram Logs */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-[#141414] p-5">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-white">
            Voluntary Contact Form Leads
          </h2>
          {data.leads.length === 0 ? (
            <p className="mt-4 text-xs text-[#9A9A9A]">No contact submissions tracked yet.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 font-mono text-[11px] uppercase text-[#9A9A9A]">
                  <tr>
                    <th className="py-2">Submitted</th>
                    <th className="py-2">Source</th>
                    <th className="py-2">Visitor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {data.leads.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2 text-white">
                        {new Date(l.submitted_at).toLocaleString()}
                      </td>
                      <td className="py-2 text-[#A3A3A3]">{l.source_category || "Direct"}</td>
                      <td className="py-2 font-mono text-[#737373]">{l.visitor_id || "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#141414] p-5">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-white">
            Telegram Notification Logs
          </h2>
          {data.notifications.length === 0 ? (
            <p className="mt-4 text-xs text-[#9A9A9A]">No Telegram notifications logged yet.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 font-mono text-[11px] uppercase text-[#9A9A9A]">
                  <tr>
                    <th className="py-2">Type</th>
                    <th className="py-2">Target</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {data.notifications.map((n) => (
                    <tr key={n.id}>
                      <td className="py-2 font-mono text-white">{n.notification_type}</td>
                      <td className="py-2 font-mono text-[#A3A3A3]">{n.target_key}</td>
                      <td className="py-2">
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[10px] ${
                            n.status === "sent"
                              ? "bg-emerald-500/10 text-emerald-400"
                              : n.status === "skipped"
                                ? "bg-amber-500/10 text-amber-400"
                                : "bg-red-500/10 text-red-400"
                          }`}
                        >
                          {n.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
