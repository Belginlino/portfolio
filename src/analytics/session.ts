const VISITOR_ID_KEY = "belgin_visitor_id";
const SESSION_ID_KEY = "belgin_session_id";
const SESSION_START_KEY = "belgin_session_started_at";
const SESSION_LAST_ACTIVE_KEY = "belgin_session_last_active";
const SESSION_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes inactivity timeout

function generateRandomId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
  }
  const rand = Math.random().toString(36).slice(2, 12);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}${rand}`;
}

export function getOrCreateVisitorId(): string {
  if (typeof window === "undefined") return generateRandomId("v");
  try {
    const existing = window.localStorage.getItem(VISITOR_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const created = generateRandomId("v");
    window.localStorage.setItem(VISITOR_ID_KEY, created);
    return created;
  } catch {
    return generateRandomId("v");
  }
}

export interface SessionState {
  sessionId: string;
  isNewSession: boolean;
  startedAt: number;
}

export function getOrCreateSession(): SessionState {
  const now = Date.now();
  if (typeof window === "undefined") {
    return { sessionId: generateRandomId("s"), isNewSession: true, startedAt: now };
  }

  try {
    const existingId = window.sessionStorage.getItem(SESSION_ID_KEY);
    const lastActiveRaw = window.sessionStorage.getItem(SESSION_LAST_ACTIVE_KEY);
    const startedAtRaw = window.sessionStorage.getItem(SESSION_START_KEY);
    const lastActive = lastActiveRaw ? Number(lastActiveRaw) : 0;
    const startedAt = startedAtRaw ? Number(startedAtRaw) : now;

    if (
      existingId &&
      /^[a-zA-Z0-9_-]{8,64}$/.test(existingId) &&
      lastActive > 0 &&
      now - lastActive < SESSION_TIMEOUT_MS
    ) {
      window.sessionStorage.setItem(SESSION_LAST_ACTIVE_KEY, String(now));
      return { sessionId: existingId, isNewSession: false, startedAt };
    }

    const newId = generateRandomId("s");
    window.sessionStorage.setItem(SESSION_ID_KEY, newId);
    window.sessionStorage.setItem(SESSION_START_KEY, String(now));
    window.sessionStorage.setItem(SESSION_LAST_ACTIVE_KEY, String(now));
    return { sessionId: newId, isNewSession: true, startedAt: now };
  } catch {
    return { sessionId: generateRandomId("s"), isNewSession: true, startedAt: now };
  }
}

export function touchSessionActivity(): number {
  const now = Date.now();
  try {
    window.sessionStorage.setItem(SESSION_LAST_ACTIVE_KEY, String(now));
    const startedRaw = window.sessionStorage.getItem(SESSION_START_KEY);
    const started = startedRaw ? Number(startedRaw) : now;
    return Math.max(0, Math.round((now - started) / 1000));
  } catch {
    return 0;
  }
}

export function isSessionExpired(): boolean {
  try {
    const lastActiveRaw = window.sessionStorage.getItem(SESSION_LAST_ACTIVE_KEY);
    if (!lastActiveRaw) return false;
    return Date.now() - Number(lastActiveRaw) >= SESSION_TIMEOUT_MS;
  } catch {
    return false;
  }
}
