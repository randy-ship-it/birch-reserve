/**
 * Capture and preserve `?qr=` attribution across navigation to `/intake` (works on both
 * birchreserve.net and scalehealth.ca). Separate from street-team `br_st` / `br_qr` cookies
 * so standalone QR tags never alter street-team referral pairing.
 */
import { cleanIntakeQr } from "../../../api-server/src/lib/overhaul/brandIntake";

export const INTAKE_QR_STORAGE_KEY = "br_intake_qr_v1";
export const INTAKE_QR_COOKIE = "br_intake_qr";

export type QrBrowserEnv = {
  search: string;
  hostname?: string;
  protocol?: string;
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
  getCookie?: () => string;
  setCookie?: (cookie: string) => void;
};

function defaultEnv(): QrBrowserEnv | null {
  if (typeof window === "undefined") return null;
  return {
    search: window.location.search,
    hostname: window.location.hostname,
    protocol: window.location.protocol,
    storage: (() => {
      try {
        return window.sessionStorage;
      } catch {
        return null;
      }
    })(),
    getCookie: () => {
      try {
        return typeof document !== "undefined" ? document.cookie : "";
      } catch {
        return "";
      }
    },
    setCookie: (c: string) => {
      try {
        if (typeof document !== "undefined") document.cookie = c;
      } catch {
        /* cookies disabled */
      }
    },
  };
}

function cookieDomain(hostname: string | undefined): string {
  if (!hostname) return "";
  if (/(^|\.)scalehealth\.ca$/i.test(hostname)) return ".scalehealth.ca";
  if (/(^|\.)birchreserve\.net$/i.test(hostname)) return ".birchreserve.net";
  return "";
}

function readCookieValue(cookieHeader: string, name: string): string | null {
  for (const part of cookieHeader.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

function rawQueryQr(search: string): string | null {
  try {
    const v = new URLSearchParams(search).get("qr");
    return v && v.trim() ? v : null;
  } catch {
    return null;
  }
}

/**
 * Resolve the active `qr` tag. An explicit non-empty `?qr=` in the current URL always takes
 * precedence over any previously stored value (and an invalid explicit `?qr=` is dropped rather
 * than falling back to a stale tag).
 */
export function readIntakeQr(env?: QrBrowserEnv | null): string | null {
  const e = env === undefined ? defaultEnv() : env;
  if (!e) return null;
  const fromUrl = rawQueryQr(e.search);
  if (fromUrl !== null) return cleanIntakeQr(fromUrl);
  try {
    const fromStorage = cleanIntakeQr(e.storage?.getItem(INTAKE_QR_STORAGE_KEY));
    if (fromStorage) return fromStorage;
  } catch {
    /* private mode / storage blocked */
  }
  try {
    const rawCookie = e.getCookie ? readCookieValue(e.getCookie(), INTAKE_QR_COOKIE) : null;
    const fromCookie = cleanIntakeQr(rawCookie);
    if (fromCookie) return fromCookie;
  } catch {
    /* ignore */
  }
  return null;
}

export const getIntakeQr = readIntakeQr;

/**
 * Capture `?qr=` on landing (or route change) into `sessionStorage` and a first-party session cookie
 * so navigating anywhere on the site preserves it through to `/intake`.
 */
export function captureIntakeQr(env?: QrBrowserEnv | null): string | null {
  const e = env === undefined ? defaultEnv() : env;
  if (!e) return null;
  const fromUrl = rawQueryQr(e.search);
  if (fromUrl !== null) {
    const cleaned = cleanIntakeQr(fromUrl);
    if (!cleaned) return null;
    try {
      e.storage?.setItem(INTAKE_QR_STORAGE_KEY, cleaned);
    } catch {
      /* ignore */
    }
    try {
      if (e.setCookie) {
        const sec = e.protocol === "https:" ? "; Secure" : "";
        const dom = cookieDomain(e.hostname);
        if (dom) e.setCookie(`${INTAKE_QR_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax${sec}`);
        e.setCookie(`${INTAKE_QR_COOKIE}=${encodeURIComponent(cleaned)}; Path=/; SameSite=Lax${sec}${dom ? `; Domain=${dom}` : ""}`);
      }
    } catch {
      /* ignore */
    }
    return cleaned;
  }
  return readIntakeQr(e);
}

/**
 * Append `qr=<tag>` onto an `/intake` href when a `qr` tag is active and the href does not
 * already declare its own `qr` query parameter. Preserves existing query params and `#hash`.
 */
export function appendIntakeQr(href: string, qr?: string | null): string {
  const tag = qr === undefined ? readIntakeQr() : cleanIntakeQr(qr);
  if (!tag) return href;
  const hashIdx = href.indexOf("#");
  const base = hashIdx >= 0 ? href.slice(0, hashIdx) : href;
  const hash = hashIdx >= 0 ? href.slice(hashIdx) : "";
  const qIdx = base.indexOf("?");
  const pathname = qIdx >= 0 ? base.slice(0, qIdx) : base;
  const query = qIdx >= 0 ? base.slice(qIdx + 1) : "";
  const params = new URLSearchParams(query);
  if (params.has("qr")) return href;
  params.set("qr", tag);
  return `${pathname}?${params.toString()}${hash}`;
}
