export interface Env {
  DB: D1Database;
  ALLOWED_ORIGINS?: string;
  RETENTION_DAYS?: string;
  CF_ACCESS_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  ADMIN_API_KEY?: string;
}

export type AllowedEventName =
  | "session_start"
  | "page_view"
  | "page_navigation"
  | "section_view"
  | "project_view"
  | "resume_download"
  | "outbound_click"
  | "contact_submit"
  | "session_end";

export interface TrackEventInput {
  event_name: AllowedEventName;
  page_path: string;
  page_url?: string;
  referrer?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  timestamp?: string;
  duration_seconds?: number;
  metadata?: Record<string, string | number | boolean>;
}

export interface TrackPayload {
  visitor_id: string;
  session_id: string;
  device_category: "Desktop" | "Mobile" | "Tablet" | "Unknown";
  browser: string;
  os: string;
  events: TrackEventInput[];
}

export interface AdminAuthResult {
  authorized: boolean;
  method?: "cloudflare_access" | "bearer_key";
  subject?: string;
  status?: number;
  error?: string;
}
