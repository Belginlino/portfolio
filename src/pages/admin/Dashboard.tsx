import { useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  Clock,
  Eye,
  MailCheck,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { AdminApiError, adminFetch, type OverviewResponse } from "./api";

interface Props {
  days: number;
  refreshTick: number;
  onAuthError: (status: number, message: string) => void;
}

const PIE_COLORS = ["#FF6A1A", "#38BDF8", "#10B981", "#A78BFA"];

export default function Dashboard({ days, refreshTick, onAuthError }: Props) {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    adminFetch<OverviewResponse>(`/api/admin/overview?days=${days}`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof AdminApiError && (err.status === 401 || err.status === 503)) {
          onAuthError(err.status, err.message);
          return;
        }
        setError(err instanceof Error ? err.message : "Failed to load overview");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [days, refreshTick, onAuthError]);

  if (loading) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="h-28 animate-pulse rounded-2xl border border-white/10 bg-[#141414]"
          />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-xs text-red-300">
        {error}
      </div>
    );
  }

  if (!data) return null;

  const { kpis, dailySeries, devices, intelligence } = data;
  const kpiCards = [
    { label: "Total Sessions", value: kpis.totalSessions, icon: Activity },
    { label: "Unique Visitors", value: kpis.uniqueVisitors, icon: Users },
    { label: "New Visitors", value: kpis.newVisitors, icon: UserPlus },
    { label: "Returning Sessions", value: kpis.returningSessions, icon: UserCheck },
    { label: "Total Page Views", value: kpis.totalPageViews, icon: Eye },
    { label: "Contact Leads", value: kpis.contactSubmissions, icon: MailCheck },
  ];

  return (
    <div className="space-y-6">
      {/* KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {kpiCards.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="rounded-2xl border border-white/10 bg-[#141414] p-5 transition-colors hover:border-[#FF6A1A]/40"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs uppercase tracking-wider text-[#9A9A9A]">
                  {item.label}
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FF6A1A]/10 text-[#FF6A1A]">
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 font-display text-3xl font-bold text-white">{item.value}</p>
            </div>
          );
        })}
      </div>

      {/* Avg Duration Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#141414] px-5 py-3.5 text-xs">
        <span className="flex items-center gap-2 text-[#9A9A9A]">
          <Clock className="h-4 w-4 text-[#FF6A1A]" />
          Estimated Average Session Duration ({days}d):
        </span>
        <span className="font-mono font-semibold text-white">{kpis.avgDurationSeconds}s</span>
      </div>

      {/* Charts Grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Traffic Trend */}
        <div className="rounded-2xl border border-white/10 bg-[#141414] p-5 lg:col-span-2">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-white">
            Sessions &amp; Page Views Trend
          </h2>
          {dailySeries.length === 0 ? (
            <div className="flex h-64 items-center justify-center text-xs text-[#9A9A9A]">
              No daily traffic recorded in this period yet.
            </div>
          ) : (
            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailySeries}>
                  <defs>
                    <linearGradient id="sessionsGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#FF6A1A" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#FF6A1A" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="stat_date" stroke="#737373" fontSize={11} />
                  <YAxis stroke="#737373" fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#141414",
                      border: "1px solid rgba(255,255,255,0.1)",
                      borderRadius: "12px",
                      fontSize: "12px",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="total_sessions"
                    name="Sessions"
                    stroke="#FF6A1A"
                    fillOpacity={1}
                    fill="url(#sessionsGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="total_page_views"
                    name="Page Views"
                    stroke="#38BDF8"
                    fillOpacity={0.1}
                    fill="#38BDF8"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Device Distribution */}
        <div className="rounded-2xl border border-white/10 bg-[#141414] p-5">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-white">
            Device Distribution
          </h2>
          {devices.length === 0 ? (
            <div className="flex h-64 items-center justify-center text-xs text-[#9A9A9A]">
              No device data yet.
            </div>
          ) : (
            <div className="mt-4">
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={devices}
                      dataKey="count"
                      nameKey="device"
                      innerRadius={45}
                      outerRadius={75}
                      paddingAngle={3}
                    >
                      {devices.map((entry, idx) => (
                        <Cell key={entry.device} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#141414",
                        border: "1px solid rgba(255,255,255,0.1)",
                        borderRadius: "12px",
                        fontSize: "12px",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="mt-2 space-y-1.5 text-xs">
                {devices.map((d, idx) => (
                  <li key={d.device} className="flex items-center justify-between text-[#A3A3A3]">
                    <span className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                      />
                      {d.device}
                    </span>
                    <span className="font-mono text-white">{d.count}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* Rule-Based AI Intelligence (Free Mode) */}
      <div className="rounded-2xl border border-[#FF6A1A]/30 bg-[#141414] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#FF6A1A]" />
            <h2 className="font-display text-sm font-bold uppercase tracking-wider text-white">
              Rule-Based Visitor Intelligence (Free Mode)
            </h2>
          </div>
          <span className="rounded-full border border-[#FF6A1A]/30 bg-[#FF6A1A]/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#FF6A1A]">
            Statistical Estimates
          </span>
        </div>
        <p className="mt-1.5 text-xs text-[#9A9A9A]">{intelligence.disclaimer}</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {intelligence.items.map((item) => (
            <div key={item.id} className="rounded-xl border border-white/10 bg-[#0A0A0A] p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-white">{item.title}</h3>
                <span className="font-mono text-[10px] uppercase text-[#FF6A1A]">
                  {item.confidence}
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#9A9A9A]">{item.summary}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
