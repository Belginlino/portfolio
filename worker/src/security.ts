import type {
  AdminAuthResult,
  AllowedEventName,
  Env,
  TrackEventInput,
  TrackPayload,
} from "./types";

const ALLOWED_EVENTS = new Set<AllowedEventName>([
  "session_start",
  "page_view",
  "page_navigation",
  "section_view",
  "project_view",
  "resume_download",
  "outbound_click",
  "contact_submit",
  "session_end",
]);

const ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
const MAX_PAYLOAD_BYTES = 16 * 1024;
const MAX_EVENTS_PER_BATCH = 20;

export function getAllowedOrigins(env: Env): string[] {
  const raw = env.ALLOWED_ORIGINS || "https://belginlino.in,https://www.belginlino.in";
  return raw
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
}

export function extractRequestOrigin(request: Request): string | null {
  const origin = request.headers.get("Origin");
  if (origin) return origin;
  const referer = request.headers.get("Referer");
  if (referer) {
    try {
      return new URL(referer).origin;
    } catch {
      return null;
    }
  }
  return null;
}

export function isOriginAllowed(request: Request, env: Env): boolean {
  const allowed = getAllowedOrigins(env);
  const reqOrigin = extractRequestOrigin(request);
  if (!reqOrigin) {
    // Allow direct curl/health or same-origin without Origin header only for non-browser health checks;
    // for tracking, require valid Origin/Referer unless explicitly localhost dev.
    return false;
  }
  return allowed.includes(reqOrigin);
}

