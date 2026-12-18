import { runRetentionCleanup } from "./analytics";
import { sendDailySummaryReport } from "./telegram";
import { getIstDateString } from "./tracking";
import type { Env } from "./types";

/**
 * Computes the UTC ISO boundaries for a given IST calendar date (YYYY-MM-DD).
 * IST is UTC+05:30.
 */
function getIstDayUtcRange(istDate: string): { startUtcIso: string; endUtcIso: string } {
  const startMs = new Date(`${istDate}T00:00:00+05:30`).getTime();
  const endMs = startMs + 86400_000;
  return {
    startUtcIso: new Date(startMs).toISOString(),
    endUtcIso: new Date(endMs).toISOString(),
  };
}

export async function runScheduledDailyReport(env: Env): Promise<void> {
  const istDate = getIstDateString(new Date());

  // Idempotency check: prevent duplicate daily summary for the same IST date
  const alreadySent = await env.DB.prepare(
    "SELECT id, status FROM notification_logs WHERE notification_type = 'daily_summary' AND target_key = ?",
  )
    .bind(istDate)
    .first<{ id: number; status: string }>();

  if (alreadySent && alreadySent.status === "sent") {
    return;
  }

  const { startUtcIso, endUtcIso } = getIstDayUtcRange(istDate);

  const [sessionStats, uniqueRow, contactRow, topPages, topSources, devices] = await Promise.all([
    env.DB.prepare(
      `SELECT
         COUNT(*) as total_sessions,
         SUM(CASE WHEN is_returning = 0 THEN 1 ELSE 0 END) as new_visitors,
         SUM(CASE WHEN is_returning = 1 THEN 1 ELSE 0 END) as returning_sessions,
         COALESCE(SUM(page_views), 0) as total_page_views
       FROM sessions
       WHERE started_at >= ? AND started_at < ?`,
    )
      .bind(startUtcIso, endUtcIso)
      .first<{
        total_sessions: number;
        new_visitors: number | null;
        returning_sessions: number | null;
        total_page_views: number;
      }>(),
    env.DB.prepare(
      "SELECT COUNT(DISTINCT visitor_id) as unique_visitors FROM sessions WHERE started_at >= ? AND started_at < ?",
    )
      .bind(startUtcIso, endUtcIso)
      .first<{ unique_visitors: number }>(),
    env.DB.prepare(
      "SELECT COUNT(*) as contact_submissions FROM contact_leads WHERE submitted_at >= ? AND submitted_at < ?",
    )
      .bind(startUtcIso, endUtcIso)
      .first<{ contact_submissions: number }>(),
    env.DB.prepare(
      `SELECT page_path, COUNT(*) as views
       FROM events
       WHERE event_name IN ('page_view', 'page_navigation')
         AND created_at >= ? AND created_at < ?
       GROUP BY page_path
       ORDER BY views DESC
       LIMIT 5`,
    )
      .bind(startUtcIso, endUtcIso)
      .all<{ page_path: string; views: number }>(),
    env.DB.prepare(
      `SELECT source_category, COUNT(*) as sessions
       FROM sessions
       WHERE started_at >= ? AND started_at < ?
       GROUP BY source_category
       ORDER BY sessions DESC
       LIMIT 5`,
    )
      .bind(startUtcIso, endUtcIso)
      .all<{ source_category: string; sessions: number }>(),
    env.DB.prepare(
      `SELECT COALESCE(device_category, 'Unknown') as device_category, COUNT(*) as sessions
       FROM sessions
       WHERE started_at >= ? AND started_at < ?
       GROUP BY device_category
       ORDER BY sessions DESC`,
    )
      .bind(startUtcIso, endUtcIso)
      .all<{ device_category: string; sessions: number }>(),
  ]);

  const result = await sendDailySummaryReport(env, {
    statDate: istDate,
    totalSessions: sessionStats?.total_sessions || 0,
    uniqueVisitors: uniqueRow?.unique_visitors || 0,
    newVisitors: sessionStats?.new_visitors || 0,
    returningSessions: sessionStats?.returning_sessions || 0,
    totalPageViews: sessionStats?.total_page_views || 0,
    contactSubmissions: contactRow?.contact_submissions || 0,
    topPages: topPages.results || [],
    topSources: topSources.results || [],
    devices: devices.results || [],
  });

  const nowIso = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO notification_logs (notification_type, target_key, status, details, created_at)
     VALUES ('daily_summary', ?, ?, ?, ?)
     ON CONFLICT(notification_type, target_key) DO UPDATE SET
       status = excluded.status,
       details = excluded.details,
       created_at = excluded.created_at`,
  )
    .bind(
      istDate,
      result.ok ? "sent" : result.skipped ? "skipped" : "failed",
      result.error || null,
      nowIso,
    )
    .run();

  // Automated retention cleanup
  const retentionDays = Number(env.RETENTION_DAYS || "90") || 90;
  await runRetentionCleanup(env.DB, retentionDays);
}
