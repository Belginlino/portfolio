import type { Env } from "./types";

function parseDays(raw: string | null, fallback = 30): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(365, Math.round(n));
}

function getCutoffIso(days: number): string {
  return new Date(Date.now() - days * 86400_000).toISOString();
}

export interface IntelligenceInsight {
  id: string;
  title: string;
  summary: string;
  category: "projects" | "traffic" | "retention" | "sources" | "engagement";
  confidence: "Estimate";
}

async function generateRuleBasedInsights(
  db: D1Database,
  days: number,
  totals: {
    totalSessions: number;
    returningSessions: number;
    totalPageViews: number;
    contactSubmissions: number;
  },
): Promise<{ disclaimer: string; items: IntelligenceInsight[] }> {
  const cutoff = getCutoffIso(days);
  const prevCutoff = getCutoffIso(days * 2);

  const [prevSessionsRow, topProjectRow, topPageRow, topSourceRow] = await Promise.all([
    db
      .prepare("SELECT COUNT(*) as count FROM sessions WHERE started_at >= ? AND started_at < ?")
      .bind(prevCutoff, cutoff)
      .first<{ count: number }>(),
    db
      .prepare(
        `SELECT json_extract(metadata_json, '$.project_title') as project_title, COUNT(*) as views
         FROM events
         WHERE event_name = 'project_view' AND created_at >= ? AND metadata_json IS NOT NULL
         GROUP BY project_title
         ORDER BY views DESC
         LIMIT 1`,
      )
      .bind(cutoff)
      .first<{ project_title: string | null; views: number }>(),
    db
      .prepare(
        `SELECT page_path, COUNT(*) as views
         FROM events
         WHERE event_name IN ('page_view', 'page_navigation') AND created_at >= ?
         GROUP BY page_path
         ORDER BY views DESC
         LIMIT 1`,
      )
      .bind(cutoff)
      .first<{ page_path: string; views: number }>(),
    db
      .prepare(
        `SELECT source_category, COUNT(*) as count
         FROM sessions
         WHERE started_at >= ?
         GROUP BY source_category
         ORDER BY count DESC
         LIMIT 1`,
      )
      .bind(cutoff)
      .first<{ source_category: string; count: number }>(),
  ]);

  const items: IntelligenceInsight[] = [];

  // 1. Traffic growth trend
  const prevSessions = prevSessionsRow?.count || 0;
  if (totals.totalSessions === 0) {
    items.push({
      id: "traffic-baseline",
      title: "Awaiting Traffic Baseline",
      summary: `No sessions recorded in the last ${days} days. Once visitors arrive, trend comparisons will appear here.`,
      category: "traffic",
      confidence: "Estimate",
    });
  } else if (prevSessions > 0) {
    const pct = Math.round(((totals.totalSessions - prevSessions) / prevSessions) * 100);
    items.push({
      id: "traffic-growth",
      title: pct >= 0 ? "Positive Traffic Growth Estimate" : "Traffic Volume Shift",
      summary: `Estimated session volume ${pct >= 0 ? "increased" : "decreased"} by ${Math.abs(pct)}% compared to the prior ${days}-day window (${totals.totalSessions} vs ${prevSessions} sessions).`,
      category: "traffic",
      confidence: "Estimate",
    });
  } else {
    items.push({
      id: "traffic-active",
      title: "Active Traffic Window",
      summary: `Recorded ${totals.totalSessions} tracked sessions over the last ${days} days.`,
      category: "traffic",
      confidence: "Estimate",
    });
  }

  // 2. Returning visitor rate
  if (totals.totalSessions > 0) {
    const retPct = Math.round((totals.returningSessions / totals.totalSessions) * 100);
    items.push({
      id: "returning-trend",
      title: "Returning Visitor Signal",
      summary: `Approximately ${retPct}% of sessions (${totals.returningSessions} of ${totals.totalSessions}) came from returning browsers, suggesting repeat portfolio interest.`,
      category: "retention",
      confidence: "Estimate",
    });
  }

  // 3. Most popular project
  if (topProjectRow?.project_title) {
    items.push({
      id: "top-project",
      title: "Top Portfolio Project Interest",
      summary: `"${topProjectRow.project_title}" is the most inspected project (${topProjectRow.views} detail views in the last ${days} days).`,
      category: "projects",
      confidence: "Estimate",
    });
  }

  // 4. Most visited page
  if (topPageRow?.page_path) {
    items.push({
      id: "top-page",
      title: "Most Visited Route",
      summary: `Path "${topPageRow.page_path}" received the highest engagement (${topPageRow.views} page views).`,
      category: "engagement",
      confidence: "Estimate",
    });
  }

  // 5. Top traffic source & conversion signal
  if (topSourceRow?.source_category) {
    const avgPages =
      totals.totalSessions > 0 ? (totals.totalPageViews / totals.totalSessions).toFixed(1) : "0";
    items.push({
      id: "top-source",
      title: "Primary Acquisition Channel",
      summary: `"${topSourceRow.source_category}" drove ${topSourceRow.count} sessions with an estimated average of ${avgPages} page views per session and ${totals.contactSubmissions} voluntary contact submissions.`,
      category: "sources",
      confidence: "Estimate",
    });
  }

  return {
    disclaimer:
      "Rule-based behavioural estimates derived from anonymous session aggregates. They do not represent confirmed visitor identities or intentions.",
    items,
  };
}

