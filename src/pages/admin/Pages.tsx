import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AdminApiError, adminFetch } from "./api";

interface Props {
  days: number;
  refreshTick: number;
  onAuthError: (status: number, message: string) => void;
}

interface PagesResponse {
  days: number;
  pages: Array<{ page_path: string; views: number; unique_visitors: number }>;
  projects: Array<{
    project_id: string;
    project_title: string;
    views: number;
    unique_visitors: number;
  }>;
}

export default function Pages({ days, refreshTick, onAuthError }: Props) {
  const [data, setData] = useState<PagesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    adminFetch<PagesResponse>(`/api/admin/pages?days=${days}`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof AdminApiError && (err.status === 401 || err.status === 503)) {
          onAuthError(err.status, err.message);
          return;
        }
        setError(err instanceof Error ? err.message : "Failed to load page analytics");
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
      {/* Top Pages */}
      <div className="rounded-2xl border border-white/10 bg-[#141414] p-5">
        <h2 className="font-display text-sm font-bold uppercase tracking-wider text-white">
          Most Visited Pages &amp; Sections
        </h2>
        {data.pages.length === 0 ? (
          <p className="mt-6 text-xs text-[#9A9A9A]">No page views recorded yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 font-mono text-[11px] uppercase text-[#9A9A9A]">
                <tr>
                  <th className="py-2.5">Path</th>
                  <th className="py-2.5 text-right">Views</th>
                  <th className="py-2.5 text-right">Unique</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {data.pages.map((p) => (
                  <tr key={p.page_path}>
                    <td className="py-2.5 font-mono text-white">{p.page_path}</td>
                    <td className="py-2.5 text-right font-mono text-[#FF6A1A]">{p.views}</td>
                    <td className="py-2.5 text-right font-mono text-[#A3A3A3]">
                      {p.unique_visitors}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Top Projects */}
      <div className="rounded-2xl border border-white/10 bg-[#141414] p-5">
        <h2 className="font-display text-sm font-bold uppercase tracking-wider text-white">
          Project Detail Views
        </h2>
        {data.projects.length === 0 ? (
          <p className="mt-6 text-xs text-[#9A9A9A]">No project modal views recorded yet.</p>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.projects.slice(0, 6)} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis type="number" stroke="#737373" fontSize={11} allowDecimals={false} />
                  <YAxis
                    type="category"
                    dataKey="project_title"
                    width={130}
                    stroke="#A3A3A3"
                    fontSize={11}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#141414",
                      border: "1px solid rgba(255,255,255,0.1)",
                      borderRadius: "12px",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="views" name="Views" fill="#FF6A1A" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
