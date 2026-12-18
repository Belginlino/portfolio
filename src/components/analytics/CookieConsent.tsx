import { useEffect, useState } from "react";
import { ShieldCheck, X } from "lucide-react";
import {
  getConsentStatus,
  isPrivacySignalEnabled,
  onConsentChange,
  setConsentStatus,
  type ConsentStatus,
} from "@/analytics/consent";

export function CookieConsent() {
  const [status, setStatus] = useState<ConsentStatus>("granted");
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const current = getConsentStatus();
    setStatus(current);
    // Show banner only if user has not made a choice yet
    if (current === "unset") {
      setVisible(true);
    }
    return onConsentChange((next) => {
      setStatus(next);
      if (next !== "unset") {
        setVisible(false);
      }
    });
  }, []);

  if (!visible || status !== "unset") return null;

  const privacySignal = isPrivacySignalEnabled();

  return (
    <aside
      aria-label="Privacy and analytics consent"
      className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-xl rounded-2xl border border-white/10 bg-[#141414]/95 p-4 shadow-2xl backdrop-blur-md sm:left-6 sm:right-auto sm:p-5"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#FF6A1A]/30 bg-[#FF6A1A]/10 text-[#FF6A1A]">
          <ShieldCheck className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-semibold text-white">
              Privacy-First Portfolio Analytics
            </h2>
            <button
              type="button"
              onClick={() => setConsentStatus("essential")}
              aria-label="Close and use essential mode only"
              className="rounded-lg p-1 text-[#9A9A9A] transition-colors hover:bg-white/5 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-[#9A9A9A]">
            This site uses anonymous, first-party session analytics (no raw IPs, no invasive
            fingerprinting) to understand project interest.
            {privacySignal
              ? " Browser privacy signal detected — analytics stays off unless you accept."
              : ""}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setConsentStatus("granted")}
              className="rounded-xl bg-[#FF6A1A] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#FF7B2E]"
            >
              Accept Analytics
            </button>
            <button
              type="button"
              onClick={() => setConsentStatus("essential")}
              className="rounded-xl border border-white/10 bg-[#1A1A1A] px-3.5 py-1.5 text-xs font-medium text-[#E0E0E0] transition-colors hover:border-white/25 hover:text-white"
            >
              Essential Only
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