export async function handleAdminOverview(url: URL, db: D1Database) {
  const days = parseDays(url.searchParams.get("days"), 30);
  const cutoff = getCutoffIso(days);

  const [sessionStats, uniqueRow, contactRow, dailySeries, deviceBreakdown] = await Promise.all([
    db
      .prepare(
        `SELECT
           COUNT(*) as total_sessions,
           SUM(CASE WHEN is_returning = 0 THEN 1 ELSE 0 END) as new_sessions,
           SUM(CASE WHEN is_returning = 1 THEN 1 ELSE 0 END) as returning_sessions,
           COALESCE(SUM(page_views), 0) as total_page_views,
           COALESCE(AVG(duration_seconds), 0) as avg_duration_seconds
         FROM sessions
         WHERE started_at >= ?`,
      )
      .bind(cutoff)
      .first<{
        total_sessions: number;
        new_sessions: number | null;
        returning_sessions: number | null;
        total_page_views: number;
        avg_duration_seconds: number;
      }>(),
    db
      .prepare(
        "SELECT COUNT(DISTINCT visitor_id) as unique_visitors FROM sessions WHERE started_at >= ?",
      )
      .bind(cutoff)
      .first<{ unique_visitors: number }>(),
    db
      .prepare("SELECT COUNT(*) as contact_submissions FROM contact_leads WHERE submitted_at >= ?")
      .bind(cutoff)
      .first<{ contact_submissions: number }>(),
    db
      .prepare(
        `SELECT stat_date, total_sessions, unique_visitors, new_visitors, returning_sessions, total_page_views, contact_submissions
         FROM daily_stats
         ORDER BY stat_date DESC
         LIMIT ?`,
      )
      .bind(days)
      .all(),
    db
      .prepare(
        `SELECT COALESCE(device_category, 'Unknown') as device, COUNT(*) as count
         FROM sessions
         WHERE started_at >= ?
         GROUP BY device_category
         ORDER BY count DESC`,
      )
      .bind(cutoff)
      .all(),
  ]);

  const totalSessions = sessionStats?.total_sessions || 0;
  const newVisitors = sessionStats?.new_sessions || 0;
  const returningSessions = sessionStats?.returning_sessions || 0;
  const totalPageViews = sessionStats?.total_page_views || 0;
  const contactSubmissions = contactRow?.contact_submissions || 0;

  const intelligence = await generateRuleBasedInsights(db, days, {
    totalSessions,
    returningSessions,
    totalPageViews,
    contactSubmissions,
  });

  return {
    days,
    kpis: {
      totalSessions,
      uniqueVisitors: uniqueRow?.unique_visitors || 0,
      newVisitors,
      returningSessions,
      totalPageViews,
      contactSubmissions,
      avgDurationSeconds: Math.round(sessionStats?.avg_duration_seconds || 0),
    },
    dailySeries: (dailySeries.results || []).reverse(),
    devices: deviceBreakdown.results || [],
    intelligence,
  };
}

