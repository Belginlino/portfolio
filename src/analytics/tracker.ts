import { hasAnalyticsConsent, onConsentChange } from "./consent";
import { getDeviceInfo } from "./device";
import type { AnalyticsEvent, AnalyticsEventName } from "./events";
import {
  getOrCreateSession,
  getOrCreateVisitorId,
  isSessionExpired,
  touchSessionActivity,
} from "./session";

const OFFLINE_QUEUE_KEY = "belgin_analytics_offline_queue";
const FLUSH_INTERVAL_MS = 4000;
const MAX_BATCH_SIZE = 10;

function getTrackEndpoint(): string {
  const base = (import.meta.env.VITE_ANALYTICS_API_URL as string | undefined)?.trim() || "";
  if (!base) return "/api/track";
  return `${base.replace(/\/+$/, "")}/api/track`;
}

function getCurrentPathWithHash(): string {
  if (typeof window === "undefined") return "/";
  const path = window.location.pathname || "/";
  const hash = window.location.hash || "";
  return hash ? `${path}${hash}` : path;
}

function getUtmParams(): { utm_source?: string; utm_medium?: string; utm_campaign?: string } {
  if (typeof window === "undefined") return {};
  try {
    const params = new URLSearchParams(window.location.search);
    return {
      utm_source: params.get("utm_source") || undefined,
      utm_medium: params.get("utm_medium") || undefined,
      utm_campaign: params.get("utm_campaign") || undefined,
    };
  } catch {
    return {};
  }
}

class VisitorTracker {
  private queue: AnalyticsEvent[] = [];
  private flushTimer: number | null = null;
  private initialized = false;
  private lastTrackedPath: string | null = null;
  private inactivityTimer: number | null = null;
  private viewedSections = new Set<string>(["home"]);

  init(): void {
    if (typeof window === "undefined" || this.initialized) return;
    if (window.location.pathname.startsWith("/admin")) return;

    this.initialized = true;
    this.restoreOfflineQueue();

    if (hasAnalyticsConsent()) {
      this.startTrackingSession();
    }

    onConsentChange((status) => {
      if (status === "granted") {
        this.startTrackingSession();
      } else {
        this.queue = [];
        this.clearOfflineQueue();
      }
    });

    // SPA navigation listeners (hashchange + popstate)
    window.addEventListener("hashchange", this.handleNavigation);
    window.addEventListener("popstate", this.handleNavigation);
    window.addEventListener("online", this.handleOnline);
    document.addEventListener("visibilitychange", this.handleVisibilityChange);
    window.addEventListener("pagehide", this.handlePageHide);
    document.addEventListener("click", this.handleGlobalClick);
    this.initSectionObserver();

    this.resetInactivityTimer();
  }

