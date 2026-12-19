export type AnalyticsEventName =
  | "session_start"
  | "page_view"
  | "page_navigation"
  | "section_view"
  | "project_view"
  | "resume_download"
  | "outbound_click"
  | "contact_submit"
  | "session_end";

export interface AnalyticsEvent {
  event_name: AnalyticsEventName;
  page_path: string;
  page_url?: string;
  referrer?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  timestamp: string;
  duration_seconds?: number;
  metadata?: Record<string, string | number | boolean>;
}