export async function handleAdminVisitors(url: URL, db: D1Database) {
  const days = parseDays(url.searchParams.get("days"), 30);
  const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
  const limit = Math.min(50, Math.max(5, Number(url.searchParams.get("limit")) || 20));
  const offset = (page - 1) * limit;
  const search = (url.searchParams.get("search") || "").trim();
  const type = url.searchParams.get("type") || "all";
  const cutoff = getCutoffIso(days);

  const conditions: string[] = ["last_seen >= ?"];
  const bindings: unknown[] = [cutoff];

  if (type === "new") {
    conditions.push("total_sessions = 1");
  } else if (type === "returning") {
    conditions.push("total_sessions > 1");
  }

  if (search) {
    conditions.push(
      "(visitor_id LIKE ? OR country LIKE ? OR browser LIKE ? OR last_source LIKE ?)",
    );
    const like = `%${search}%`;
    bindings.push(like, like, like, like);
  }

  const whereClause = conditions.join(" AND ");

  const [countRow, rows] = await Promise.all([
    db
      .prepare(`SELECT COUNT(*) as total FROM visitors WHERE ${whereClause}`)
      .bind(...bindings)
      .first<{ total: number }>(),
    db
      .prepare(
        `SELECT visitor_id, first_seen, last_seen, total_sessions, total_page_views,
                country, region, device_category, browser, os, last_source, last_landing_page
         FROM visitors
         WHERE ${whereClause}
         ORDER BY last_seen DESC
         LIMIT ? OFFSET ?`,
      )
      .bind(...bindings, limit, offset)
      .all(),
  ]);

  return {
    page,
    limit,
    total: countRow?.total || 0,
    visitors: rows.results || [],
  };
}

export async function handleAdminSessions(url: URL, db: D1Database) {
  const days = parseDays(url.searchParams.get("days"), 30);
  const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
  const limit = Math.min(50, Math.max(5, Number(url.searchParams.get("limit")) || 20));
  const offset = (page - 1) * limit;
  const search = (url.searchParams.get("search") || "").trim();
  const cutoff = getCutoffIso(days);

  const conditions: string[] = ["started_at >= ?"];
  const bindings: unknown[] = [cutoff];

  if (search) {
    conditions.push(
      "(session_id LIKE ? OR visitor_id LIKE ? OR landing_page LIKE ? OR source_category LIKE ? OR country LIKE ?)",
    );
    const like = `%${search}%`;
    bindings.push(like, like, like, like, like);
  }

  const whereClause = conditions.join(" AND ");

  const [countRow, rows] = await Promise.all([
    db
      .prepare(`SELECT COUNT(*) as total FROM sessions WHERE ${whereClause}`)
      .bind(...bindings)
      .first<{ total: number }>(),
    db
      .prepare(
        `SELECT session_id, visitor_id, started_at, last_activity_at, ended_at, is_returning,
                landing_page, exit_page, source_category, device_category, browser, os,
                country, region, page_views, duration_seconds
         FROM sessions
         WHERE ${whereClause}
         ORDER BY started_at DESC
         LIMIT ? OFFSET ?`,
      )
      .bind(...bindings, limit, offset)
      .all(),
  ]);

  return {
    page,
    limit,
    total: countRow?.total || 0,
    sessions: rows.results || [],
  };
}

export async function handleAdminPages(url: URL, db: D1Database) {
  const days = parseDays(url.searchParams.get("days"), 30);
  const cutoff = getCutoffIso(days);

  const [topPages, topProjects] = await Promise.all([
    db
      .prepare(
        `SELECT page_path, COUNT(*) as views, COUNT(DISTINCT visitor_id) as unique_visitors
         FROM events
         WHERE event_name IN ('page_view', 'page_navigation') AND created_at >= ?
         GROUP BY page_path
         ORDER BY views DESC
         LIMIT 25`,
      )
      .bind(cutoff)
      .all(),
    db
      .prepare(
        `SELECT
           COALESCE(json_extract(metadata_json, '$.project_id'), page_path) as project_id,
           COALESCE(json_extract(metadata_json, '$.project_title'), 'Unknown Project') as project_title,
           COUNT(*) as views,
           COUNT(DISTINCT visitor_id) as unique_visitors
         FROM events
         WHERE event_name = 'project_view' AND created_at >= ?
         GROUP BY project_id, project_title
         ORDER BY views DESC
         LIMIT 20`,
      )
      .bind(cutoff)
      .all(),
  ]);

  return {
    days,
    pages: topPages.results || [],
    projects: topProjects.results || [],
  };
}