  private initSectionObserver(): void {
    if (typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!hasAnalyticsConsent()) return;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.3) {
            const id = entry.target.getAttribute("id");
            if (id && !this.viewedSections.has(id)) {
              this.viewedSections.add(id);
              this.enqueue("section_view", `/#${id}`, { section_id: id });
            }
          }
        }
      },
      { threshold: [0.3] },
    );

    const attach = () => {
      document.querySelectorAll("main section[id]").forEach((el) => observer.observe(el));
    };

    if (document.readyState === "complete") {
      attach();
    } else {
      window.addEventListener("load", attach, { once: true });
    }
    window.setTimeout(attach, 1000);
  }

  private handleGlobalClick = (e: MouseEvent): void => {
    if (!hasAnalyticsConsent()) return;
    const target = e.target as HTMLElement | null;
    const anchor = target?.closest("a");
    if (!anchor) return;

    const href = anchor.getAttribute("href") || "";
    if (!href) return;

    if (anchor.hasAttribute("download") || href.toLowerCase().includes("resume.pdf")) {
      this.enqueue("resume_download", getCurrentPathWithHash(), { file: "Belgin_Lino_Resume.pdf" });
      return;
    }

    if (href.startsWith("mailto:")) {
      this.enqueue("outbound_click", getCurrentPathWithHash(), {
        label: "Email",
        target: href.replace("mailto:", ""),
      });
      return;
    }

    if (anchor.target === "_blank" && href.startsWith("http")) {
      const label =
        anchor.getAttribute("aria-label") ||
        anchor.textContent?.trim().slice(0, 40) ||
        "External Link";
      this.enqueue("outbound_click", getCurrentPathWithHash(), {
        label,
        target: href.slice(0, 120),
      });
    }
  };

  private startTrackingSession(): void {
    const { isNewSession } = getOrCreateSession();
    const currentPath = getCurrentPathWithHash();

    if (isNewSession) {
      this.enqueue("session_start", currentPath);
    }

    if (this.lastTrackedPath !== currentPath) {
      this.lastTrackedPath = currentPath;
      this.enqueue("page_view", currentPath);
    }
  }

  private handleNavigation = (): void => {
    if (!hasAnalyticsConsent()) return;
    if (window.location.pathname.startsWith("/admin")) return;

    const currentPath = getCurrentPathWithHash();
    if (currentPath === this.lastTrackedPath) return;

    this.lastTrackedPath = currentPath;
    this.resetInactivityTimer();
    this.enqueue("page_navigation", currentPath);
  };

  private handleOnline = (): void => {
    this.restoreOfflineQueue();
    void this.flush();
  };

  private handleVisibilityChange = (): void => {
    if (document.visibilityState === "hidden") {
      this.flushWithBeacon();
    }
  };

  private handlePageHide = (): void => {
    if (hasAnalyticsConsent()) {
      const duration = touchSessionActivity();
      this.enqueue("session_end", getCurrentPathWithHash(), undefined, duration);
    }
    this.flushWithBeacon();
  };

  private resetInactivityTimer(): void {
    if (this.inactivityTimer !== null) {
      window.clearTimeout(this.inactivityTimer);
    }
    this.inactivityTimer = window.setTimeout(
      () => {
        if (hasAnalyticsConsent() && isSessionExpired()) {
          const duration = touchSessionActivity();
          this.enqueue("session_end", getCurrentPathWithHash(), undefined, duration);
          void this.flush();
        }
      },
      30 * 60 * 1000 + 1000,
    );
  }

  trackProjectView(projectId: string, projectTitle: string): void {
    if (!hasAnalyticsConsent()) return;
    this.enqueue("project_view", getCurrentPathWithHash(), {
      project_id: projectId,
      project_title: projectTitle,
    });
  }

  trackContactSubmission(): void {
    if (!hasAnalyticsConsent()) return;
    this.enqueue("contact_submit", getCurrentPathWithHash(), {
      form: "portfolio_contact",
    });
    void this.flush();
  }

  private enqueue(
    eventName: AnalyticsEventName,
    pagePath: string,
    metadata?: Record<string, string | number | boolean>,
    durationSeconds?: number,
  ): void {
    const utm = getUtmParams();
    const event: AnalyticsEvent = {
      event_name: eventName,
      page_path: pagePath,
      page_url: window.location.href,
      referrer: document.referrer || undefined,
      utm_source: utm.utm_source,
      utm_medium: utm.utm_medium,
      utm_campaign: utm.utm_campaign,
      timestamp: new Date().toISOString(),
      duration_seconds: durationSeconds,
      metadata,
    };

    this.queue.push(event);
    touchSessionActivity();

    if (this.queue.length >= MAX_BATCH_SIZE) {
      void this.flush();
    } else if (this.flushTimer === null) {
      this.flushTimer = window.setTimeout(() => {
        this.flushTimer = null;
        void this.flush();
      }, FLUSH_INTERVAL_MS);
    }
  }

  private buildPayload(events: AnalyticsEvent[]) {
    const visitorId = getOrCreateVisitorId();
    const { sessionId } = getOrCreateSession();
    const device = getDeviceInfo();
    return {
      visitor_id: visitorId,
      session_id: sessionId,
      device_category: device.device_category,
      browser: device.browser,
      os: device.os,
      events,
    };
  }

  async flush(): Promise<void> {
    if (this.queue.length === 0 || !hasAnalyticsConsent()) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      this.saveOfflineQueue();
      return;
    }

    const batch = this.queue.splice(0, MAX_BATCH_SIZE);
    const body = JSON.stringify(this.buildPayload(batch));

    try {
      const response = await fetch(getTrackEndpoint(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: true,
      });

      if (!response.ok && response.status >= 500) {
        this.queue.unshift(...batch);
        this.saveOfflineQueue();
      }
    } catch {
      this.queue.unshift(...batch);
      this.saveOfflineQueue();
    }
  }

  private flushWithBeacon(): void {
    if (this.queue.length === 0 || !hasAnalyticsConsent()) return;
    const batch = this.queue.splice(0, MAX_BATCH_SIZE);
    const body = JSON.stringify(this.buildPayload(batch));

    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      const blob = new Blob([body], { type: "application/json" });
      const sent = navigator.sendBeacon(getTrackEndpoint(), blob);
      if (!sent) {
        this.queue.unshift(...batch);
        this.saveOfflineQueue();
      }
    } else {
      void this.flush();
    }
  }

  private saveOfflineQueue(): void {
    try {
      const trimmed = this.queue.slice(0, 20);
      window.sessionStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(trimmed));
    } catch {
      // Ignore storage errors
    }
  }

  private restoreOfflineQueue(): void {
    try {
      const raw = window.sessionStorage.getItem(OFFLINE_QUEUE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as AnalyticsEvent[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        this.queue.push(...parsed.slice(0, 20));
      }
      window.sessionStorage.removeItem(OFFLINE_QUEUE_KEY);
    } catch {
      // Ignore
    }
  }

  private clearOfflineQueue(): void {
    try {
      window.sessionStorage.removeItem(OFFLINE_QUEUE_KEY);
    } catch {
      // Ignore
    }
  }
}

export const tracker = new VisitorTracker();
