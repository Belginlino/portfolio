export type DeviceCategory = "Desktop" | "Mobile" | "Tablet" | "Unknown";

export interface DeviceInfo {
  device_category: DeviceCategory;
  browser: string;
  os: string;
}

/**
 * Extracts coarse device category, browser family, and OS from standard navigator properties.
 * Intentionally avoids invasive browser fingerprinting (no canvas, WebGL, font, or hardware probing).
 */
export function getDeviceInfo(): DeviceInfo {
  if (typeof navigator === "undefined") {
    return { device_category: "Unknown", browser: "Unknown", os: "Unknown" };
  }

  const ua = navigator.userAgent || "";
  const lowerUa = ua.toLowerCase();

  let device_category: DeviceCategory = "Desktop";
  if (
    /ipad|tablet|playbook|silk/i.test(lowerUa) ||
    (/android/i.test(lowerUa) && !/mobile/i.test(lowerUa))
  ) {
    device_category = "Tablet";
  } else if (/mobi|iphone|ipod|android|blackberry|opera mini|iemobile/i.test(lowerUa)) {
    device_category = "Mobile";
  } else if (typeof window !== "undefined" && window.innerWidth > 0 && window.innerWidth < 768) {
    device_category = "Mobile";
  }

  let browser = "Other";
  if (lowerUa.includes("edg/")) browser = "Edge";
  else if (lowerUa.includes("opr/") || lowerUa.includes("opera")) browser = "Opera";
  else if (lowerUa.includes("chrome/") && !lowerUa.includes("edg/")) browser = "Chrome";
  else if (lowerUa.includes("firefox/")) browser = "Firefox";
  else if (lowerUa.includes("safari/") && !lowerUa.includes("chrome/")) browser = "Safari";

  let os = "Other";
  if (lowerUa.includes("windows")) os = "Windows";
  else if (lowerUa.includes("android")) os = "Android";
  else if (lowerUa.includes("iphone") || lowerUa.includes("ipad") || lowerUa.includes("ipod"))
    os = "iOS";
  else if (lowerUa.includes("mac os") || lowerUa.includes("macintosh")) os = "macOS";
  else if (lowerUa.includes("linux")) os = "Linux";

  return { device_category, browser, os };
}
