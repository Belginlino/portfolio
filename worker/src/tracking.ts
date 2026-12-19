import { sendNewSessionAlert, sendSessionActivityUpdate } from "./telegram";
import type { Env, TrackEventInput, TrackPayload } from "./types";

export function getIstDateString(dateInput: Date = new Date()): string {
  // Format YYYY-MM-DD in Asia/Kolkata
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(dateInput);

  const year = parts.find((p) => p.type === "year")?.value || "1970";
  const month = parts.find((p) => p.type === "month")?.value || "01";
  const day = parts.find((p) => p.type === "day")?.value || "01";
  return `${year}-${month}-${day}`;
}

export function classifyTrafficSource(
  referrer?: string,
  utmSource?: string,
  utmMedium?: string,
): string {
  if (utmSource) {
    const src = utmSource.toLowerCase();
    if (
      src.includes("linkedin") ||
      src.includes("github") ||
      src.includes("twitter") ||
      src.includes("instagram")
    ) {
      return `Social (${utmSource})`;
    }
    if (utmMedium) {
      return `Campaign (${utmSource} / ${utmMedium})`;
    }
    return `Campaign (${utmSource})`;
  }

  if (!referrer) return "Direct";

  try {
    const host = new URL(referrer).hostname.toLowerCase();
    if (!host || host.includes("belginlino.in") || host === "localhost" || host === "127.0.0.1") {
      return "Direct";
    }
    if (
      host.includes("google.") ||
      host.includes("bing.com") ||
      host.includes("duckduckgo.com") ||
      host.includes("yahoo.com") ||
      host.includes("baidu.com") ||
      host.includes("yandex.")
    ) {
      return "Organic Search";
    }
    if (
      host.includes("linkedin.com") ||
      host.includes("lnkd.in") ||
      host.includes("github.com") ||
      host.includes("twitter.com") ||
      host.includes("t.co") ||
      host.includes("x.com") ||
      host.includes("instagram.com") ||
      host.includes("facebook.com") ||
      host.includes("youtube.com") ||
      host.includes("reddit.com")
    ) {
      return "Social";
    }
    return `Referral (${host})`;
  } catch {
    return "Referral";
  }
}

