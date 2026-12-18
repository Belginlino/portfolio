export type ConsentStatus = "granted" | "essential" | "unset";

const CONSENT_KEY = "belgin_analytics_consent";
type ConsentListener = (status: ConsentStatus) => void;
const listeners = new Set<ConsentListener>();

export function isPrivacySignalEnabled(): boolean {
  if (typeof navigator === "undefined") return false;
  const dnt =
    navigator.doNotTrack === "1" || (window as { doNotTrack?: string }).doNotTrack === "1";
  const gpc = (navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
  return dnt || gpc;
}

export function getConsentStatus(): ConsentStatus {
  if (typeof window === "undefined") return "unset";
  try {
    const raw = window.localStorage.getItem(CONSENT_KEY);
    if (raw === "granted" || raw === "essential") {
      return raw;
    }
    return "unset";
  } catch {
    return "unset";
  }
}

export function hasAnalyticsConsent(): boolean {
  const status = getConsentStatus();
  // First-party anonymous analytics is active by default unless explicitly opted out
  return status !== "essential";
}

export function setConsentStatus(status: "granted" | "essential"): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CONSENT_KEY, status);
  } catch {
    // Ignore storage quota errors
  }
  listeners.forEach((cb) => cb(status));
}

export function resetConsentStatus(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(CONSENT_KEY);
  } catch {
    // Ignore
  }
  listeners.forEach((cb) => cb("unset"));
}

export function onConsentChange(listener: ConsentListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