export async function handleAdminSources(url: URL, db: D1Database) {
  const days = parseDays(url.searchParams.get("days"), 30);
  const cutoff = getCutoffIso(days);

  const [sources, campaigns, locations] = await Promise.all([
    db
      .prepare(
        `SELECT source_category, COUNT(*) as sessions, COUNT(DISTINCT visitor_id) as unique_visitors
         FROM sessions
         WHERE started_at >= ?
         GROUP BY source_category
         ORDER BY sessions DESC
         LIMIT 25`,
      )
      .bind(cutoff)
      .all(),
    db
      .prepare(
        `SELECT utm_source, utm_medium, utm_campaign, COUNT(*) as sessions
         FROM sessions
         WHERE started_at >= ? AND (utm_source IS NOT NULL OR utm_campaign IS NOT NULL)
         GROUP BY utm_source, utm_medium, utm_campaign
         ORDER BY sessions DESC
         LIMIT 20`,
      )
      .bind(cutoff)
      .all(),
    db
      .prepare(
        `SELECT COALESCE(country, 'Unknown') as country, COALESCE(region, 'Unknown') as region, COUNT(*) as sessions
         FROM sessions
         WHERE started_at >= ?
         GROUP BY country, region
         ORDER BY sessions DESC
         LIMIT 25`,
      )
      .bind(cutoff)
      .all(),
  ]);

  return {
    days,
    sources: sources.results || [],
    campaigns: campaigns.results || [],
    locations: locations.results || [],
  };
}

export async function handleAdminReports(url: URL, db: D1Database) {
  const days = parseDays(url.searchParams.get("days"), 30);
  const cutoff = getCutoffIso(days);

  const [dailyReports, notifications, leads] = await Promise.all([
    db
      .prepare(
        `SELECT stat_date, total_sessions, unique_visitors, new_visitors, returning_sessions,
                total_page_views, contact_submissions, updated_at
         FROM daily_stats
         ORDER BY stat_date DESC
         LIMIT ?`,
      )
      .bind(days)
      .all(),
    db
      .prepare(
        `SELECT id, notification_type, target_key, status, details, created_at
         FROM notification_logs
         WHERE created_at >= ?
         ORDER BY created_at DESC
         LIMIT 50`,
      )
      .bind(cutoff)
      .all(),
    db
      .prepare(
        `SELECT id, visitor_id, session_id, page_path, source_category, metadata_json, submitted_at
         FROM contact_leads
         WHERE submitted_at >= ?
         ORDER BY submitted_at DESC
         LIMIT 50`,
      )
      .bind(cutoff)
      .all(),
  ]);

  return {
    days,
    dailyReports: dailyReports.results || [],
    notifications: notifications.results || [],
    leads: leads.results || [],
  };
}

export async function runRetentionCleanup(db: D1Database, retentionDays: number) {
  const safeDays = Math.max(7, Math.min(3650, retentionDays));
  const cutoffIso = getCutoffIso(safeDays);
  const oldWindowSec = Math.floor(Date.now() / 1000) - 3600;

  const [evRes, sessRes, visRes, rlRes] = await db.batch([
    db.prepare("DELETE FROM events WHERE created_at < ?").bind(cutoffIso),
    db.prepare("DELETE FROM sessions WHERE last_activity_at < ?").bind(cutoffIso),
    db.prepare("DELETE FROM visitors WHERE last_seen < ?").bind(cutoffIso),
    db.prepare("DELETE FROM rate_limits WHERE window_start < ?").bind(oldWindowSec),
  ]);

  return {
    retentionDays: safeDays,
    cutoffIso,
    deleted: {
      events: evRes.meta.changes || 0,
      sessions: sessRes.meta.changes || 0,
      visitors: visRes.meta.changes || 0,
      rateLimits: rlRes.meta.changes || 0,
    },
  };
}

export async function deleteVisitorById(db: D1Database, visitorId: string) {
  const res = await db.prepare("DELETE FROM visitors WHERE visitor_id = ?").bind(visitorId).run();

  return {
    visitorId,
    deleted: (res.meta.changes || 0) > 0,
  };
}
