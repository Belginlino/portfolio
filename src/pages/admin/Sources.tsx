import { useEffect, useState } from "react";
import { AdminApiError, adminFetch } from "./api";

interface Props {
  days: number;
  refreshTick: number;
  onAuthError: (status: number, message: string) => void;
}

interface SourcesResponse {
  days: number;
  sources: Array<{ source_category: string; sessions: number; unique_visitors: number }>;
  campaigns: Array<{
    utm_source: string | null;
    utm_medium: string | null;
    utm_campaign: string | null;
    sessions: number;
  }>;
  locations: Array<{ country: string; region: string; sessions: number }>;
}

export default function Sources({ days, refreshTick, onAuthError }: Props) {
  const [data, setData] = useState<SourcesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    adminFetch<SourcesResponse>(`/api/admin/sources?days=${days}`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof AdminApiError && (err.status === 401 || err.status === 503)) {
          onAuthError(err.status, err.message);
          return;
        }
        setError(err instanceof Error ? err.message : "Failed to load traffic sources");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [days, refreshTick, onAuthError]);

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
    <div className="grid gap-6 lg:grid-cols-2">
      {/* Traffic Sources */}
      <div className="rounded-2xl border border-white/10 bg-[#141414] p-5">
        <h2 className="font-display text-sm font-bold uppercase tracking-wider text-white">
          Traffic Sources
        </h2>
        {data.sources.length === 0 ? (
          <p className="mt-6 text-xs text-[#9A9A9A]">No source data yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 font-mono text-[11px] uppercase text-[#9A9A9A]">
                <tr>
                  <th className="py-2.5">Source</th>
                  <th className="py-2.5 text-right">Sessions</th>
                  <th className="py-2.5 text-right">Unique</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {data.sources.map((s) => (
                  <tr key={s.source_category}>
                    <td className="py-2.5 text-white">{s.source_category}</td>
                    <td className="py-2.5 text-right font-mono text-[#FF6A1A]">{s.sessions}</td>
                    <td className="py-2.5 text-right font-mono text-[#A3A3A3]">
                      {s.unique_visitors}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Approximate Locations */}
      <div className="rounded-2xl border border-white/10 bg-[#141414] p-5">
        <h2 className="font-display text-sm font-bold uppercase tracking-wider text-white">
          Approximate Locations (Cloudflare Edge)
        </h2>
        {data.locations.length === 0 ? (
          <p className="mt-6 text-xs text-[#9A9A9A]">No location data yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 font-mono text-[11px] uppercase text-[#9A9A9A]">
                <tr>
                  <th className="py-2.5">Country / Region</th>
                  <th className="py-2.5 text-right">Sessions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {data.locations.map((loc, idx) => (
                  <tr key={`${loc.country}-${loc.region}-${idx}`}>
                    <td className="py-2.5 text-white">
                      {loc.region !== "Unknown" ? `${loc.region}, ` : ""}
                      {loc.country}
                    </td>
                    <td className="py-2.5 text-right font-mono text-[#FF6A1A]">{loc.sessions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* UTM Campaigns */}
      <div className="rounded-2xl border border-white/10 bg-[#141414] p-5 lg:col-span-2">
        <h2 className="font-display text-sm font-bold uppercase tracking-wider text-white">
          UTM Campaigns
        </h2>
        {data.campaigns.length === 0 ? (
          <p className="mt-4 text-xs text-[#9A9A9A]">
            No UTM campaign parameters recorded in this period.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 font-mono text-[11px] uppercase text-[#9A9A9A]">
                <tr>
                  <th className="py-2.5">utm_source</th>
                  <th className="py-2.5">utm_medium</th>
                  <th className="py-2.5">utm_campaign</th>
                  <th className="py-2.5 text-right">Sessions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {data.campaigns.map((c, idx) => (
                  <tr key={idx}>
                    <td className="py-2.5 font-mono text-white">{c.utm_source || "-"}</td>
                    <td className="py-2.5 font-mono text-[#A3A3A3]">{c.utm_medium || "-"}</td>
                    <td className="py-2.5 font-mono text-[#A3A3A3]">{c.utm_campaign || "-"}</td>
                    <td className="py-2.5 text-right font-mono text-[#FF6A1A]">{c.sessions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