export function buildCorsHeaders(request: Request, env: Env): Record<string, string> {
  const allowed = getAllowedOrigins(env);
  const origin = request.headers.get("Origin");
  const allowOrigin =
    origin && allowed.includes(origin) ? origin : allowed[0] || "https://belginlino.in";

  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, Cf-Access-Jwt-Assertion",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

export function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Privacy-preserving D1 rate limiter: hashes the transient IP with SHA-256
 * so raw IP addresses are never stored in D1.
 */
export async function checkRateLimit(
  db: D1Database,
  request: Request,
  bucket: string,
  maxRequests: number,
  windowSeconds: number,
): Promise<{ allowed: boolean; remaining: number }> {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const nowSec = Math.floor(Date.now() / 1000);
  const windowStart = nowSec - (nowSec % windowSeconds);
  const keyHash = await sha256Hex(`${bucket}:${ip}:${windowStart}`);

  try {
    const existing = await db
      .prepare("SELECT request_count FROM rate_limits WHERE key_hash = ?")
      .bind(keyHash)
      .first<{ request_count: number }>();

    if (!existing) {
      await db
        .prepare("INSERT INTO rate_limits (key_hash, window_start, request_count) VALUES (?, ?, 1)")
        .bind(keyHash, windowStart)
        .run();
      return { allowed: true, remaining: maxRequests - 1 };
    }

    if (existing.request_count >= maxRequests) {
      return { allowed: false, remaining: 0 };
    }

    await db
      .prepare("UPDATE rate_limits SET request_count = request_count + 1 WHERE key_hash = ?")
      .bind(keyHash)
      .run();

    return { allowed: true, remaining: Math.max(0, maxRequests - existing.request_count - 1) };
  } catch {
    // Fail open on transient rate-limit table error to avoid dropping valid traffic
    return { allowed: true, remaining: 1 };
  }
}

function sanitizeStr(val: unknown, maxLen: number): string | undefined {
  if (typeof val !== "string") return undefined;
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

export async function parseAndValidateTrackPayload(
  request: Request,
): Promise<{ ok: true; payload: TrackPayload } | { ok: false; error: string }> {
  const contentLength = Number(request.headers.get("Content-Length") || "0");
  if (contentLength > MAX_PAYLOAD_BYTES) {
    return { ok: false, error: "Payload exceeds maximum allowed size" };
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return { ok: false, error: "Unable to read request body" };
  }

  if (rawText.length > MAX_PAYLOAD_BYTES) {
    return { ok: false, error: "Payload exceeds maximum allowed size" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: "Invalid JSON payload" };
  }

  if (!parsed || typeof parsed !== "object") {
    return { ok: false, error: "Payload must be a JSON object" };
  }

  const obj = parsed as Record<string, unknown>;
  const visitorId = sanitizeStr(obj.visitor_id, 64);
  const sessionId = sanitizeStr(obj.session_id, 64);

  if (!visitorId || !ID_REGEX.test(visitorId)) {
    return { ok: false, error: "Invalid visitor_id" };
  }
  if (!sessionId || !ID_REGEX.test(sessionId)) {
    return { ok: false, error: "Invalid session_id" };
  }

  const rawDevice = sanitizeStr(obj.device_category, 20);
  const deviceCategory =
    rawDevice === "Desktop" || rawDevice === "Mobile" || rawDevice === "Tablet"
      ? rawDevice
      : "Unknown";

  const browser = sanitizeStr(obj.browser, 40) || "Unknown";
  const os = sanitizeStr(obj.os, 40) || "Unknown";

  if (!Array.isArray(obj.events) || obj.events.length === 0) {
    return { ok: false, error: "events array is required" };
  }
  if (obj.events.length > MAX_EVENTS_PER_BATCH) {
    return { ok: false, error: `Maximum ${MAX_EVENTS_PER_BATCH} events per batch` };
  }

  const cleanEvents: TrackEventInput[] = [];
  for (const item of obj.events) {
    if (!item || typeof item !== "object") {
      return { ok: false, error: "Invalid event item" };
    }
    const ev = item as Record<string, unknown>;
    const eventName = ev.event_name as AllowedEventName;
    if (!ALLOWED_EVENTS.has(eventName)) {
      return { ok: false, error: `Unsupported event_name: ${String(ev.event_name)}` };
    }

    const pagePath = sanitizeStr(ev.page_path, 255) || "/";
    if (!pagePath.startsWith("/")) {
      return { ok: false, error: "page_path must start with /" };
    }

    let cleanMeta: Record<string, string | number | boolean> | undefined;
    if (ev.metadata && typeof ev.metadata === "object" && !Array.isArray(ev.metadata)) {
      cleanMeta = {};
      const entries = Object.entries(ev.metadata as Record<string, unknown>).slice(0, 10);
      for (const [k, v] of entries) {
        const key = sanitizeStr(k, 40);
        if (!key) continue;
        // Never accept sensitive field names
        const lowerKey = key.toLowerCase();
        if (
          lowerKey.includes("password") ||
          lowerKey.includes("token") ||
          lowerKey.includes("secret")
        ) {
          continue;
        }
        if (typeof v === "string") {
          cleanMeta[key] = v.slice(0, 160);
        } else if (typeof v === "number" && Number.isFinite(v)) {
          cleanMeta[key] = v;
        } else if (typeof v === "boolean") {
          cleanMeta[key] = v;
        }
      }
    }

    const durationSeconds =
      typeof ev.duration_seconds === "number" && Number.isFinite(ev.duration_seconds)
        ? Math.max(0, Math.min(86400, Math.round(ev.duration_seconds)))
        : undefined;

    cleanEvents.push({
      event_name: eventName,
      page_path: pagePath,
      page_url: sanitizeStr(ev.page_url, 500),
      referrer: sanitizeStr(ev.referrer, 500),
      utm_source: sanitizeStr(ev.utm_source, 100),
      utm_medium: sanitizeStr(ev.utm_medium, 100),
      utm_campaign: sanitizeStr(ev.utm_campaign, 120),
      timestamp: sanitizeStr(ev.timestamp, 40),
      duration_seconds: durationSeconds,
      metadata: cleanMeta,
    });
  }

  return {
    ok: true,
    payload: {
      visitor_id: visitorId,
      session_id: sessionId,
      device_category: deviceCategory,
      browser,
      os,
      events: cleanEvents,
    },
  };
}

function timingSafeEqual(a: string, b: string): boolean {
  const aBytes = new TextEncoder().encode(a);
  const bBytes = new TextEncoder().encode(b);
  if (aBytes.length !== bBytes.length) return false;
  let diff = 0;
  for (let i = 0; i < aBytes.length; i++) {
    diff |= aBytes[i] ^ bBytes[i];
  }
  return diff === 0;
}

function base64UrlToUint8Array(base64Url: string): Uint8Array {
  const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
  const pad = base64.length % 4 === 0 ? "" : "=".repeat(4 - (base64.length % 4));
  const binary = atob(base64 + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

interface JwkCacheEntry {
  keys: JsonWebKey[];
  fetchedAt: number;
}

const jwksCache = new Map<string, JwkCacheEntry>();

async function verifyCloudflareAccessJwt(
  jwt: string,
  teamDomain: string,
  expectedAud: string,
): Promise<string | null> {
  const parts = jwt.split(".");
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, sigB64] = parts;
  let header: { kid?: string; alg?: string };
  let payload: { aud?: string | string[]; exp?: number; email?: string; sub?: string };

  try {
    header = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(headerB64)));
    payload = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(payloadB64)));
  } catch {
    return null;
  }

  if (header.alg !== "RS256" || !header.kid) return null;
  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp < nowSec) return null;

  const audList = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audList.includes(expectedAud)) return null;

  const certsUrl = `https://${teamDomain}.cloudflareaccess.com/cdn-cgi/access/certs`;
  const cached = jwksCache.get(certsUrl);
  let keys: JsonWebKey[] = [];

  if (cached && Date.now() - cached.fetchedAt < 3600_000) {
    keys = cached.keys;
  } else {
    const resp = await fetch(certsUrl);
    if (!resp.ok) return null;
    const data = (await resp.json()) as { keys?: JsonWebKey[] };
    if (!data.keys || !Array.isArray(data.keys)) return null;
    keys = data.keys;
    jwksCache.set(certsUrl, { keys, fetchedAt: Date.now() });
  }

  const matchingKey = keys.find((k) => (k as { kid?: string }).kid === header.kid);
  if (!matchingKey) return null;

  const cryptoKey = await crypto.subtle.importKey(
    "jwk",
    matchingKey,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );

  const signedBytes = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const sigBytes = base64UrlToUint8Array(sigB64);

  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", cryptoKey, sigBytes, signedBytes);
  if (!valid) return null;

  return payload.email || payload.sub || "cloudflare-access-user";
}

function getCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

export async function verifyAdminAuth(request: Request, env: Env): Promise<AdminAuthResult> {
  const hasAccessConfig = Boolean(env.CF_ACCESS_TEAM_DOMAIN && env.CF_ACCESS_AUD);
  const hasApiKeyConfig = Boolean(env.ADMIN_API_KEY && env.ADMIN_API_KEY.length >= 16);

  if (!hasAccessConfig && !hasApiKeyConfig) {
    return {
      authorized: false,
      status: 503,
      error:
        "Admin authentication is not configured. Set Cloudflare Access or ADMIN_API_KEY secret.",
    };
  }

  if (hasAccessConfig) {
    const jwt =
      request.headers.get("Cf-Access-Jwt-Assertion") ||
      getCookieValue(request.headers.get("Cookie"), "CF_Authorization");

    if (jwt) {
      const subject = await verifyCloudflareAccessJwt(
        jwt,
        env.CF_ACCESS_TEAM_DOMAIN!,
        env.CF_ACCESS_AUD!,
      );
      if (subject) {
        return { authorized: true, method: "cloudflare_access", subject };
      }
    }
  }

  if (hasApiKeyConfig) {
    const authHeader = request.headers.get("Authorization");
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.slice(7).trim();
      if (token && timingSafeEqual(token, env.ADMIN_API_KEY!)) {
        return { authorized: true, method: "bearer_key", subject: "admin-key" };
      }
    }
  }

  return {
    authorized: false,
    status: 401,
    error: "Unauthorized: valid Cloudflare Access session or Admin API key required.",
  };
}
