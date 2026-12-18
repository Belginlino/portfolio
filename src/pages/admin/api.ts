const ADMIN_KEY_STORAGE = "belgin_admin_session_key";

export function getApiBaseUrl(): string {
  const base = (import.meta.env.VITE_ANALYTICS_API_URL as string | undefined)?.trim() || "";
  return base.replace(/\/+$/, "");
}

export function getStoredAdminKey(): string {
  try {
    return window.sessionStorage.getItem(ADMIN_KEY_STORAGE) || "";
  } catch {
    return "";
  }
}

export function setStoredAdminKey(key: string): void {
  try {
    if (key.trim()) {
      window.sessionStorage.setItem(ADMIN_KEY_STORAGE, key.trim());
    } else {
      window.sessionStorage.removeItem(ADMIN_KEY_STORAGE);
    }
  } catch {
    // Ignore storage errors
  }
}

export class AdminApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function adminFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const base = getApiBaseUrl();
  const key = getStoredAdminKey();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (key) {
    headers["Authorization"] = `Bearer ${key}`;
  }

  const response = await fetch(`${base}${path}`, {
    ...init,
    headers,
    credentials: "include",
  });

  const data = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) {
    throw new AdminApiError(data.error || `Request failed (${response.status})`, response.status);
  }
  return data as T;
}

export interface OverviewResponse {
  days: number;
  kpis: {
    totalSessions: number;
    uniqueVisitors: number;
    newVisitors: number;
    returningSessions: number;
    totalPageViews: number;
    contactSubmissions: number;
    avgDurationSeconds: number;
  };
  dailySeries: Array<{
    stat_date: string;
    total_sessions: number;
    unique_visitors: number;
    new_visitors: number;
    returning_sessions: number;
    total_page_views: number;
    contact_submissions: number;
  }>;
  devices: Array<{ device: string; count: number }>;
  intelligence: {
    disclaimer: string;
    items: Array<{
      id: string;
      title: string;
      summary: string;
      category: string;
      confidence: string;
    }>;
  };
}

export interface VisitorRow {
  visitor_id: string;
  first_seen: string;
  last_seen: string;
  total_sessions: number;
  total_page_views: number;
  country: string | null;
  region: string | null;
  device_category: string | null;
  browser: string | null;
  os: string | null;
  last_source: string | null;
  last_landing_page: string | null;
}

export interface SessionRow {
  session_id: string;
  visitor_id: string;
  started_at: string;
  last_activity_at: string;
  ended_at: string | null;
  is_returning: number;
  landing_page: string;
  exit_page: string | null;
  source_category: string;
  device_category: string | null;
  browser: string | null;
  os: string | null;
  country: string | null;
  region: string | null;
  page_views: number;
  duration_seconds: number;
}
