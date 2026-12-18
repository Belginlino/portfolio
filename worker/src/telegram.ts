import type { Env } from "./types";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function formatIstTimestamp(dateInput?: string | Date): string {
  const date = dateInput ? new Date(dateInput) : new Date();
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
    hour12: true,
  }).format(date);
}

export async function sendTelegramMessage(
  env: Env,
  htmlText: string,
): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
    return { ok: false, skipped: true, error: "Telegram credentials not configured" };
  }

  const endpoint = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: env.TELEGRAM_CHAT_ID,
        text: htmlText,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "Unknown Telegram error");
      return { ok: false, error: `HTTP ${response.status}: ${errText}` };
    }

    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Network error" };
  }
}

export interface SessionAlertDetails {
  sessionId: string;
  isReturning: boolean;
  startedAt: string;
  deviceCategory: string;
  browser: string;
  os: string;
  country: string;
  region: string;
  landingPage: string;
  sourceCategory: string;
}

export async function sendNewSessionAlert(
  env: Env,
  db: D1Database,
  details: SessionAlertDetails,
): Promise<void> {
  // Idempotency guard: ensure only one notification per session
  const existing = await db
    .prepare(
      "SELECT id FROM notification_logs WHERE notification_type = 'session_alert' AND target_key = ?",
    )
    .bind(details.sessionId)
    .first<{ id: number }>();

  if (existing) return;

  const visitorBadge = details.isReturning ? "Returning Visitor" : "New Visitor";
  const locationStr =
    details.country && details.country !== "Unknown"
      ? details.region && details.region !== "Unknown"
        ? `${details.region}, ${details.country}`
        : details.country
      : "Unavailable";

  const message = [
    `<b>BELGIN Portfolio — ${escapeHtml(visitorBadge)}</b>`,
    ``,
    `<b>Time (IST):</b> ${escapeHtml(formatIstTimestamp(details.startedAt))}`,
    `<b>Device:</b> ${escapeHtml(details.deviceCategory)}`,
    `<b>Browser / OS:</b> ${escapeHtml(details.browser)} · ${escapeHtml(details.os)}`,
    `<b>Approx. Location:</b> ${escapeHtml(locationStr)}`,
    `<b>Landing Page:</b> <code>${escapeHtml(details.landingPage)}</code>`,
    `<b>Traffic Source:</b> ${escapeHtml(details.sourceCategory)}`,
  ].join("\n");

  const result = await sendTelegramMessage(env, message);
  const nowIso = new Date().toISOString();

  try {
    await db
      .prepare(
        "INSERT OR IGNORE INTO notification_logs (notification_type, target_key, status, details, created_at) VALUES ('session_alert', ?, ?, ?, ?)",
      )
      .bind(
        details.sessionId,
        result.ok ? "sent" : result.skipped ? "skipped" : "failed",
        result.error || null,
        nowIso,
      )
      .run();

    if (result.ok) {
      await db
        .prepare("UPDATE sessions SET telegram_notified = 1 WHERE session_id = ?")
        .bind(details.sessionId)
        .run();
    }
  } catch {
    // Non-fatal logging error
  }
}

export interface DailySummaryPayload {
  statDate: string;
  totalSessions: number;
  uniqueVisitors: number;
  newVisitors: number;
  returningSessions: number;
  totalPageViews: number;
  contactSubmissions: number;
  topPages: Array<{ page_path: string; views: number }>;
  topSources: Array<{ source_category: string; sessions: number }>;
  devices: Array<{ device_category: string; sessions: number }>;
}

export async function sendDailySummaryReport(
  env: Env,
  summary: DailySummaryPayload,
): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  if (summary.totalSessions === 0 && summary.totalPageViews === 0) {
    const emptyMsg = [
      `<b>BELGIN Portfolio — Daily Summary (${escapeHtml(summary.statDate)})</b>`,
      ``,
      `No tracked visitor sessions recorded today.`,
      `<b>Total Sessions:</b> 0`,
      `<b>Page Views:</b> 0`,
      `<b>Contact Submissions:</b> ${summary.contactSubmissions}`,
      ``,
      `<i>9:00 PM IST Automated Report</i>`,
    ].join("\n");
    return sendTelegramMessage(env, emptyMsg);
  }

  const pagesLines =
    summary.topPages.length > 0
      ? summary.topPages
          .map((p, i) => `  ${i + 1}. <code>${escapeHtml(p.page_path)}</code> (${p.views})`)
          .join("\n")
      : "  None";

  const sourceLines =
    summary.topSources.length > 0
      ? summary.topSources
          .map((s) => `  • ${escapeHtml(s.source_category)}: ${s.sessions}`)
          .join("\n")
      : "  None";

  const deviceLines =
    summary.devices.length > 0
      ? summary.devices
          .map((d) => `  • ${escapeHtml(d.device_category || "Unknown")}: ${d.sessions}`)
          .join("\n")
      : "  None";

  const message = [
    `<b>BELGIN Portfolio — Daily Summary (${escapeHtml(summary.statDate)})</b>`,
    ``,
    `<b>Total Sessions:</b> ${summary.totalSessions}`,
    `<b>Unique Visitors:</b> ${summary.uniqueVisitors}`,
    `<b>New Visitors:</b> ${summary.newVisitors}`,
    `<b>Returning Sessions:</b> ${summary.returningSessions}`,
    `<b>Total Page Views:</b> ${summary.totalPageViews}`,
    `<b>Contact Leads:</b> ${summary.contactSubmissions}`,
    ``,
    `<b>Most Visited Pages:</b>`,
    pagesLines,
    ``,
    `<b>Traffic Sources:</b>`,
    sourceLines,
    ``,
    `<b>Device Distribution:</b>`,
    deviceLines,
    ``,
    `<i>9:00 PM IST Automated Report</i>`,
  ].join("\n");

  return sendTelegramMessage(env, message);
}
