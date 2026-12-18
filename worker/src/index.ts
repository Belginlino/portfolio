import {
  deleteVisitorById,
  handleAdminOverview,
  handleAdminPages,
  handleAdminReports,
  handleAdminSessions,
  handleAdminSources,
  handleAdminVisitors,
  runRetentionCleanup,
} from "./analytics";
import { runScheduledDailyReport } from "./scheduled";
import {
  buildCorsHeaders,
  checkRateLimit,
  isOriginAllowed,
  jsonResponse,
  parseAndValidateTrackPayload,
  verifyAdminAuth,
} from "./security";
import { processTrackBatch } from "./tracking";
import type { Env } from "./types";

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const corsHeaders = buildCorsHeaders(request, env);

    // Handle CORS preflight
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    // Public health check
    if (url.pathname === "/api/health" && request.method === "GET") {
      let dbOk = false;
      try {
        await env.DB.prepare("SELECT 1").first();
        dbOk = true;
      } catch {
        dbOk = false;
      }
      return jsonResponse(
        {
          status: dbOk ? "ok" : "degraded",
          service: "belgin-visitor-intelligence",
          database: dbOk ? "connected" : "unavailable",
          timestamp: new Date().toISOString(),
        },
        dbOk ? 200 : 503,
        corsHeaders,
      );
    }

    // Public tracking ingestion endpoint
    if (url.pathname === "/api/track" && request.method === "POST") {
      if (!isOriginAllowed(request, env)) {
        return jsonResponse({ error: "Origin not allowed" }, 403, corsHeaders);
      }

      const rate = await checkRateLimit(env.DB, request, "track", 60, 60);
      if (!rate.allowed) {
        return jsonResponse({ error: "Rate limit exceeded" }, 429, corsHeaders);
      }

      const validation = await parseAndValidateTrackPayload(request);
      if (!validation.ok) {
        return jsonResponse({ error: validation.error }, 400, corsHeaders);
      }

      try {
        const result = await processTrackBatch(validation.payload, request, env, ctx);
        return jsonResponse({ ok: true, ...result }, 202, corsHeaders);
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : "Failed to record analytics" },
          500,
          corsHeaders,
        );
      }
    }

    // Protected Admin API endpoints
    if (url.pathname.startsWith("/api/admin/")) {
      const auth = await verifyAdminAuth(request, env);
      if (!auth.authorized) {
        return jsonResponse({ error: auth.error }, auth.status || 401, corsHeaders);
      }

      const rate = await checkRateLimit(env.DB, request, "admin", 120, 60);
      if (!rate.allowed) {
        return jsonResponse({ error: "Admin rate limit exceeded" }, 429, corsHeaders);
      }

      try {
        if (url.pathname === "/api/admin/overview" && request.method === "GET") {
          return jsonResponse(await handleAdminOverview(url, env.DB), 200, corsHeaders);
        }
        if (url.pathname === "/api/admin/visitors" && request.method === "GET") {
          return jsonResponse(await handleAdminVisitors(url, env.DB), 200, corsHeaders);
        }
        if (url.pathname === "/api/admin/sessions" && request.method === "GET") {
          return jsonResponse(await handleAdminSessions(url, env.DB), 200, corsHeaders);
        }
        if (url.pathname === "/api/admin/pages" && request.method === "GET") {
          return jsonResponse(await handleAdminPages(url, env.DB), 200, corsHeaders);
        }
        if (url.pathname === "/api/admin/sources" && request.method === "GET") {
          return jsonResponse(await handleAdminSources(url, env.DB), 200, corsHeaders);
        }
        if (url.pathname === "/api/admin/reports" && request.method === "GET") {
          return jsonResponse(await handleAdminReports(url, env.DB), 200, corsHeaders);
        }
        if (url.pathname === "/api/admin/cleanup" && request.method === "POST") {
          const daysParam = Number(url.searchParams.get("days") || env.RETENTION_DAYS || "90");
          const result = await runRetentionCleanup(env.DB, daysParam);
          return jsonResponse(result, 200, corsHeaders);
        }
        if (url.pathname.startsWith("/api/admin/visitor/") && request.method === "DELETE") {
          const visitorId = decodeURIComponent(url.pathname.replace("/api/admin/visitor/", ""));
          if (!visitorId || visitorId.length > 64) {
            return jsonResponse({ error: "Invalid visitor_id" }, 400, corsHeaders);
          }
          const result = await deleteVisitorById(env.DB, visitorId);
          return jsonResponse(result, 200, corsHeaders);
        }

        return jsonResponse({ error: "Admin endpoint not found" }, 404, corsHeaders);
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : "Internal admin API error" },
          500,
          corsHeaders,
        );
      }
    }

    return jsonResponse({ error: "Not found" }, 404, corsHeaders);
  },

  async scheduled(
    _controller: ScheduledController,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<void> {
    ctx.waitUntil(runScheduledDailyReport(env));
  },
};