export async function processTrackBatch(
  payload: TrackPayload,
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<{ acceptedEvents: number; isNewSession: boolean }> {
  const cf = (request as Request & { cf?: { country?: string; region?: string } }).cf;
  const country = cf?.country || "Unknown";
  const region = cf?.region || "Unknown";
  const nowIso = new Date().toISOString();
  const istDate = getIstDateString();

  const firstEvent = payload.events[0];
  const landingPage = firstEvent.page_path || "/";
  const referrer = firstEvent.referrer || "";
  const sourceCategory = classifyTrafficSource(
    referrer,
    firstEvent.utm_source,
    firstEvent.utm_medium,
  );

  // Check visitor & session existence in parallel
  const [existingVisitor, existingSession] = await Promise.all([
    env.DB.prepare("SELECT visitor_id, total_sessions FROM visitors WHERE visitor_id = ?")
      .bind(payload.visitor_id)
      .first<{ visitor_id: string; total_sessions: number }>(),
    env.DB.prepare("SELECT session_id, started_at, page_views FROM sessions WHERE session_id = ?")
      .bind(payload.session_id)
      .first<{ session_id: string; started_at: string; page_views: number }>(),
  ]);

  const isNewVisitor = !existingVisitor;
  const isNewSession = !existingSession;
  const isReturning = !isNewVisitor;

  let pageViewIncrement = 0;
  let contactIncrement = 0;
  let latestExitPage = landingPage;
  let sessionEnded = false;
  let explicitDuration: number | null = null;

  for (const ev of payload.events) {
    if (ev.event_name === "page_view" || ev.event_name === "page_navigation") {
      pageViewIncrement += 1;
      latestExitPage = ev.page_path;
    } else if (ev.event_name === "contact_submit") {
      contactIncrement += 1;
    } else if (ev.event_name === "session_end") {
      sessionEnded = true;
      latestExitPage = ev.page_path;
      if (typeof ev.duration_seconds === "number") {
        explicitDuration = ev.duration_seconds;
      }
    }
  }

  const statements: D1PreparedStatement[] = [];

  // 1. Upsert visitor
  if (isNewVisitor) {
    statements.push(
      env.DB.prepare(
        `INSERT INTO visitors (
          visitor_id, first_seen, last_seen, total_sessions, total_page_views,
          country, region, device_category, browser, os, last_source, last_landing_page
        ) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        payload.visitor_id,
        nowIso,
        nowIso,
        pageViewIncrement,
        country,
        region,
        payload.device_category,
        payload.browser,
        payload.os,
        sourceCategory,
        landingPage,
      ),
    );
  } else {
    statements.push(
      env.DB.prepare(
        `UPDATE visitors
         SET last_seen = ?,
             total_sessions = total_sessions + ?,
             total_page_views = total_page_views + ?,
             country = COALESCE(NULLIF(?, 'Unknown'), country),
             region = COALESCE(NULLIF(?, 'Unknown'), region),
             device_category = ?,
             browser = ?,
             os = ?,
             last_source = COALESCE(NULLIF(?, ''), last_source)
         WHERE visitor_id = ?`,
      ).bind(
        nowIso,
        isNewSession ? 1 : 0,
        pageViewIncrement,
        country,
        region,
        payload.device_category,
        payload.browser,
        payload.os,
        isNewSession ? sourceCategory : "",
        payload.visitor_id,
      ),
    );
  }

  // 2. Upsert session
  if (isNewSession) {
    statements.push(
      env.DB.prepare(
        `INSERT INTO sessions (
          session_id, visitor_id, started_at, last_activity_at, ended_at, is_returning,
          landing_page, exit_page, referrer, utm_source, utm_medium, utm_campaign,
          source_category, device_category, browser, os, country, region,
          page_views, duration_seconds, telegram_notified
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      ).bind(
        payload.session_id,
        payload.visitor_id,
        nowIso,
        nowIso,
        sessionEnded ? nowIso : null,
        isReturning ? 1 : 0,
        landingPage,
        latestExitPage,
        referrer || null,
        firstEvent.utm_source || null,
        firstEvent.utm_medium || null,
        firstEvent.utm_campaign || null,
        sourceCategory,
        payload.device_category,
        payload.browser,
        payload.os,
        country,
        region,
        pageViewIncrement,
        explicitDuration ?? 0,
      ),
    );
  } else {
    const computedDuration =
      explicitDuration !== null
        ? explicitDuration
        : Math.max(
            0,
            Math.round((Date.now() - new Date(existingSession.started_at).getTime()) / 1000),
          );

    statements.push(
      env.DB.prepare(
        `UPDATE sessions
         SET last_activity_at = ?,
             ended_at = COALESCE(?, ended_at),
             exit_page = ?,
             page_views = page_views + ?,
             duration_seconds = MAX(duration_seconds, ?)
         WHERE session_id = ?`,
      ).bind(
        nowIso,
        sessionEnded ? nowIso : null,
        latestExitPage,
        pageViewIncrement,
        computedDuration,
        payload.session_id,
      ),
    );
  }

  // 3. Insert events (batched)
  for (const ev of payload.events) {
    const createdAt = ev.timestamp || nowIso;
    const metaJson = ev.metadata ? JSON.stringify(ev.metadata) : null;
    statements.push(
      env.DB.prepare(
        `INSERT INTO events (
          visitor_id, session_id, event_name, page_path, page_url, referrer, metadata_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        payload.visitor_id,
        payload.session_id,
        ev.event_name,
        ev.page_path,
        ev.page_url || null,
        ev.referrer || null,
        metaJson,
        createdAt,
      ),
    );

    if (ev.event_name === "contact_submit") {
      statements.push(
        env.DB.prepare(
          `INSERT INTO contact_leads (
            visitor_id, session_id, page_path, source_category, metadata_json, submitted_at
          ) VALUES (?, ?, ?, ?, ?, ?)`,
        ).bind(
          payload.visitor_id,
          payload.session_id,
          ev.page_path,
          sourceCategory,
          metaJson,
          createdAt,
        ),
      );
    }
  }

  // 4. Upsert daily_stats aggregate (minimizes admin read queries)
  statements.push(
    env.DB.prepare(
      `INSERT INTO daily_stats (
        stat_date, total_sessions, unique_visitors, new_visitors, returning_sessions,
        total_page_views, contact_submissions, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(stat_date) DO UPDATE SET
        total_sessions = total_sessions + excluded.total_sessions,
        unique_visitors = unique_visitors + excluded.unique_visitors,
        new_visitors = new_visitors + excluded.new_visitors,
        returning_sessions = returning_sessions + excluded.returning_sessions,
        total_page_views = total_page_views + excluded.total_page_views,
        contact_submissions = contact_submissions + excluded.contact_submissions,
        updated_at = excluded.updated_at`,
    ).bind(
      istDate,
      isNewSession ? 1 : 0,
      isNewVisitor ? 1 : isNewSession ? 0 : 0,
      isNewVisitor ? 1 : 0,
      isNewSession && isReturning ? 1 : 0,
      pageViewIncrement,
      contactIncrement,
      nowIso,
    ),
  );

  await env.DB.batch(statements);

  // 5. Async Telegram alert on new session + continuous live activity updates
  ctx.waitUntil(
    (async () => {
      if (isNewSession) {
        await sendNewSessionAlert(env, env.DB, {
          sessionId: payload.session_id,
          isReturning,
          startedAt: nowIso,
          deviceCategory: payload.device_category,
          browser: payload.browser,
          os: payload.os,
          country,
          region,
          landingPage,
          sourceCategory,
        });
      }
      await sendSessionActivityUpdate(env, env.DB, payload.session_id, payload.events);
    })(),
  );

  return {
    acceptedEvents: payload.events.length,
    isNewSession,
  };
}
