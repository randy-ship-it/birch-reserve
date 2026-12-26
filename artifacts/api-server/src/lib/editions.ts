/**
 * Isolated, draft-gated request-only edition pages for print + digital local paper editions.
 *
 * Isolation & copy guardrails (hard rules):
 * - Zero prices, rate cards, plan names, checkout/cart buttons, or links to `/` or `/buy`.
 * - Header and footer links stay strictly inside `/editions/:pubSlug/*`.
 * - Zero "exclusive" (use "committed inventory" / "reserve"), zero internal operating names,
 *   zero personal names/titles, and zero `/v1/ads/c` links.
 * - `:pubSlug` is always parameterized; no final publication brand name is hardcoded.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  BIRCH_EXPANSION_CHAPTERS,
  EXPANSION_CHAPTER_SHOWCASE_IMAGES,
  getBirchExpansionChapter,
  type BirchExpansionChapterConfig,
} from "./birchChapters";
import { TOKENS_CSS } from "./brandTokens";

export { BIRCH_EXPANSION_CHAPTERS, getBirchExpansionChapter, type BirchExpansionChapterConfig };

export const EDITION_SLUG_RE = /^[a-z0-9][a-z0-9-]{1,40}$/;
export const EDITION_ISSUE_RE = /^[a-z0-9][a-z0-9-]{0,20}$/;
export const EDITION_SIGNUP_PURPOSE =
  "Get the monthly publication and occasional updates on what is happening in your neighbourhood.";

/** Editorial photography from Rosedale Issue 01 displayed on the open /editions/rosedale/request showcase. */
export const ROSEDALE_REQUEST_SHOWCASE_IMAGES = [
  "assets/img/cover.jpg",
  "assets/img/dinner.jpg",
  "assets/img/objects.jpg",
  "assets/img/cafe.jpg",
  "assets/img/home.jpg",
  "assets/img/brunch.jpg",
  "assets/img/escape-parrot-cay.jpg",
] as const;

const ROSEDALE_OPEN_SHOWCASE_ASSETS = new Set<string>([
  ...ROSEDALE_REQUEST_SHOWCASE_IMAGES,
  ...EXPANSION_CHAPTER_SHOWCASE_IMAGES,
  "assets/img/og-edition.png",
]);

/** Returns true only for the verified editorial images surfaced on the open request page (always served noindex). */
export function isOpenEditionShowcaseAsset(pubSlug: string, issue: string, relPath: string): boolean {
  if (pubSlug !== "rosedale" || issue !== "01") return false;
  const clean = relPath.replace(/^\/+|\/+$/g, "");
  return ROSEDALE_OPEN_SHOWCASE_ASSETS.has(clean);
}

const CA_POSTAL_RE = /^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z]\d[ABCEGHJ-NPRSTV-Z]\d$/;

/**
 * Normalize a Canadian postal code (with or without spaces/hyphens) to "A1A 1A1"
 * and extract its 3-character uppercase FSA prefix (e.g. "M4W", "M4T").
 */
export function normalizeCanadianPostalCode(raw: unknown): { postalCode: string; fsa: string } | null {
  if (typeof raw !== "string") return null;
  const compact = raw.trim().toUpperCase().replace(/[\s-]+/g, "");
  if (!CA_POSTAL_RE.test(compact)) return null;
  return {
    postalCode: `${compact.slice(0, 3)} ${compact.slice(3)}`,
    fsa: compact.slice(0, 3),
  };
}

const EDITION_MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
};

function findEditionsRoot(): string | null {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const cwd = process.cwd();
  const srcCandidates = [
    path.resolve(cwd, "src/editions"),
    path.resolve(here, "../src/editions"),
    path.resolve(here, "../../src/editions"),
    path.resolve(cwd, "artifacts/api-server/src/editions"),
  ];
  const builtCandidates = [
    path.resolve(here, "editions"),
    path.resolve(here, "../editions"),
    path.resolve(cwd, "editions"),
    path.resolve(cwd, "artifacts/api-server/dist/editions"),
  ];
  const candidates =
    process.env.NODE_ENV === "production"
      ? [...builtCandidates, ...srcCandidates]
      : [...srcCandidates, ...builtCandidates];
  for (const dir of candidates) {
    if (existsSync(dir)) return dir;
  }
  return null;
}

export type MountedEditionFile = {
  filePath: string;
  contentType: string;
  isHtml: boolean;
  isAsset: boolean;
};

/**
 * Resolve a static file inside a mounted edition bundle (`editions/:pubSlug/:issue/...`).
 * Strictly rejects path traversal, dotfiles, and unknown extensions.
 */
export function resolveMountedEditionFile(
  pubSlug: string,
  issue: string,
  relPath = "index.html",
): MountedEditionFile | null {
  if (!EDITION_SLUG_RE.test(pubSlug) || !EDITION_ISSUE_RE.test(issue)) return null;
  const root = findEditionsRoot();
  if (!root) return null;
  const editionDir = path.resolve(root, pubSlug, issue);
  if (!editionDir.startsWith(root + path.sep) || !existsSync(editionDir)) return null;

  const trimmed = relPath.replace(/^\/+|\/+$/g, "");
  const cleanRel = trimmed === "" ? "index.html" : trimmed;
  if (
    cleanRel.includes("..") ||
    cleanRel.includes("\\") ||
    cleanRel.includes("\0") ||
    cleanRel.split("/").some((seg) => !seg || seg.startsWith("."))
  ) {
    return null;
  }

  let candidate = path.resolve(editionDir, cleanRel);
  if (!candidate.startsWith(editionDir + path.sep)) return null;
  if (!existsSync(candidate) && !path.extname(cleanRel)) {
    const htmlCandidate = `${candidate}.html`;
    if (htmlCandidate.startsWith(editionDir + path.sep) && existsSync(htmlCandidate)) {
      candidate = htmlCandidate;
    }
  }
  if (!existsSync(candidate)) return null;
  try {
    if (!statSync(candidate).isFile()) return null;
  } catch {
    return null;
  }
  const ext = path.extname(candidate).toLowerCase();
  const contentType = EDITION_MIME[ext];
  if (!contentType) return null;
  return {
    filePath: candidate,
    contentType,
    isHtml: ext === ".html",
    isAsset: ext !== ".html",
  };
}

const esc = (s: unknown): string =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export function workingRegionLabel(pubSlug: string): string {
  return pubSlug
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function workingAreaTag(pubSlug: string): string {
  if (pubSlug === "rosedale") return "Rosedale · M4W & M4T";
  const expansion = getBirchExpansionChapter(pubSlug);
  if (expansion) return expansion.areaTag;
  return `${workingRegionLabel(pubSlug)} · Neighbourhood edition`;
}

const EDITION_CSS = `${TOKENS_CSS}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:var(--br-bg);color:var(--br-ink);font-family:var(--br-sans);font-size:15px;line-height:1.55;-webkit-font-smoothing:antialiased}
a{color:var(--br-ink);text-underline-offset:3px}
.ed-head{position:sticky;top:0;z-index:20;background:rgba(249,248,246,.96);backdrop-filter:blur(6px);border-bottom:1px solid var(--br-line)}
.ed-head-in{max-width:960px;margin:0 auto;padding:8px 20px;min-height:58px;display:flex;align-items:center;justify-content:space-between;gap:6px 16px;flex-wrap:wrap}
.ed-brand{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.ed-wordmark{font-weight:600;letter-spacing:.16em;font-size:12px;color:var(--br-ink);text-transform:uppercase}
.ed-sep{color:var(--br-line);font-size:14px}
.ed-area{font-size:13px;color:var(--br-ink-2);font-weight:500}
.ed-nav{display:flex;align-items:center;gap:8px}
.ed-nav a{display:inline-flex;align-items:center;min-height:40px;padding:0 12px;border-radius:var(--br-r-ctl);font-size:13px;color:var(--br-ink-2);text-decoration:none;font-weight:500}
.ed-nav a:hover{background:#EEECE6;color:var(--br-ink)}
.ed-nav a[aria-current=page]{color:var(--br-ink);font-weight:600;box-shadow:inset 0 -2px 0 var(--br-ink)}
.ed-wrap{max-width:960px;margin:0 auto;padding:36px 20px 64px}
.ed-eyebrow{display:inline-block;font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:var(--br-ink-2);font-weight:600;margin-bottom:10px}
.ed-h1{font-family:var(--br-serif);font-size:clamp(30px,4.5vw,44px);line-height:1.12;font-weight:500;margin:0 0 14px;letter-spacing:-.01em}
.ed-h2{font-family:var(--br-serif);font-size:clamp(22px,3vw,28px);line-height:1.2;font-weight:500;margin:0 0 12px}
.ed-h3{font-size:16px;font-weight:600;margin:0 0 6px}
.ed-lede{font-size:17px;color:var(--br-ink-2);max-width:620px;margin:0 0 12px}
.ed-sub{font-size:15px;color:var(--br-ink-2);max-width:600px;margin:0 0 24px}
.ed-cta{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 22px;border-radius:var(--br-r-ctl);background:var(--br-ink);color:#fff;font-size:14px;font-weight:600;text-decoration:none;border:1px solid var(--br-ink);cursor:pointer;font-family:inherit}
.ed-cta:hover{background:#0f2854}
.ed-cta-accent{background:var(--br-accent);color:var(--br-ink);border-color:var(--br-ink)}
.ed-cta-accent:hover{background:#b9e84a}
.ed-note{font-size:13px;color:var(--br-ink-3);margin:12px 0 0}
.ed-grid{display:grid;gap:14px}
.ed-grid-3{grid-template-columns:repeat(3,minmax(0,1fr))}
.ed-grid-4{grid-template-columns:repeat(4,minmax(0,1fr))}
.ed-grid-2{grid-template-columns:repeat(2,minmax(0,1fr))}
@media(max-width:760px){.ed-grid-3,.ed-grid-4,.ed-grid-2{grid-template-columns:1fr}}
.ed-card{background:var(--br-surface);border:1px solid var(--br-line);border-radius:var(--br-r-card);padding:20px}
.ed-sec{margin-top:40px}
.ed-step-num{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:999px;background:var(--br-head);border:1px solid var(--br-line);font-size:12px;font-weight:600;color:var(--br-ink);margin-bottom:10px}
.ed-form{display:grid;gap:14px;max-width:620px}
.ed-row{display:grid;gap:14px;grid-template-columns:repeat(2,minmax(0,1fr))}
.ed-field{display:grid;gap:6px}
.ed-field label{font-size:13px;font-weight:600;color:var(--br-ink)}
.ed-field input[type=text],.ed-field input[type=email],.ed-field select,.ed-field textarea{width:100%;min-height:42px;padding:9px 12px;border:1px solid var(--br-line);border-radius:var(--br-r-ctl);background:#fff;color:var(--br-ink);font-family:inherit;font-size:14px}
.ed-field textarea{min-height:92px;resize:vertical}
.ed-field input:focus,.ed-field select:focus,.ed-field textarea:focus{outline:2px solid var(--br-ink);outline-offset:1px}
.ed-radios{display:flex;flex-wrap:wrap;gap:10px}
.ed-radio{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:0 14px;border:1px solid var(--br-line);border-radius:var(--br-r-ctl);background:#fff;font-size:14px;cursor:pointer}
.ed-check{display:flex;align-items:flex-start;gap:10px;font-size:13px;color:var(--br-ink-2);cursor:pointer;line-height:1.45}
.ed-check input{margin-top:3px;width:16px;height:16px;flex:0 0 auto}
@media(max-width:640px){.ed-wrap{padding:24px 16px 56px}.ed-row{grid-template-columns:1fr}.ed-field input[type=text],.ed-field input[type=email],.ed-field select{min-height:44px;font-size:16px}.ed-field textarea{font-size:16px}.ed-radio{min-height:44px}.ed-check{min-height:44px;padding:4px 0}}
.ed-hp{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}
.ed-status{padding:12px 14px;border-radius:var(--br-r-ctl);font-size:14px;margin:0}
.ed-status-err{background:#FEF2F2;border:1px solid #FECACA;color:#991B1B}
.ed-status-ok{background:#F0FDF4;border:1px solid #BBF7D0;color:#166534}
.ed-pill{display:inline-flex;align-items:center;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;border:1px solid var(--br-line);background:var(--br-head);color:var(--br-ink-2)}
.ed-pill-house{background:#EEF4FF;border-color:#C7D8F8;color:var(--br-ink)}
.ed-pill-paid{background:#F6FCE6;border-color:#C8E47A;color:var(--br-accent-ink)}
.ed-slot-box{background:var(--br-surface);border:1px solid var(--br-line);border-radius:var(--br-r-card);padding:16px}
.ed-slot-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px}
.ed-inline-form{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:14px}
.ed-inline-form input[type=email]{flex:1 1 240px;min-height:44px;padding:10px 12px;border:1px solid var(--br-line);border-radius:var(--br-r-ctl);font-size:14px;font-family:inherit}
.ed-foot{border-top:1px solid var(--br-line);margin-top:56px;padding:24px 20px 44px;color:var(--br-ink-3);font-size:13px}
.ed-foot-in{max-width:960px;margin:0 auto;display:grid;gap:8px}`;

function editionShell(opts: {
  title: string;
  description?: string;
  canonical?: string;
  ogImage?: string;
  pubSlug: string;
  issue: string;
  active: "reader" | "request" | "thanks";
  body: string;
  scripts?: string;
}): string {
  const expansion = getBirchExpansionChapter(opts.pubSlug);
  const readerHref = `/editions/${encodeURIComponent(opts.pubSlug)}/${encodeURIComponent(opts.issue)}`;
  const requestHref = expansion
    ? `/thebirch/${encodeURIComponent(expansion.slug)}/request`
    : `/editions/${encodeURIComponent(opts.pubSlug)}/request`;
  const routesHref = expansion ? `/thebirch/${encodeURIComponent(expansion.slug)}/routes` : null;
  const mediaKitHref = opts.pubSlug === "rosedale" || expansion ? "/thebirch/media-kit" : null;
  const area = workingAreaTag(opts.pubSlug);
  const desc = opts.description ?? "Digital edition and partner inquiries for The Birch neighbourhood publication.";
  const ogImg = opts.ogImage ?? (opts.pubSlug === "rosedale" || expansion ? "https://birchreserve.net/editions/rosedale/01/assets/img/og-edition.png" : undefined);
  const canonical = opts.canonical;
  const siteName = opts.pubSlug === "rosedale"
    ? "The Birch, Rosedale"
    : expansion
      ? expansion.publicationTitle
      : "Birch Reserve";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>${esc(opts.title)}</title>
<meta name="description" content="${esc(desc)}">
${canonical ? `<link rel="canonical" href="${esc(canonical)}">` : ""}
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(siteName)}">
<meta property="og:title" content="${esc(opts.title)}">
<meta property="og:description" content="${esc(desc)}">
${canonical ? `<meta property="og:url" content="${esc(canonical)}">` : ""}
${ogImg ? `<meta property="og:image" content="${esc(ogImg)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">` : ""}
<meta name="twitter:card" content="${ogImg ? "summary_large_image" : "summary"}">
<meta name="twitter:title" content="${esc(opts.title)}">
<meta name="twitter:description" content="${esc(desc)}">
${ogImg ? `<meta name="twitter:image" content="${esc(ogImg)}">` : ""}
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500&family=IBM+Plex+Sans:wght@400;500;600&display=swap" rel="stylesheet">
<style>${EDITION_CSS}</style>
</head>
<body>
<header class="ed-head">
  <div class="ed-head-in">
    <div class="ed-brand">
      <span class="ed-wordmark">Birch Reserve</span>
      <span class="ed-sep" aria-hidden="true">/</span>
      <span class="ed-area">${esc(area)}</span>
    </div>
    <nav class="ed-nav" aria-label="Edition navigation">
      ${routesHref ? `<a href="${routesHref}">Route status</a>` : `<a href="${readerHref}"${opts.active === "reader" ? ' aria-current="page"' : ""}>Digital edition</a>`}
      ${mediaKitHref ? `<a href="${mediaKitHref}">Media kit</a>` : ""}
      <a href="${requestHref}"${opts.active === "request" ? ' aria-current="page"' : ""}>Request a place</a>
    </nav>
  </div>
</header>
<main class="ed-wrap">${opts.body}</main>
<footer class="ed-foot">
  <div class="ed-foot-in">
    <div>Requests only; our team replies by email. <a href="${requestHref}">Partner inquiries</a> · ${mediaKitHref ? `<a href="${mediaKitHref}">Media kit</a> · ` : ""}${routesHref ? `<a href="${routesHref}">Route status</a>` : `<a href="${readerHref}">Digital edition</a>`}</div>
    <div>Digital edition. Publisher legal imprint and mailing address finalized prior to print.</div>
  </div>
</footer>
${opts.scripts ?? ""}
</body>
</html>`;
}

export const LOCAL_PAPER_TRACKS = ["anchor_sponsor", "specialist_contributor"] as const;
export type LocalPaperTrack = (typeof LOCAL_PAPER_TRACKS)[number];

export const LOCAL_PAPER_PLACEMENTS = ["half_page", "full_page", "advertorial"] as const;
export type LocalPaperPlacement = (typeof LOCAL_PAPER_PLACEMENTS)[number];

export const LOCAL_PAPER_INQUIRY_CAPS = [5, 10, 20] as const;
export type LocalPaperInquiryCap = (typeof LOCAL_PAPER_INQUIRY_CAPS)[number];

export const LOCAL_PAPER_PREFERRED_ISSUES = [
  "Issue 01 (February 2027)",
  "Issue 02 (March 2027)",
  "Issue 03 (April 2027)",
  "Multi-issue reserve (3+ issues)",
] as const;

export type ParsedLocalPaperRequest = {
  track: LocalPaperTrack;
  company: string;
  name: string;
  email: string;
  phone: string;
  website: string;
  category: string;
  preferredFormat: "print" | "digital" | "both";
  placementInterest: LocalPaperPlacement | "";
  preferredIssue: string;
  specialty: string;
  expertisePitch: string;
  monthlyInquiryCap: LocalPaperInquiryCap | null;
  message: string;
  qrCode: string;
  brClick: string;
  pubSlug: string;
  pubIssue: string;
  consent: true;
};

const LP_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LP_FORMATS = new Set(["print", "digital", "both"]);
const LP_PLACEMENTS = new Set<string>(LOCAL_PAPER_PLACEMENTS);
const LP_CAPS = new Set<number>(LOCAL_PAPER_INQUIRY_CAPS);
const lpStr = (v: unknown, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v).slice(0, max) : "");

/** Normalize a website URL or @instagram handle consistently across JS and no-JS intake paths. */
export function normalizeLocalPaperWebsite(raw: unknown): string | undefined {
  const s = lpStr(raw, 400);
  if (!s) return undefined;
  if (/^@[A-Za-z0-9._]{1,30}$/.test(s)) {
    return `https://instagram.com/${s.slice(1)}`;
  }
  const withProto = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  try {
    const u = new URL(withProto);
    if (u.protocol !== "https:" && u.protocol !== "http:") return undefined;
    if (!u.hostname || !u.hostname.includes(".")) return undefined;
    u.hash = "";
    return u.toString();
  } catch {
    return undefined;
  }
}

export function parseLocalPaperRequest(
  body: Record<string, unknown>,
  fields: Record<string, unknown> = {},
  defaults: { qrCode?: string; brClick?: string; pubSlug?: string; pubIssue?: string } = {},
): { ok: true; data: ParsedLocalPaperRequest } | { ok: false; error: string } {
  const rawTrack = lpStr(fields["track"] ?? body["track"], 40).toLowerCase();
  if (rawTrack && rawTrack !== "anchor_sponsor" && rawTrack !== "specialist_contributor") {
    return { ok: false, error: "Select a valid inquiry track." };
  }
  const track: LocalPaperTrack = rawTrack === "specialist_contributor" ? "specialist_contributor" : "anchor_sponsor";

  const rawCompany = lpStr(body["company"], 160);
  const name = lpStr(body["name"], 120);
  const email = lpStr(body["email"], 320).toLowerCase();
  const phone = lpStr(body["phone"] ?? fields["phone"], 40);
  const website = lpStr(body["website"] ?? fields["website"], 400);
  const rawConsent = fields["consent"] ?? body["consent"];
  const consent = rawConsent === true || rawConsent === "true" || rawConsent === "on" || rawConsent === "1";
  const qrCode =
    lpStr(fields["qr_code"] ?? fields["qr"] ?? body["qr_code"] ?? body["qr"], 80)
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "") ||
    (defaults.qrCode ?? "");
  const brClick =
    lpStr(fields["br_click"] ?? body["br_click"], 60).replace(/[^A-Za-z0-9_-]/g, "") ||
    (defaults.brClick ?? "");
  const pubSlug =
    lpStr(fields["pub_slug"] ?? body["pub_slug"] ?? fields["chapter"] ?? body["chapter"], 60)
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "") ||
    (defaults.pubSlug ?? "");
  const pubIssue =
    lpStr(fields["pub_issue"] ?? body["pub_issue"], 30)
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "") ||
    (defaults.pubIssue ?? "");
  const rawMessage = lpStr(body["message"], 1000);

  if (!LP_EMAIL_RE.test(email)) {
    return { ok: false, error: "Add a valid email address." };
  }
  if (!consent) {
    return { ok: false, error: "Please confirm permission for Birch Reserve to contact you about placement." };
  }

  if (track === "specialist_contributor") {
    const specialty = lpStr(fields["specialty"] ?? body["specialty"], 120);
    const expertisePitch = lpStr(fields["expertise_pitch"] ?? body["expertise_pitch"], 240);
    const rawCap = fields["monthly_inquiry_cap"] ?? body["monthly_inquiry_cap"];
    const capNum = typeof rawCap === "number" ? rawCap : Number.parseInt(String(rawCap ?? ""), 10);
    const rawFmt = lpStr(fields["preferred_format"] ?? body["preferred_format"], 40).toLowerCase();
    const preferredFormat = (LP_FORMATS.has(rawFmt) ? rawFmt : "both") as "print" | "digital" | "both";
    const category = lpStr(fields["category"] ?? body["category"], 120) || specialty;
    const company = rawCompany || name;

    if (!name || !specialty || !expertisePitch) {
      return { ok: false, error: "Provide your name, specialty, 1-line expertise pitch, and email." };
    }
    if (!Number.isInteger(capNum) || !LP_CAPS.has(capNum)) {
      return { ok: false, error: "Select a monthly inquiry cap of 5, 10, or 20 validated inquiries." };
    }
    // eslint-disable-next-line no-control-regex
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(`${company}${name}${specialty}${expertisePitch}${rawMessage}`)) {
      return { ok: false, error: "Check your details and try again." };
    }
    return {
      ok: true,
      data: {
        track: "specialist_contributor",
        company,
        name,
        email,
        phone,
        website,
        category,
        preferredFormat,
        placementInterest: "",
        preferredIssue: "",
        specialty,
        expertisePitch,
        monthlyInquiryCap: capNum as LocalPaperInquiryCap,
        message: rawMessage || expertisePitch,
        qrCode,
        brClick,
        pubSlug,
        pubIssue,
        consent: true,
      },
    };
  }

  // Track A: anchor_sponsor (preserves backward compatibility for legacy callers omitting track/placement_interest)
  const category = lpStr(fields["category"] ?? body["category"], 120);
  const rawPlacement = lpStr(fields["placement_interest"] ?? body["placement_interest"], 60).toLowerCase();
  if (rawPlacement && !LP_PLACEMENTS.has(rawPlacement)) {
    return { ok: false, error: "Select Half Page, Full Page, or Advertorial / One-Page Write-Up." };
  }
  const placementInterest = (rawPlacement || "") as LocalPaperPlacement | "";
  const rawFmt = lpStr(fields["preferred_format"] ?? body["preferred_format"], 40).toLowerCase();
  const preferredFormatRaw = rawFmt || (placementInterest ? "both" : "");
  const preferredIssue = lpStr(fields["preferred_issue"] ?? body["preferred_issue"], 80);

  if (!rawCompany || !name || !category || !LP_FORMATS.has(preferredFormatRaw)) {
    return {
      ok: false,
      error: "Provide your business name, contact name, email, category, and placement preference.",
    };
  }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(`${rawCompany}${name}${category}${preferredIssue}${rawMessage}`)) {
    return { ok: false, error: "Check your details and try again." };
  }

  return {
    ok: true,
    data: {
      track: "anchor_sponsor",
      company: rawCompany,
      name,
      email,
      phone,
      website,
      category,
      preferredFormat: preferredFormatRaw as "print" | "digital" | "both",
      placementInterest,
      preferredIssue,
      specialty: "",
      expertisePitch: "",
      monthlyInquiryCap: null,
      message: rawMessage,
      qrCode,
      brClick,
      pubSlug,
      pubIssue,
      consent: true,
    },
  };
}

export type RequestPageInput = {
  pubSlug: string;
  defaultIssue: string;
  qrCode?: string;
  brClick?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  initialTrack?: LocalPaperTrack;
  initialPlacement?: LocalPaperPlacement | "";
  error?: string;
  values?: {
    track?: LocalPaperTrack;
    placement_interest?: string;
    preferred_issue?: string;
    company?: string;
    name?: string;
    email?: string;
    phone?: string;
    website?: string;
    category?: string;
    preferred_format?: string;
    specialty?: string;
    expertise_pitch?: string;
    monthly_inquiry_cap?: string | number;
    message?: string;
    consent?: boolean;
  };
};

const CATEGORIES = [
  "Physio & recovery",
  "Dental, optometry & skin",
  "Dining & hospitality",
  "Fitness & studios",
  "Health & wellness",
  "Home & design",
  "Veterinary & pet",
  "Local retail",
  "Professional services",
  "Arts & community",
  "Other",
] as const;

const REQUEST_PAGE_CSS = `:root{
  --rq-paper:#FAF9F6;
  --rq-surface:#FFFFFF;
  --rq-ink:#0F172A;
  --rq-em:#00B863;
  --rq-em-pill:#008A4B;
  --rq-bl:#0091DA;
  --rq-si:#94A3B8;
  --rq-ag:#64748B;
  --rq-line:#E2E8F0;
  --rq-frame-bg:#F3F1EC;
  --rq-sans:"IBM Plex Sans",system-ui,-apple-system,"Segoe UI",sans-serif;
  --rq-serif:Fraunces,Georgia,serif;
  --rq-mono:"IBM Plex Mono",ui-monospace,SFMono-Regular,Menlo,monospace;
}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:var(--rq-paper);color:var(--rq-ink);font-family:var(--rq-sans);font-size:15px;line-height:1.58;-webkit-font-smoothing:antialiased;overflow-x:clip}
a{color:var(--rq-ink);text-underline-offset:3px}
a:focus-visible,button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:2px solid var(--rq-bl);outline-offset:2px}
.rq-head{position:sticky;top:0;z-index:20;background:rgba(250,249,246,.96);backdrop-filter:blur(8px);border-bottom:1px solid rgba(148,163,184,.35)}
.rq-head-in{max-width:1060px;margin:0 auto;padding:8px 20px;min-height:58px;display:flex;align-items:center;justify-content:space-between;gap:8px 18px;flex-wrap:wrap}
.rq-brand{display:inline-flex;align-items:center;gap:10px;min-height:44px;text-decoration:none}
.rq-dot{display:inline-block;width:8px;height:8px;border-radius:999px;background:var(--rq-em);flex:0 0 auto}
.rq-dot-bl{background:var(--rq-bl)}
.rq-wordmark{font-family:var(--rq-serif);font-size:20px;line-height:1.1;color:var(--rq-ink);font-weight:500;white-space:nowrap}
.rq-wordmark i{font-style:italic}
.rq-area{font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--rq-ag);white-space:nowrap}
.rq-nav{display:flex;align-items:center;gap:4px 6px;flex-wrap:wrap}
.rq-nav a{display:inline-flex;align-items:center;min-height:44px;padding:0 12px;border-radius:8px;font-size:13px;font-weight:500;color:var(--rq-ag);text-decoration:none}
.rq-nav a:hover{background:#F1F5F9;color:var(--rq-ink)}
.rq-nav a[aria-current=page]{color:var(--rq-ink);font-weight:600;box-shadow:inset 0 -2px 0 var(--rq-em)}
.rq-wrap{max-width:1060px;margin:0 auto;padding:24px 20px 64px}
.rq-hero{max-width:680px}
.rq-hero-split{display:grid;grid-template-columns:minmax(0,1.06fr) minmax(0,.94fr);gap:28px;align-items:center}
.rq-hero-copy{min-width:0}
.rq-eyebrow{display:inline-flex;align-items:center;gap:8px;font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--rq-ag);margin-bottom:10px}
.rq-h1{font-family:var(--rq-serif);font-size:clamp(32px,4.4vw,46px);line-height:1.06;font-weight:500;margin:0 0 12px;letter-spacing:-.024em;color:var(--rq-ink)}
.rq-h2{font-family:var(--rq-serif);font-size:clamp(22px,2.8vw,28px);line-height:1.18;font-weight:500;margin:0 0 6px;color:var(--rq-ink);letter-spacing:-.015em}
.rq-h3{font-size:15.5px;font-weight:600;margin:0 0 5px;color:var(--rq-ink)}
.rq-lede{font-size:16px;color:var(--rq-ag);max-width:520px;margin:0;line-height:1.58}
.rq-hero-specs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-top:20px;padding-top:16px;border-top:1px solid rgba(148,163,184,.36);max-width:520px}
.rq-spec-v{font-family:var(--rq-serif);font-size:18px;line-height:1.15;font-weight:500;color:var(--rq-ink)}
.rq-spec-l{font-size:11.5px;color:var(--rq-ag);margin-top:3px;line-height:1.38}
.rq-showcase{display:grid;grid-template-columns:minmax(0,1.02fr) minmax(0,.98fr);gap:12px;align-items:stretch}
.rq-cover-frame{background:#FFFFFF;border:1px solid rgba(148,163,184,.34);border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:8px;min-width:0;overflow:hidden;box-shadow:0 18px 36px -22px rgba(15,23,42,.22),0 4px 10px -6px rgba(15,23,42,.08)}
.rq-cover-bar{display:flex;align-items:baseline;justify-content:space-between;gap:4px 8px;flex-wrap:wrap;padding:0 2px}
.rq-cover-mast{font-family:var(--rq-serif);font-size:12.5px;font-weight:500;color:var(--rq-ink);letter-spacing:-.01em;white-space:nowrap}
.rq-cover-mast i{font-style:italic}
.rq-cover-iss{font-family:var(--rq-mono);font-size:9px;font-weight:500;letter-spacing:.07em;text-transform:uppercase;color:var(--rq-ag);white-space:nowrap}
.rq-cover-media{position:relative;flex:1 1 auto;min-height:224px;aspect-ratio:3/3.45;border-radius:7px;overflow:hidden;background:var(--rq-frame-bg)}
.rq-cover-media img{position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:cover;object-position:50% 18%}
.rq-cover-foot{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:2px 2px 0;font-size:11px;color:var(--rq-ag);line-height:1.3}
.rq-cover-foot span:first-child{display:inline-flex;align-items:center;gap:6px;color:var(--rq-ink);font-weight:500}
.rq-spread-col{display:grid;gap:12px;grid-template-rows:minmax(0,1fr) auto;min-width:0}
.rq-spread-frame{background:#FFFFFF;border:1px solid rgba(148,163,184,.34);border-radius:12px;padding:9px 9px 10px;display:flex;flex-direction:column;gap:7px;min-width:0;overflow:hidden;box-shadow:0 16px 32px -22px rgba(15,23,42,.18),0 3px 8px -5px rgba(15,23,42,.06)}
.rq-spread-media{aspect-ratio:16/10;border-radius:7px;overflow:hidden;background:var(--rq-frame-bg)}
.rq-spread-media img{display:block;width:100%;height:100%;object-fit:cover;object-position:50% 34%}
.rq-spread-cap{font-size:11px;color:var(--rq-ag);line-height:1.35;padding:0 2px}
.rq-spread-cap strong{color:var(--rq-ink);font-weight:600}
.rq-folio-card{background:#FFFFFF;border:1px solid rgba(148,163,184,.34);border-radius:12px;padding:12px 13px;position:relative;overflow:hidden;box-shadow:0 12px 24px -20px rgba(15,23,42,.16)}
.rq-folio-card::before{content:"";position:absolute;top:0;left:0;right:0;height:2.5px;background:linear-gradient(90deg,var(--rq-em) 0%,var(--rq-bl) 100%)}
.rq-folio-k{font-family:var(--rq-mono);font-size:10px;font-weight:500;letter-spacing:.11em;text-transform:uppercase;color:var(--rq-ag)}
.rq-folio-t{font-family:var(--rq-serif);font-size:15px;line-height:1.22;font-weight:500;color:var(--rq-ink);margin:4px 0 3px}
.rq-folio-s{font-size:11.5px;color:var(--rq-ag);line-height:1.4;margin:0}
.rq-sub{font-size:14.5px;color:var(--rq-ag);max-width:620px;margin:0 0 20px;line-height:1.55}
.rq-note{font-size:12.5px;color:var(--rq-ag);margin:0;line-height:1.5}
.rq-sec{margin-top:44px}
.rq-doors-kicker{font-size:11.5px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--rq-ag);margin:24px 0 10px}
.rq-doors{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.rq-door{text-align:left;display:flex;flex-direction:column;justify-content:space-between;width:100%;min-height:44px;padding:0;overflow:hidden;border-radius:14px;border:1.5px solid rgba(148,163,184,.44);background:#FFFFFF;color:var(--rq-ink);cursor:pointer;font-family:inherit;box-shadow:0 8px 20px -18px rgba(15,23,42,.18);transition:transform .16s cubic-bezier(.2,.8,.2,1),border-color .16s ease,box-shadow .16s ease}
.rq-door:hover{border-color:var(--rq-ink);transform:translateY(-2px);box-shadow:0 16px 32px -20px rgba(15,23,42,.24)}
.rq-door:active{transform:translateY(0)}
.rq-door[aria-selected="true"][data-door="anchor_sponsor"]{border-color:var(--rq-em);box-shadow:0 0 0 3px rgba(0,184,99,.14),0 14px 28px -20px rgba(15,23,42,.22)}
.rq-door[aria-selected="true"][data-door="specialist_contributor"]{border-color:var(--rq-bl);box-shadow:0 0 0 3px rgba(0,145,218,.14),0 14px 28px -20px rgba(15,23,42,.22)}
.rq-door-media{width:100%;aspect-ratio:16/9;max-height:172px;overflow:hidden;background:var(--rq-frame-bg);border-bottom:1px solid rgba(148,163,184,.26);flex:0 0 auto}
.rq-door-media img{display:block;width:100%;height:100%;object-fit:cover;transition:transform .38s cubic-bezier(.2,.8,.2,1)}
.rq-door:hover .rq-door-media img{transform:scale(1.025)}
.rq-door-body{padding:16px 20px 18px;display:flex;flex-direction:column;justify-content:space-between;gap:12px;flex:1 1 auto;width:100%}
.rq-door-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.rq-pill{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;border:1px solid rgba(148,163,184,.5);background:var(--rq-paper);color:var(--rq-ink)}
.rq-pill-em{background:#ECFDF5;border-color:#A7F3D0;color:#065F46}
.rq-pill-bl{background:#F0F9FF;border-color:#BAE6FD;color:#075985}
.rq-door-title{font-family:var(--rq-serif);font-size:22px;line-height:1.15;font-weight:500;margin:8px 0 5px;color:var(--rq-ink)}
.rq-door-copy{font-size:13.5px;color:var(--rq-ag);margin:0;line-height:1.52}
.rq-door-foot{padding-top:10px;border-top:1px solid var(--rq-line);font-size:12px;font-weight:600;color:var(--rq-ag);display:flex;justify-content:space-between;gap:8px;align-items:center}
.rq-door[aria-selected="true"] .rq-door-foot{color:var(--rq-ink)}
.rq-door-state{display:inline-flex;align-items:center;gap:6px}
.rq-panel{margin-top:18px;background:#FFFFFF;border:1px solid rgba(148,163,184,.42);border-radius:16px;padding:28px;animation:rqReveal .18s cubic-bezier(.2,.8,.2,1);box-shadow:0 12px 28px -24px rgba(15,23,42,.18)}
.rq-panel[hidden]{display:none}
@keyframes rqReveal{from{opacity:.01;transform:translateY(4px)}to{opacity:1;transform:translateY(0)}}
.rq-panel-head{padding-bottom:18px;margin-bottom:20px;border-bottom:1px solid var(--rq-line)}
.rq-form{display:grid;gap:16px;max-width:740px}
.rq-row{display:grid;gap:14px;grid-template-columns:repeat(2,minmax(0,1fr))}
.rq-field{display:grid;gap:6px}
.rq-field label{font-size:13px;font-weight:600;color:var(--rq-ink)}
.rq-field-meta{display:flex;justify-content:space-between;align-items:baseline;gap:8px;font-size:12px;color:var(--rq-ag)}
.rq-field input[type=text],.rq-field input[type=email],.rq-field input[type=tel],.rq-field input[type=url],.rq-field select,.rq-field textarea{width:100%;min-height:44px;padding:10px 12px;border:1px solid rgba(148,163,184,.65);border-radius:9px;background:#FFFFFF;color:var(--rq-ink);font-family:inherit;font-size:14.5px}
.rq-field textarea{min-height:88px;resize:vertical}
.rq-field input:focus,.rq-field select:focus,.rq-field textarea:focus{outline:2px solid var(--rq-bl);outline-offset:1px;border-color:var(--rq-bl)}
.rq-option-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.rq-opt{display:flex;align-items:flex-start;gap:9px;min-height:44px;padding:13px 14px;border:1.5px solid rgba(148,163,184,.48);border-radius:10px;background:var(--rq-paper);cursor:pointer;font-size:13.5px;line-height:1.4;transition:transform .16s cubic-bezier(.2,.8,.2,1),opacity .16s ease}
.rq-opt:hover{border-color:var(--rq-ink);background:#FFFFFF}
.rq-opt:has(input:checked),.rq-opt.is-checked{border-color:var(--rq-em);background:#FFFFFF;box-shadow:0 0 0 2px rgba(0,184,99,.12)}
.rq-opt-bl:has(input:checked),.rq-opt-bl.is-checked{border-color:var(--rq-bl);box-shadow:0 0 0 2px rgba(0,145,218,.12)}
.rq-opt:has(input:focus-visible){outline:2px solid var(--rq-bl);outline-offset:2px}
.rq-opt input{margin-top:3px;width:16px;height:16px;accent-color:var(--rq-em);flex:0 0 auto}
.rq-opt-bl input{accent-color:var(--rq-bl)}
.rq-opt strong{display:block;color:var(--rq-ink);font-size:13.5px}
.rq-opt span{display:block;color:var(--rq-ag);font-size:12px;margin-top:2px}
.rq-radios{display:flex;flex-wrap:wrap;gap:8px}
.rq-radio{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 14px;border:1.5px solid rgba(148,163,184,.55);border-radius:9px;background:#FFFFFF;font-size:14px;font-weight:500;cursor:pointer}
.rq-radio:has(input:checked),.rq-radio.is-checked{border-color:var(--rq-em);background:#F0FDF4;color:var(--rq-ink)}
.rq-radio:has(input:focus-visible){outline:2px solid var(--rq-bl);outline-offset:2px}
.rq-radio input{width:16px;height:16px;accent-color:var(--rq-em)}
.rq-standard{background:var(--rq-paper);border:1px solid rgba(148,163,184,.42);border-radius:12px;padding:16px 18px;margin-bottom:20px}
.rq-standard-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;margin-bottom:12px}
.rq-standard-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 18px}
.rq-standard-item{display:flex;align-items:flex-start;gap:8px;font-size:13px;color:var(--rq-ag);line-height:1.45}
.rq-standard-num{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:999px;background:#F0F9FF;border:1px solid #BAE6FD;color:#075985;font-size:11px;font-weight:700;flex:0 0 auto;margin-top:1px}
.rq-standard-item strong{color:var(--rq-ink)}
.rq-standard-window{margin-top:12px;padding-top:10px;border-top:1px solid var(--rq-line);font-size:12.5px;color:var(--rq-ag);line-height:1.48}
.rq-check{display:flex;align-items:flex-start;gap:10px;min-height:44px;padding:6px 0;font-size:13px;color:var(--rq-ag);cursor:pointer;line-height:1.5}
.rq-check input{margin-top:2px;width:18px;height:18px;flex:0 0 auto;accent-color:var(--rq-em)}
.rq-cta-row{display:flex;flex-wrap:wrap;align-items:center;gap:12px 18px;padding-top:4px}
.rq-cta{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:0 26px;border-radius:999px;background:var(--rq-em-pill);color:#FFFFFF;font-size:14.5px;font-weight:600;text-decoration:none;border:1.5px solid var(--rq-em-pill);cursor:pointer;font-family:inherit;transition:transform .16s cubic-bezier(.2,.8,.2,1),opacity .16s ease}
.rq-cta:hover{background:#00733E;border-color:#00733E;transform:translateY(-1px)}
.rq-cta:active{transform:translateY(0)}
.rq-cta-bl{background:var(--rq-bl);border-color:var(--rq-bl)}
.rq-cta-bl:hover{background:#0279B8;border-color:#0279B8}
.rq-cta:disabled{opacity:.65;cursor:not-allowed;transform:none}
.rq-trust{display:inline-flex;align-items:center;gap:8px;font-size:12.5px;color:var(--rq-ag);line-height:1.45;max-width:440px}
.rq-hp{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}
.rq-status{padding:12px 14px;border-radius:10px;font-size:14px;margin:0 0 14px}
.rq-status-err{background:#FEF2F2;border:1px solid #FECACA;color:#991B1B}
.rq-gallery-head{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:8px 20px;margin-bottom:16px}
.rq-gallery-sub{font-size:13.5px;color:var(--rq-ag);margin:0;max-width:420px;line-height:1.5}
.rq-gallery{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
.rq-frame{margin:0;background:#FFFFFF;border:1px solid rgba(148,163,184,.36);border-radius:12px;padding:10px 10px 14px;box-shadow:0 12px 26px -20px rgba(15,23,42,.18)}
.rq-frame-media{aspect-ratio:3/2;border-radius:8px;overflow:hidden;background:var(--rq-frame-bg)}
.rq-frame-media img{display:block;width:100%;height:100%;object-fit:cover}
.rq-frame-cap{padding:10px 4px 0;display:grid;gap:3px}
.rq-frame-k{font-family:var(--rq-mono);font-size:10.5px;font-weight:500;letter-spacing:.1em;text-transform:uppercase;color:var(--rq-ink)}
.rq-frame-line{font-size:12.5px;color:var(--rq-ag);line-height:1.45}
.rq-grid{display:grid;gap:14px}
.rq-grid-3{grid-template-columns:repeat(3,minmax(0,1fr))}
.rq-grid-4{grid-template-columns:repeat(4,minmax(0,1fr))}
.rq-card{background:#FFFFFF;border:1px solid rgba(148,163,184,.4);border-radius:12px;padding:20px}
.rq-chapter-box{background:#FFFFFF;border:1px solid rgba(148,163,184,.42);border-top:3px solid var(--rq-em-pill);border-radius:14px;padding:22px 24px;display:grid;gap:18px;box-shadow:0 12px 28px -24px rgba(15,23,42,.18)}
.rq-chapter-head{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:12px 20px}
.rq-chapter-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.rq-chapter-stat{background:var(--rq-paper);border:1px solid var(--rq-line);border-radius:10px;padding:13px 14px}
.rq-chapter-stat-v{font-family:var(--rq-serif);font-size:22px;line-height:1.1;font-weight:500;color:var(--rq-ink);font-variant-numeric:tabular-nums}
.rq-chapter-stat-l{font-size:12px;color:var(--rq-ag);margin-top:4px;line-height:1.38}
.rq-strip-pills{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.rq-strip-pill{display:inline-flex;align-items:center;padding:5px 11px;border-radius:999px;border:1px solid rgba(148,163,184,.48);background:var(--rq-paper);font-size:12.5px;font-weight:500;color:var(--rq-ink)}
.rq-route-link{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 16px;border-radius:999px;border:1.5px solid var(--rq-ink);background:var(--rq-ink);color:#FFFFFF;font-size:13px;font-weight:600;text-decoration:none;white-space:nowrap}
.rq-route-link:hover{background:var(--rq-bl);border-color:var(--rq-bl);color:#FFFFFF}
.rq-step-num{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:999px;background:var(--rq-paper);border:1px solid var(--rq-si);font-size:12px;font-weight:600;color:var(--rq-ink);margin-bottom:10px}
.rq-foot{border-top:1px solid rgba(148,163,184,.38);margin-top:52px;padding:24px 20px 44px;color:var(--rq-ag);font-size:13px}
.rq-foot-in{max-width:1060px;margin:0 auto;display:grid;gap:8px}
.rq-foot a{display:inline-flex;align-items:center;min-height:36px}
@media(max-width:860px){.rq-hero-split{grid-template-columns:1fr;gap:20px}.rq-doors,.rq-option-grid,.rq-standard-grid,.rq-gallery,.rq-grid-3,.rq-grid-4{grid-template-columns:1fr}.rq-chapter-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:640px){.rq-head{position:static}.rq-area{display:none}.rq-wrap{padding:20px 16px 52px}.rq-hero-specs{gap:10px}.rq-showcase{gap:10px}.rq-cover-frame{padding:8px}.rq-cover-mast{font-size:11.5px}.rq-cover-iss{display:none}.rq-cover-media{min-height:176px}.rq-cover-foot{font-size:10px}.rq-folio-card{padding:10px 11px}.rq-folio-t{font-size:13.5px}.rq-door-media{max-height:164px}.rq-door-body{padding:14px 16px 16px}.rq-panel{padding:20px 16px}.rq-chapter-box{padding:18px 16px}.rq-chapter-stats{grid-template-columns:1fr}.rq-row{grid-template-columns:1fr}.rq-field input,.rq-field select,.rq-field textarea{font-size:16px}.rq-cta,.rq-route-link{width:100%;justify-content:center}.rq-foot a{min-height:44px}}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;transition-duration:.01ms!important}}`;

/** GET /editions/:pubSlug/request & /thebirch/:chapterSlug/request : isolated two-door request funnel (Track A + Track B). */
export function renderEditionRequestPage(input: RequestPageInput): string {
  const pubSlug = input.pubSlug;
  const issue = input.defaultIssue;
  const expansion = getBirchExpansionChapter(pubSlug);
  const isRosedale = pubSlug === "rosedale";
  const hasShowcase = isRosedale || expansion !== null;
  const region = expansion ? expansion.name : workingRegionLabel(pubSlug);
  const area = workingAreaTag(pubSlug);
  const v = input.values ?? {};
  const activeTrack: LocalPaperTrack =
    v.track === "specialist_contributor" || input.initialTrack === "specialist_contributor"
      ? "specialist_contributor"
      : "anchor_sponsor";
  const fmt = v.preferred_format && ["print", "digital", "both"].includes(v.preferred_format) ? v.preferred_format : "both";
  const rawPlacement = (v.placement_interest ?? input.initialPlacement ?? "full_page").toLowerCase();
  const placement: LocalPaperPlacement =
    rawPlacement === "half_page" || rawPlacement === "advertorial" ? rawPlacement : "full_page";
  const issueOptions: readonly string[] = expansion ? expansion.preferredIssues : LOCAL_PAPER_PREFERRED_ISSUES;
  const preferredIssue = v.preferred_issue && issueOptions.includes(v.preferred_issue)
    ? v.preferred_issue
    : issueOptions[0]!;
  const rawCap = Number.parseInt(String(v.monthly_inquiry_cap ?? "10"), 10);
  const inquiryCap: LocalPaperInquiryCap = rawCap === 5 || rawCap === 20 ? rawCap : 10;

  const readerHref = `/editions/${encodeURIComponent(pubSlug)}/${encodeURIComponent(issue)}`;
  const requestHref = expansion
    ? `/thebirch/${encodeURIComponent(expansion.slug)}/request`
    : `/editions/${encodeURIComponent(pubSlug)}/request`;
  const routesHref = expansion ? `/thebirch/${encodeURIComponent(expansion.slug)}/routes` : null;
  const mediaKitHref = isRosedale || expansion ? "/thebirch/media-kit" : null;
  const thanksHref = `/editions/${encodeURIComponent(pubSlug)}/${encodeURIComponent(issue)}/thanks?kind=request`;
  const postHref = expansion
    ? `/thebirch/${encodeURIComponent(expansion.slug)}/request`
    : `/editions/${encodeURIComponent(pubSlug)}/request`;
  const brandHref = expansion ? requestHref : readerHref;

  const editionLabel = isRosedale
    ? `The Birch, Rosedale · Issue ${issue} · M4W & M4T`
    : expansion
      ? `${expansion.publicationTitle} · ${expansion.phaseLabel}`
      : `${region} · Issue ${issue}`;
  const title = isRosedale
    ? "Request a place | The Birch, Rosedale"
    : expansion
      ? `Request a place | ${expansion.publicationTitle}`
      : `Request a place | ${region} Edition`;
  const desc = isRosedale
    ? "Two-door partner and contributor inquiries for The Birch, Rosedale. Reserve print and digital issue space or apply as a Local Specialist Contributor."
    : expansion
      ? `Two-door partner and contributor inquiries for ${expansion.publicationTitle} (${expansion.catchmentLabel}, ${expansion.postalDisplay}). Request-only pre-launch capture for committed issue space or Local Specialist Contributor applications.`
      : `Two-door partner and contributor inquiries for the ${region} edition. Reserve print and digital issue space or apply as a Local Specialist Contributor.`;
  const canonical = expansion
    ? `https://birchreserve.net/thebirch/${encodeURIComponent(expansion.slug)}/request`
    : `https://birchreserve.net/editions/${encodeURIComponent(pubSlug)}/request`;
  const siteName = isRosedale
    ? "The Birch, Rosedale"
    : expansion
      ? expansion.publicationTitle
      : "Birch Reserve";
  const ogImg = isRosedale || expansion
    ? "https://birchreserve.net/editions/rosedale/01/assets/img/og-edition.png"
    : undefined;

  const heroLede = expansion
    ? `Committed inventory for ${expansion.catchmentLabel} (${expansion.postalDisplay}), by request. Choose a placement track below and our editorial team replies directly by email.`
    : "Committed inventory, by request. Choose a placement track below and our editorial team replies directly by email.";

  const door1Copy = expansion
    ? `Half Page, Full Page, or Advertorial / One-Page Write-Up for ${expansion.publicationTitle}. Print, companion digital edition, and a permanent tracked QR code.`
    : "Half Page, Full Page, or Advertorial / One-Page Write-Up. Print, companion digital edition, and a permanent tracked QR code.";

  const door2Badge = expansion ? "No upfront fee" : "$0 Upfront";
  const door2Copy = expansion
    ? `For vetted local specialists (private chefs, trainers, wellness practitioners) serving ${expansion.catchmentLabel}. No upfront fee; validated inquiries are routed up to your chosen monthly cap and confirmed by email.`
    : "For vetted local specialists (private chefs, trainers, wellness practitioners). $0 upfront and $50 CAD per validated inquiry up to your monthly cap.";
  const door2PanelNote = expansion
    ? `Contribute neighbourhood expertise across ${expansion.catchmentLabel} with no upfront fee. Validated inquiries route via Birch concierge QR up to your chosen monthly cap, with terms confirmed by email on editorial acceptance.`
    : "Contribute neighbourhood expertise at $0 upfront. Pay $50 CAD only for validated inquiries routed via Birch concierge QR, capped monthly.";
  const door2StandardPill = expansion
    ? "No Upfront Fee · Validated Inquiries Only"
    : "$0 Upfront · $50 CAD / Validated Inquiry";
  const door2PostalFit = expansion ? expansion.postalOrList : "M4W or M4T";
  const door2DedupeCopy = expansion
    ? "Repeat inquiries from the same reader within 30 days are never counted twice."
    : "Repeat inquiries from the same reader within 30 days are never billed twice.";
  const door2Trust = expansion
    ? "No upfront fee · Adjust or pause cap anytime · Curated acceptance"
    : "$0 upfront · Adjust or pause cap anytime · Curated acceptance";
  const pitchPlaceholder = expansion
    ? expansion.pitchPlaceholder
    : "Seasonal in-home tasting menus and weekly nutrition prep for Rosedale families";

  const sharedHidden = `
      <div class="rq-hp" aria-hidden="true">
        <label>Leave blank<input type="text" name="company_url" tabindex="-1" autocomplete="off"></label>
      </div>
      <input type="hidden" name="pub_slug" value="${esc(pubSlug)}">
      <input type="hidden" name="chapter" value="${esc(pubSlug)}">
      <input type="hidden" name="pub_issue" value="${esc(issue)}">
      <input type="hidden" name="qr_code" value="${esc(input.qrCode ?? "")}">
      <input type="hidden" name="br_click" value="${esc(input.brClick ?? "")}">
      <input type="hidden" name="utm_source" value="${esc(input.utmSource ?? "")}">
      <input type="hidden" name="utm_medium" value="${esc(input.utmMedium ?? "")}">
      <input type="hidden" name="utm_campaign" value="${esc(input.utmCampaign ?? "")}">`;

  const heroSpecsHtml = isRosedale
    ? `<div class="rq-hero-specs" aria-label="Issue 01 highlights">
        <div>
          <div class="rq-spec-v">5,000 doors</div>
          <div class="rq-spec-l">M4W &amp; M4T print routes</div>
        </div>
        <div>
          <div class="rq-spec-v">70 / 30</div>
          <div class="rq-spec-l">20 print pages + digital</div>
        </div>
        <div>
          <div class="rq-spec-v">Tracked QR</div>
          <div class="rq-spec-l">Permanent print attribution</div>
        </div>
      </div>`
    : expansion
      ? `<div class="rq-hero-specs" aria-label="${esc(expansion.name)} chapter highlights">
        <div>
          <div class="rq-spec-v">${esc(expansion.groundLevelHomes)} homes</div>
          <div class="rq-spec-l">Ground-level freehold · ${esc(expansion.postalDisplay)}</div>
        </div>
        <div>
          <div class="rq-spec-v">${esc(expansion.editorialSplitLabel)}</div>
          <div class="rq-spec-l">Print + digital · ${esc(expansion.preLaunchDropLabel)}</div>
        </div>
        <div>
          <div class="rq-spec-v">Tracked QR</div>
          <div class="rq-spec-l">Permanent print attribution</div>
        </div>
      </div>`
      : "";

  const showcaseHtml = isRosedale
    ? `<div class="rq-showcase" aria-label="The Birch, Rosedale Issue 01 editorial preview">
      <figure class="rq-cover-frame" style="margin:0">
        <div class="rq-cover-bar">
          <span class="rq-cover-mast">The Birch, <i>Rosedale</i></span>
          <span class="rq-cover-iss">01 · FEB 2027</span>
        </div>
        <div class="rq-cover-media">
          <img src="/editions/rosedale/01/assets/img/cover.jpg" alt="The Birch, Rosedale Issue 01 cover photograph in winter birch light" width="1200" height="1600" fetchpriority="high" decoding="async">
        </div>
        <figcaption class="rq-cover-foot">
          <span><span class="rq-dot" aria-hidden="true"></span>Print &amp; Digital</span>
          <span>M4W · M4T</span>
        </figcaption>
      </figure>
      <div class="rq-spread-col">
        <figure class="rq-spread-frame" style="margin:0">
          <div class="rq-spread-media">
            <img src="/editions/rosedale/01/assets/img/dinner.jpg" alt="Sunlit Rosedale dining table editorial spread from Issue 01" width="1600" height="900" decoding="async">
          </div>
          <figcaption class="rq-spread-cap"><strong>Issue 01 Spread</strong> · Local culture, dining, wellness &amp; escapes</figcaption>
        </figure>
        <div class="rq-folio-card">
          <div class="rq-folio-k">Archival Print · Companion Digital</div>
          <div class="rq-folio-t">14 editorial pages, 6 sponsor pages max</div>
          <p class="rq-folio-s">Labelled paid display with proof review before press.</p>
        </div>
      </div>
    </div>`
    : expansion
      ? `<div class="rq-showcase" aria-label="${esc(expansion.publicationTitle)} editorial preview">
      <figure class="rq-cover-frame" style="margin:0">
        <div class="rq-cover-bar">
          <span class="rq-cover-mast">The Birch, <i>${esc(expansion.name)}</i></span>
          <span class="rq-cover-iss">${esc(expansion.coverStamp)}</span>
        </div>
        <div class="rq-cover-media">
          <img src="${esc(expansion.showcase.cover.src)}" alt="${esc(expansion.showcase.cover.alt)}" width="${expansion.showcase.cover.width}" height="${expansion.showcase.cover.height}" fetchpriority="high" decoding="async" style="object-position:${esc(expansion.showcase.cover.objectPosition)}">
        </div>
        <figcaption class="rq-cover-foot">
          <span><span class="rq-dot" aria-hidden="true"></span>Print &amp; Digital</span>
          <span>${esc(expansion.postalPrefixes.join(" · "))}</span>
        </figcaption>
      </figure>
      <div class="rq-spread-col">
        <figure class="rq-spread-frame" style="margin:0">
          <div class="rq-spread-media">
            <img src="${esc(expansion.showcase.spread.src)}" alt="${esc(expansion.showcase.spread.alt)}" width="${expansion.showcase.spread.width}" height="${expansion.showcase.spread.height}" decoding="async" style="object-position:${esc(expansion.showcase.spread.objectPosition)}">
          </div>
          <figcaption class="rq-spread-cap"><strong>${esc(expansion.showcase.spread.captionLead)}</strong> · ${esc(expansion.showcase.spread.captionText)}</figcaption>
        </figure>
        <div class="rq-folio-card">
          <div class="rq-folio-k">2021 Census · ${esc(expansion.catchmentLabel)}</div>
          <div class="rq-folio-t">${esc(expansion.avgHomeValue)} avg home · ${esc(expansion.avgHhi)} avg HHI</div>
          <p class="rq-folio-s">${esc(expansion.groundLevelHomes)} ground-level freehold homes (${esc(expansion.occupiedDwellings)} occupied dwellings).</p>
        </div>
      </div>
    </div>`
      : "";

  const doorAMediaHtml = isRosedale
    ? `<div class="rq-door-media">
          <img src="/editions/rosedale/01/assets/img/objects.jpg" alt="Sunlit ceramic, linen, and craft flatlay representing luxury print spread placement" width="1600" height="1200" decoding="async" style="object-position:50% 48%">
        </div>`
    : expansion
      ? `<div class="rq-door-media">
          <img src="${esc(expansion.showcase.doorA.src)}" alt="${esc(expansion.showcase.doorA.alt)}" width="${expansion.showcase.doorA.width}" height="${expansion.showcase.doorA.height}" decoding="async" style="object-position:${esc(expansion.showcase.doorA.objectPosition)}">
        </div>`
      : "";

  const doorBMediaHtml = isRosedale
    ? `<div class="rq-door-media">
          <img src="/editions/rosedale/01/assets/img/cafe.jpg" alt="Neighbourhood artisan greeting a Rosedale resident across a sunlit marble counter" width="1600" height="900" decoding="async" style="object-position:50% 34%">
        </div>`
    : expansion
      ? `<div class="rq-door-media">
          <img src="${esc(expansion.showcase.doorB.src)}" alt="${esc(expansion.showcase.doorB.alt)}" width="${expansion.showcase.doorB.width}" height="${expansion.showcase.doorB.height}" decoding="async" style="object-position:${esc(expansion.showcase.doorB.objectPosition)}">
        </div>`
      : "";

  const galleryHtml = isRosedale
    ? `<section class="rq-sec" aria-labelledby="ed-gallery-title">
    <div class="rq-gallery-head">
      <div>
        <span class="rq-eyebrow"><span class="rq-dot rq-dot-bl" aria-hidden="true"></span>Editorial Quality</span>
        <h2 class="rq-h2" id="ed-gallery-title">Inside Issue 01 · Rosedale &amp; Moore Park</h2>
      </div>
      <p class="rq-gallery-sub">Bright natural photography and neighbourhood reporting across print and companion digital pages.</p>
    </div>
    <div class="rq-gallery">
      <figure class="rq-frame">
        <div class="rq-frame-media">
          <img src="/editions/rosedale/01/assets/img/home.jpg" alt="Sunlit Rosedale wellness room with tall sash windows and linen treatment bed" width="1600" height="1200" loading="lazy" decoding="async" style="object-position:50% 45%">
        </div>
        <figcaption class="rq-frame-cap">
          <span class="rq-frame-k">Wellness &amp; Recovery</span>
          <span class="rq-frame-line">Studios, physio, and in-home wellness across M4W &amp; M4T.</span>
        </figcaption>
      </figure>
      <figure class="rq-frame">
        <div class="rq-frame-media">
          <img src="/editions/rosedale/01/assets/img/brunch.jpg" alt="Bright marble brunch table with crusty sourdough, soft-boiled eggs, citrus salad, and matcha" width="1600" height="1200" loading="lazy" decoding="async" style="object-position:50% 50%">
        </div>
        <figcaption class="rq-frame-cap">
          <span class="rq-frame-k">Dining &amp; The Table</span>
          <span class="rq-frame-line">Blind sourdough tastings, seasonal recipes, and local counters.</span>
        </figcaption>
      </figure>
      <figure class="rq-frame">
        <div class="rq-frame-media">
          <img src="/editions/rosedale/01/assets/img/escape-parrot-cay.jpg" alt="Aerial view of COMO Parrot Cay beachfront pools and turquoise water from Issue 01 Escapes" width="1800" height="1200" loading="lazy" decoding="async" style="object-position:50% 55%">
        </div>
        <figcaption class="rq-frame-cap">
          <span class="rq-frame-k">Escapes &amp; Architecture</span>
          <span class="rq-frame-line">Four nonstop winter stays from Pearson alongside local real estate.</span>
        </figcaption>
      </figure>
    </div>
  </section>`
    : expansion
      ? `<section class="rq-sec" aria-labelledby="ed-gallery-title">
    <div class="rq-gallery-head">
      <div>
        <span class="rq-eyebrow"><span class="rq-dot rq-dot-bl" aria-hidden="true"></span>Editorial Quality</span>
        <h2 class="rq-h2" id="ed-gallery-title">Inside the 60/40 Format · ${esc(expansion.catchmentLabel)}</h2>
      </div>
      <p class="rq-gallery-sub">Bright natural photography and local neighbourhood reporting across print and companion digital pages.</p>
    </div>
    <div class="rq-gallery">
      ${expansion.showcase.gallery
        .map(
          (frame) => `<figure class="rq-frame">
        <div class="rq-frame-media">
          <img src="${esc(frame.src)}" alt="${esc(frame.alt)}" width="${frame.width}" height="${frame.height}" loading="lazy" decoding="async" style="object-position:${esc(frame.objectPosition)}">
        </div>
        <figcaption class="rq-frame-cap">
          <span class="rq-frame-k">${esc(frame.kicker)}</span>
          <span class="rq-frame-line">${esc(frame.line)}</span>
        </figcaption>
      </figure>`,
        )
        .join("")}
    </div>
  </section>

  <section class="rq-sec" aria-labelledby="ed-catchment-title">
    <div class="rq-chapter-box">
      <div class="rq-chapter-head">
        <div>
          <span class="rq-eyebrow" style="margin-bottom:6px"><span class="rq-dot" aria-hidden="true"></span>${esc(expansion.phaseLabel)}</span>
          <h2 class="rq-h2" id="ed-catchment-title" style="margin-bottom:4px">${esc(expansion.catchmentLabel)} Catchment &amp; Retail Strips</h2>
          <p class="rq-note">Verified 2021 Census benchmarks and commercial strips staged for ${esc(expansion.publicationTitle)}.</p>
        </div>
        <a class="rq-route-link" href="${esc(routesHref!)}">View route status &amp; strips <span aria-hidden="true">&rarr;</span></a>
      </div>
      <div class="rq-chapter-stats" aria-label="${esc(expansion.name)} 2021 Census snapshot">
        <div class="rq-chapter-stat">
          <div class="rq-chapter-stat-v">${esc(expansion.groundLevelHomes)}</div>
          <div class="rq-chapter-stat-l">Ground-level freehold homes (${esc(expansion.occupiedDwellings)} occupied dwellings)</div>
        </div>
        <div class="rq-chapter-stat">
          <div class="rq-chapter-stat-v">${esc(expansion.avgHomeValue)}</div>
          <div class="rq-chapter-stat-l">${esc(expansion.avgHomeValueLabel)}</div>
        </div>
        <div class="rq-chapter-stat">
          <div class="rq-chapter-stat-v">${esc(expansion.avgHhi)}</div>
          <div class="rq-chapter-stat-l">${esc(expansion.avgHhiLabel)}</div>
        </div>
        <div class="rq-chapter-stat">
          <div class="rq-chapter-stat-v">${esc(expansion.postalDisplay)}</div>
          <div class="rq-chapter-stat-l">Postal prefixes · ${esc(expansion.editorialSplitDetail)}</div>
        </div>
      </div>
      <div class="rq-strip-pills" aria-label="${esc(expansion.name)} retail strip corridors">
        ${expansion.retailStrips.map((s) => `<span class="rq-strip-pill">${esc(s.name)}</span>`).join("")}
      </div>
      <p class="rq-note">${esc(expansion.censusSourceNote)}</p>
    </div>
  </section>`
      : "";

  return `<!doctype html>
<html lang="en-CA">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(siteName)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(canonical)}">
${ogImg ? `<meta property="og:image" content="${esc(ogImg)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">` : ""}
<meta name="twitter:card" content="${ogImg ? "summary_large_image" : "summary"}">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
${ogImg ? `<meta name="twitter:image" content="${esc(ogImg)}">` : ""}
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,500;1,9..144,500&family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600&display=swap" rel="stylesheet">
<style>${REQUEST_PAGE_CSS}</style>
</head>
<body>
<header class="rq-head">
  <div class="rq-head-in">
    <a class="rq-brand" href="${brandHref}">
      <span class="rq-dot" aria-hidden="true"></span>
      <span class="rq-wordmark">The Birch, <i>${esc(region)}</i></span>
      <span class="rq-area">${esc(area)}</span>
    </a>
    <nav class="rq-nav" aria-label="Edition navigation">
      ${routesHref ? `<a href="${routesHref}">Route status</a>` : `<a href="${readerHref}">Digital edition</a>`}
      ${mediaKitHref ? `<a href="${mediaKitHref}">Media kit</a>` : ""}
      <a href="${requestHref}" aria-current="page">Request a place</a>
    </nav>
  </div>
</header>

<main class="rq-wrap">
  <section class="${hasShowcase ? "rq-hero-split" : "rq-hero"}" aria-labelledby="ed-hero-title">
    <div class="rq-hero-copy">
      <span class="rq-eyebrow"><span class="rq-dot" aria-hidden="true"></span>${esc(editionLabel)}</span>
      <h1 class="rq-h1" id="ed-hero-title">Friends of the Chapter</h1>
      <p class="rq-lede">${esc(heroLede)}</p>
      ${heroSpecsHtml}
    </div>
    ${showcaseHtml}
  </section>

  <section id="request-form" aria-labelledby="ed-doors-title">
    <h2 class="rq-doors-kicker" id="ed-doors-title">Choose your track</h2>
    <div class="rq-doors" role="tablist" aria-label="Partner and contributor tracks">
      <button
        type="button"
        class="rq-door"
        id="door-tab-a"
        role="tab"
        data-door="anchor_sponsor"
        tabindex="${activeTrack === "anchor_sponsor" ? "0" : "-1"}"
        aria-selected="${activeTrack === "anchor_sponsor" ? "true" : "false"}"
        aria-controls="door-panel-a"
      >
        ${doorAMediaHtml}
        <div class="rq-door-body">
          <div>
            <div class="rq-door-head">
              <span class="rq-pill rq-pill-em">Door 1 · Track A</span>
              <span class="rq-note" style="font-weight:600">By request only</span>
            </div>
            <div class="rq-door-title">Reserve Issue Space</div>
            <p class="rq-door-copy">${esc(door1Copy)}</p>
          </div>
          <div class="rq-door-foot">
            <span>Committed space · Category separation</span>
            <span class="rq-door-state" data-door-state="anchor_sponsor">${activeTrack === "anchor_sponsor" ? "Selected" : "Choose Door 1"} <span aria-hidden="true">&rarr;</span></span>
          </div>
        </div>
      </button>

      <button
        type="button"
        class="rq-door"
        id="door-tab-b"
        role="tab"
        data-door="specialist_contributor"
        tabindex="${activeTrack === "specialist_contributor" ? "0" : "-1"}"
        aria-selected="${activeTrack === "specialist_contributor" ? "true" : "false"}"
        aria-controls="door-panel-b"
      >
        ${doorBMediaHtml}
        <div class="rq-door-body">
          <div>
            <div class="rq-door-head">
              <span class="rq-pill rq-pill-bl">Door 2 · Track B</span>
              <span class="rq-note" style="font-weight:600">${esc(door2Badge)}</span>
            </div>
            <div class="rq-door-title">Local Specialist Contributor</div>
            <p class="rq-door-copy">${esc(door2Copy)}</p>
          </div>
          <div class="rq-door-foot">
            <span>4-point validation · 72-hour review</span>
            <span class="rq-door-state" data-door-state="specialist_contributor">${activeTrack === "specialist_contributor" ? "Selected" : "Choose Door 2"} <span aria-hidden="true">&rarr;</span></span>
          </div>
        </div>
      </button>
    </div>

    <div id="ed-form-status" style="margin-top:16px">${input.error ? `<p class="rq-status rq-status-err" role="alert">${esc(input.error)}</p>` : ""}</div>

    <div
      class="rq-panel"
      id="door-panel-a"
      role="tabpanel"
      aria-labelledby="door-tab-a"
      ${activeTrack === "anchor_sponsor" ? "" : "hidden"}
    >
      <div class="rq-panel-head">
        <h2 class="rq-h2">Request Issue Space</h2>
        <p class="rq-note">Share your preferred placement and issue. Our editorial team replies by email with availability, creative specs, and timing.</p>
      </div>

      <form class="rq-form" id="local-paper-request-form" method="post" action="${postHref}" data-thanks="${esc(thanksHref)}" data-track="anchor_sponsor">
        ${sharedHidden}
        <input type="hidden" name="track" value="anchor_sponsor">

        <div class="rq-field">
          <label>Placement interest</label>
          <div class="rq-option-grid" role="radiogroup" aria-label="Placement interest">
            <label class="rq-opt${placement === "half_page" ? " is-checked" : ""}">
              <input type="radio" name="placement_interest" value="half_page"${placement === "half_page" ? " checked" : ""} required>
              <div>
                <strong>Half Page</strong>
                <span>Limited committed spaces in print + digital</span>
              </div>
            </label>
            <label class="rq-opt${placement === "full_page" ? " is-checked" : ""}">
              <input type="radio" name="placement_interest" value="full_page"${placement === "full_page" ? " checked" : ""}>
              <div>
                <strong>Full Page</strong>
                <span>Dedicated page with category separation</span>
              </div>
            </label>
            <label class="rq-opt${placement === "advertorial" ? " is-checked" : ""}">
              <input type="radio" name="placement_interest" value="advertorial"${placement === "advertorial" ? " checked" : ""}>
              <div>
                <strong>Advertorial / One-Page Write-Up</strong>
                <span>Inquire within · Full editorial feature story</span>
              </div>
            </label>
          </div>
        </div>

        <div class="rq-row">
          <div class="rq-field">
            <label for="lp-company">Business name</label>
            <input id="lp-company" type="text" name="company" required maxlength="160" autocomplete="organization" inputmode="text" data-sync="company" value="${esc(v.company ?? "")}">
          </div>
          <div class="rq-field">
            <label for="lp-category">Category</label>
            <select id="lp-category" name="category" required>
              <option value="">Select a category</option>
              ${CATEGORIES.map((cat) => `<option value="${esc(cat)}"${v.category === cat ? " selected" : ""}>${esc(cat)}</option>`).join("")}
            </select>
          </div>
        </div>

        <div class="rq-row">
          <div class="rq-field">
            <label for="lp-issue">Preferred issue</label>
            <select id="lp-issue" name="preferred_issue" required>
              ${issueOptions.map((iss) => `<option value="${esc(iss)}"${preferredIssue === iss ? " selected" : ""}>${esc(iss)}</option>`).join("")}
            </select>
          </div>
          <div class="rq-field">
            <label>Preferred format</label>
            <div class="rq-radios" role="radiogroup" aria-label="Preferred format">
              <label class="rq-radio${fmt === "both" ? " is-checked" : ""}"><input type="radio" name="preferred_format" value="both"${fmt === "both" ? " checked" : ""} required> Both</label>
              <label class="rq-radio${fmt === "print" ? " is-checked" : ""}"><input type="radio" name="preferred_format" value="print"${fmt === "print" ? " checked" : ""}> Print</label>
              <label class="rq-radio${fmt === "digital" ? " is-checked" : ""}"><input type="radio" name="preferred_format" value="digital"${fmt === "digital" ? " checked" : ""}> Digital</label>
            </div>
          </div>
        </div>

        <div class="rq-row">
          <div class="rq-field">
            <label for="lp-name">Contact name</label>
            <input id="lp-name" type="text" name="name" required maxlength="120" autocomplete="name" inputmode="text" data-sync="name" value="${esc(v.name ?? "")}">
          </div>
          <div class="rq-field">
            <label for="lp-email">Email</label>
            <input id="lp-email" type="email" name="email" required maxlength="320" autocomplete="email" inputmode="email" autocapitalize="none" spellcheck="false" data-sync="email" value="${esc(v.email ?? "")}">
          </div>
        </div>

        <div class="rq-field">
          <label for="lp-phone">Phone <span style="font-weight:400;color:var(--rq-ag)">(optional)</span></label>
          <input id="lp-phone" type="tel" name="phone" maxlength="40" autocomplete="tel" inputmode="tel" data-sync="phone" placeholder="(416) 555-0140" value="${esc(v.phone ?? "")}">
        </div>

        <div class="rq-field">
          <label for="lp-message">Short note <span style="font-weight:400;color:var(--rq-ag)">(optional)</span></label>
          <textarea id="lp-message" name="message" maxlength="1000" inputmode="text" placeholder="Timing, category goals, or questions about editorial specs">${esc(v.message ?? "")}</textarea>
        </div>

        <label class="rq-check">
          <input type="checkbox" name="consent" value="true" required data-sync-check="consent"${v.consent ? " checked" : ""}>
          <span>I'd like to hear back by email about committed space in the edition. Unsubscribe any time.</span>
        </label>

        <div class="rq-cta-row">
          <button class="rq-cta" type="submit" id="lp-submit">Request issue space</button>
          <span class="rq-trust"><span class="rq-dot" aria-hidden="true"></span>No payment today · Curated editorial acceptance · Replies by email</span>
        </div>
      </form>
    </div>

    <div
      class="rq-panel"
      id="door-panel-b"
      role="tabpanel"
      aria-labelledby="door-tab-b"
      ${activeTrack === "specialist_contributor" ? "" : "hidden"}
    >
      <div class="rq-panel-head">
        <h2 class="rq-h2">Apply as a Local Specialist Contributor</h2>
        <p class="rq-note">${esc(door2PanelNote)}</p>
      </div>

      <div class="rq-standard" aria-label="4-point validation standard and review window">
        <div class="rq-standard-head">
          <strong style="font-size:13.5px;color:var(--rq-ink)">4-Point Validation Standard</strong>
          <span class="rq-pill rq-pill-bl">${esc(door2StandardPill)}</span>
        </div>
        <div class="rq-standard-grid">
          <div class="rq-standard-item"><span class="rq-standard-num" aria-hidden="true">1</span><div><strong>Verified contact:</strong> Real email and phone confirmed via gated Birch concierge QR forms.</div></div>
          <div class="rq-standard-item"><span class="rq-standard-num" aria-hidden="true">2</span><div><strong>Catchment postal code + intent:</strong> Reader confirms ${esc(door2PostalFit)} fit and service interest.</div></div>
          <div class="rq-standard-item"><span class="rq-standard-num" aria-hidden="true">3</span><div><strong>Single-contributor delivery only:</strong> Delivered solely to you, never shared or auctioned.</div></div>
          <div class="rq-standard-item"><span class="rq-standard-num" aria-hidden="true">4</span><div><strong>30-day dedupe:</strong> ${esc(door2DedupeCopy)}</div></div>
        </div>
        <div class="rq-standard-window">
          <strong>72-hour auto-approval window:</strong> Flag any out-of-scope inquiry within 72 hours before it counts toward your monthly cap; unflagged inquiries auto-approve cleanly.
        </div>
      </div>

      <form class="rq-form" id="local-paper-specialist-form" method="post" action="${postHref}" data-thanks="${esc(thanksHref)}" data-track="specialist_contributor">
        ${sharedHidden}
        <input type="hidden" name="track" value="specialist_contributor">
        <input type="hidden" name="preferred_format" value="both">

        <div class="rq-row">
          <div class="rq-field">
            <label for="sp-specialty">Specialty</label>
            <input id="sp-specialty" type="text" name="specialty" required maxlength="120" autocomplete="organization-title" inputmode="text" placeholder="Private chef, Pilates trainer, sports physio, skin specialist" value="${esc(v.specialty ?? "")}">
          </div>
          <div class="rq-field">
            <label for="sp-company">Practice or business name <span style="font-weight:400;color:var(--rq-ag)">(optional)</span></label>
            <input id="sp-company" type="text" name="company" maxlength="160" autocomplete="organization" inputmode="text" data-sync="company" placeholder="Your practice or studio name" value="${esc(v.company ?? "")}">
          </div>
        </div>

        <div class="rq-field">
          <div class="rq-field-meta">
            <label for="sp-pitch">1-line expertise pitch</label>
            <span id="sp-pitch-count">${(v.expertise_pitch ?? "").length} / 180</span>
          </div>
          <input id="sp-pitch" type="text" name="expertise_pitch" required maxlength="180" inputmode="text" placeholder="${esc(pitchPlaceholder)}" value="${esc(v.expertise_pitch ?? "")}">
        </div>

        <div class="rq-field">
          <label>Monthly inquiry cap</label>
          <div class="rq-option-grid" role="radiogroup" aria-label="Monthly inquiry cap">
            <label class="rq-opt rq-opt-bl${inquiryCap === 5 ? " is-checked" : ""}">
              <input type="radio" name="monthly_inquiry_cap" value="5"${inquiryCap === 5 ? " checked" : ""} required>
              <div>
                <strong>5 / month</strong>
                <span>Up to 5 validated inquiries per month</span>
              </div>
            </label>
            <label class="rq-opt rq-opt-bl${inquiryCap === 10 ? " is-checked" : ""}">
              <input type="radio" name="monthly_inquiry_cap" value="10"${inquiryCap === 10 ? " checked" : ""}>
              <div>
                <strong>10 / month</strong>
                <span>Up to 10 validated inquiries per month</span>
              </div>
            </label>
            <label class="rq-opt rq-opt-bl${inquiryCap === 20 ? " is-checked" : ""}">
              <input type="radio" name="monthly_inquiry_cap" value="20"${inquiryCap === 20 ? " checked" : ""}>
              <div>
                <strong>20 / month</strong>
                <span>Up to 20 validated inquiries per month</span>
              </div>
            </label>
          </div>
        </div>

        <div class="rq-row">
          <div class="rq-field">
            <label for="sp-name">Contact name</label>
            <input id="sp-name" type="text" name="name" required maxlength="120" autocomplete="name" inputmode="text" data-sync="name" value="${esc(v.name ?? "")}">
          </div>
          <div class="rq-field">
            <label for="sp-email">Email</label>
            <input id="sp-email" type="email" name="email" required maxlength="320" autocomplete="email" inputmode="email" autocapitalize="none" spellcheck="false" data-sync="email" value="${esc(v.email ?? "")}">
          </div>
        </div>

        <div class="rq-row">
          <div class="rq-field">
            <label for="sp-phone">Phone <span style="font-weight:400;color:var(--rq-ag)">(optional)</span></label>
            <input id="sp-phone" type="tel" name="phone" maxlength="40" autocomplete="tel" inputmode="tel" data-sync="phone" placeholder="(416) 555-0190" value="${esc(v.phone ?? "")}">
          </div>
          <div class="rq-field">
            <label for="sp-website">Website or Instagram <span style="font-weight:400;color:var(--rq-ag)">(optional)</span></label>
            <input id="sp-website" type="text" name="website" maxlength="240" autocomplete="url" inputmode="url" autocapitalize="none" spellcheck="false" placeholder="yourpractice.ca or @handle" value="${esc(v.website ?? "")}">
          </div>
        </div>

        <label class="rq-check">
          <input type="checkbox" name="consent" value="true" required data-sync-check="consent"${v.consent ? " checked" : ""}>
          <span>I'd like to hear back by email about contributing as a Local Specialist. Unsubscribe any time.</span>
        </label>

        <div class="rq-cta-row">
          <button class="rq-cta rq-cta-bl" type="submit" id="sp-submit">Apply as a local specialist</button>
          <span class="rq-trust"><span class="rq-dot rq-dot-bl" aria-hidden="true"></span>${esc(door2Trust)}</span>
        </div>
      </form>
    </div>
  </section>

  ${galleryHtml}

  <section class="rq-sec" aria-labelledby="ed-includes-title">
    <h2 class="rq-h2" id="ed-includes-title">What a place includes</h2>
    <div class="rq-grid rq-grid-3" style="margin-top:14px">
      <div class="rq-card">
        <h3 class="rq-h3">Print page</h3>
        <p class="rq-note">A dedicated page or module printed in the neighbourhood issue, clearly labelled as paid display.</p>
      </div>
      <div class="rq-card">
        <h3 class="rq-h3">Digital edition placement</h3>
        <p class="rq-note">Matching placement inside the companion digital edition for readers who scan into the issue.</p>
      </div>
      <div class="rq-card">
        <h3 class="rq-h3">Tracked QR with a scan report</h3>
        <p class="rq-note">A permanent print QR code tied to your placement, with aggregate scan and response reporting.</p>
      </div>
    </div>
  </section>

  <section class="rq-sec" aria-labelledby="ed-how-title">
    <h2 class="rq-h2" id="ed-how-title">How it works</h2>
    <div class="rq-grid rq-grid-4" style="margin-top:14px">
      <div class="rq-card">
        <div class="rq-step-num">1</div>
        <h3 class="rq-h3">Choose your door</h3>
        <p class="rq-note">Request issue space under Track A or apply as a Local Specialist under Track B.</p>
      </div>
      <div class="rq-card">
        <div class="rq-step-num">2</div>
        <h3 class="rq-h3">We reply by email</h3>
        <p class="rq-note">Our editorial team replies directly with availability, category separation, and timing.</p>
      </div>
      <div class="rq-card">
        <div class="rq-step-num">3</div>
        <h3 class="rq-h3">Artwork and proof</h3>
        <p class="rq-note">Review your page proof and permanent print QR code before anything goes to press.</p>
      </div>
      <div class="rq-card">
        <div class="rq-step-num">4</div>
        <h3 class="rq-h3">Live in print &amp; digital</h3>
        <p class="rq-note">Your placement runs in the issue alongside companion digital attribution reporting.</p>
      </div>
    </div>
  </section>
</main>

<footer class="rq-foot">
  <div class="rq-foot-in">
    <div>Published by BirchReserve.Net · Requests only; our team replies by email. <a href="${requestHref}">Partner inquiries</a> · ${mediaKitHref ? `<a href="${mediaKitHref}">Media kit</a> · ` : ""}${routesHref ? `<a href="${routesHref}">Route status</a>` : `<a href="${readerHref}">Digital edition</a>`}</div>
    <div>Digital edition. Publisher legal imprint and mailing address finalized prior to print.${isRosedale ? " COMO Parrot Cay photograph: Courtesy of COMO Hotels and Resorts." : ""}</div>
  </div>
</footer>

<script>
(function(){
  var tabA = document.getElementById("door-tab-a");
  var tabB = document.getElementById("door-tab-b");
  var panelA = document.getElementById("door-panel-a");
  var panelB = document.getElementById("door-panel-b");
  var formA = document.getElementById("local-paper-request-form");
  var formB = document.getElementById("local-paper-specialist-form");
  var status = document.getElementById("ed-form-status");
  var stateA = document.querySelector('[data-door-state="anchor_sponsor"]');
  var stateB = document.querySelector('[data-door-state="specialist_contributor"]');
  var pitchInput = document.getElementById("sp-pitch");
  var pitchCount = document.getElementById("sp-pitch-count");
  var currentTrack = ${JSON.stringify(activeTrack)};

  function syncSharedFields(fromForm, toForm) {
    if (!fromForm || !toForm) return;
    var keys = ["company", "name", "email", "phone"];
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var src = fromForm.querySelector('[data-sync="' + k + '"]');
      var dst = toForm.querySelector('[data-sync="' + k + '"]');
      if (src && dst && dst.value !== src.value) {
        dst.value = src.value;
      }
    }
    var srcChk = fromForm.querySelector('[data-sync-check="consent"]');
    var dstChk = toForm.querySelector('[data-sync-check="consent"]');
    if (srcChk && dstChk) dstChk.checked = srcChk.checked;
  }

  function wireLiveSync(fromForm, toForm) {
    if (!fromForm || !toForm) return;
    var synced = fromForm.querySelectorAll("[data-sync]");
    for (var i = 0; i < synced.length; i++) {
      synced[i].addEventListener("input", function(ev) {
        var k = ev.target.getAttribute("data-sync");
        var dst = toForm.querySelector('[data-sync="' + k + '"]');
        if (dst && dst.value !== ev.target.value) dst.value = ev.target.value;
      });
    }
    var chk = fromForm.querySelector('[data-sync-check="consent"]');
    if (chk) {
      chk.addEventListener("change", function() {
        var dst = toForm.querySelector('[data-sync-check="consent"]');
        if (dst) dst.checked = chk.checked;
      });
    }
  }

  function syncUrl(track) {
    if (!window.history || !window.history.replaceState || !window.URL) return;
    try {
      var u = new URL(window.location.href);
      u.searchParams.set("track", track);
      if (track === "anchor_sponsor" && formA) {
        var sel = formA.querySelector('input[name="placement_interest"]:checked');
        if (sel && sel.value) u.searchParams.set("placement_interest", sel.value);
      } else {
        u.searchParams.delete("placement_interest");
      }
      window.history.replaceState(null, "", u.pathname + (u.search ? u.search : "") + u.hash);
    } catch (_e) {}
  }

  function syncRadioGroupClasses(form) {
    if (!form) return;
    var labels = form.querySelectorAll(".rq-opt, .rq-radio");
    for (var i = 0; i < labels.length; i++) {
      var inp = labels[i].querySelector('input[type="radio"]');
      if (inp) labels[i].classList.toggle("is-checked", inp.checked);
    }
  }

  function setDoor(track, opts) {
    var isB = track === "specialist_contributor";
    if (track !== currentTrack) {
      syncSharedFields(currentTrack === "specialist_contributor" ? formB : formA, isB ? formB : formA);
    }
    currentTrack = isB ? "specialist_contributor" : "anchor_sponsor";
    if (tabA) {
      tabA.setAttribute("aria-selected", isB ? "false" : "true");
      tabA.setAttribute("tabindex", isB ? "-1" : "0");
    }
    if (tabB) {
      tabB.setAttribute("aria-selected", isB ? "true" : "false");
      tabB.setAttribute("tabindex", isB ? "0" : "-1");
    }
    if (stateA) stateA.innerHTML = (isB ? "Choose Door 1" : "Selected") + ' <span aria-hidden="true">&rarr;</span>';
    if (stateB) stateB.innerHTML = (isB ? "Selected" : "Choose Door 2") + ' <span aria-hidden="true">&rarr;</span>';
    if (panelA) panelA.hidden = isB;
    if (panelB) panelB.hidden = !isB;
    if (status) status.innerHTML = "";
    if (!opts || opts.updateUrl !== false) syncUrl(currentTrack);
    if (opts && opts.focusTab) {
      var targetTab = isB ? tabB : tabA;
      if (targetTab) targetTab.focus();
    }
  }

  if (tabA) tabA.addEventListener("click", function(){ setDoor("anchor_sponsor"); });
  if (tabB) tabB.addEventListener("click", function(){ setDoor("specialist_contributor"); });

  function onTabKeydown(ev) {
    if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
      ev.preventDefault();
      setDoor(currentTrack === "anchor_sponsor" ? "specialist_contributor" : "anchor_sponsor", { focusTab: true });
    } else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") {
      ev.preventDefault();
      setDoor(currentTrack === "specialist_contributor" ? "anchor_sponsor" : "specialist_contributor", { focusTab: true });
    } else if (ev.key === "Home") {
      ev.preventDefault();
      setDoor("anchor_sponsor", { focusTab: true });
    } else if (ev.key === "End") {
      ev.preventDefault();
      setDoor("specialist_contributor", { focusTab: true });
    }
  }
  if (tabA) tabA.addEventListener("keydown", onTabKeydown);
  if (tabB) tabB.addEventListener("keydown", onTabKeydown);

  wireLiveSync(formA, formB);
  wireLiveSync(formB, formA);

  if (formA) {
    formA.addEventListener("change", function(ev) {
      syncRadioGroupClasses(formA);
      if (ev.target && ev.target.name === "placement_interest" && currentTrack === "anchor_sponsor") {
        syncUrl("anchor_sponsor");
      }
    });
  }
  if (formB) {
    formB.addEventListener("change", function() { syncRadioGroupClasses(formB); });
  }
  if (pitchInput && pitchCount) {
    pitchInput.addEventListener("input", function() {
      pitchCount.textContent = pitchInput.value.length + " / 180";
    });
  }

  function wireForm(formId, btnId) {
    var form = document.getElementById(formId);
    var btn = document.getElementById(btnId);
    if (!form || !window.fetch) return;
    var defaultLabel = btn ? btn.textContent : "";
    form.addEventListener("submit", function(ev){
      ev.preventDefault();
      if (typeof form.reportValidity === "function" && !form.reportValidity()) return;
      var fd = new FormData(form);
      var track = String(fd.get("track") || form.getAttribute("data-track") || "anchor_sponsor");
      var fields = {
        track: track,
        consent: fd.get("consent") ? "true" : "",
        qr_code: String(fd.get("qr_code") || ""),
        br_click: String(fd.get("br_click") || ""),
        pub_slug: String(fd.get("pub_slug") || ""),
        chapter: String(fd.get("chapter") || fd.get("pub_slug") || ""),
        pub_issue: String(fd.get("pub_issue") || ""),
        preferred_format: String(fd.get("preferred_format") || "both")
      };
      if (track === "specialist_contributor") {
        fields.specialty = String(fd.get("specialty") || "");
        fields.category = fields.specialty;
        fields.expertise_pitch = String(fd.get("expertise_pitch") || "");
        fields.monthly_inquiry_cap = String(fd.get("monthly_inquiry_cap") || "");
      } else {
        fields.category = String(fd.get("category") || "");
        fields.placement_interest = String(fd.get("placement_interest") || "");
        fields.preferred_issue = String(fd.get("preferred_issue") || "");
      }
      var payload = {
        kind: "local_paper_request",
        track: track,
        company: String(fd.get("company") || ""),
        name: String(fd.get("name") || ""),
        email: String(fd.get("email") || ""),
        phone: String(fd.get("phone") || ""),
        website: String(fd.get("website") || ""),
        message: track === "specialist_contributor" ? String(fd.get("expertise_pitch") || "") : String(fd.get("message") || ""),
        company_url: String(fd.get("company_url") || ""),
        path: window.location.pathname,
        fields: fields,
        utm: {
          utm_source: String(fd.get("utm_source") || ""),
          utm_medium: String(fd.get("utm_medium") || ""),
          utm_campaign: String(fd.get("utm_campaign") || "")
        }
      };
      if (btn) {
        btn.disabled = true;
        btn.textContent = "Sending...";
      }
      if (status) status.innerHTML = "";
      fetch("/v1/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      }).then(function(r){ return r.json().then(function(d){ return { ok: r.ok, d: d }; }); })
        .then(function(res){
          if (res.ok && res.d && res.d.ok) {
            window.location.assign(form.getAttribute("data-thanks") || "/editions/${encodeURIComponent(pubSlug)}/${encodeURIComponent(issue)}/thanks?kind=request");
          } else {
            if (btn) { btn.disabled = false; btn.textContent = defaultLabel; }
            if (status) {
              status.innerHTML = '<p class="rq-status rq-status-err" role="alert">' + String((res.d && res.d.error) || "Please check your details and try again.").replace(/</g, "&lt;") + '</p>';
              status.scrollIntoView({ behavior: "smooth", block: "nearest" });
            }
          }
        })
        .catch(function(){
          if (btn) { btn.disabled = false; btn.textContent = defaultLabel; }
          if (status) {
            status.innerHTML = '<p class="rq-status rq-status-err" role="alert">Could not send right now. Please try again.</p>';
            status.scrollIntoView({ behavior: "smooth", block: "nearest" });
          }
        });
    });
  }

  wireForm("local-paper-request-form", "lp-submit");
  wireForm("local-paper-specialist-form", "sp-submit");
})();
</script>
</body>
</html>`;
}

export type ReaderEditionInput = {
  pubSlug: string;
  issue: string;
  qrCode?: string;
  brClick?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  signupError?: string;
  signupValues?: {
    first_name?: string;
    email?: string;
    postal_code?: string;
    consent?: boolean;
  };
};

/** GET /editions/:pubSlug/:issue — isolated digital reader edition fallback wired with /ads/embed.js. */
export function renderReaderEditionPage(input: ReaderEditionInput): string {
  const { pubSlug, issue } = input;
  const region = workingRegionLabel(pubSlug);
  const slotP08 = `pub-${pubSlug}-${issue}.p08`;
  const slotP09 = `pub-${pubSlug}-${issue}.p09`;
  const signupHref = `/editions/${encodeURIComponent(pubSlug)}/${encodeURIComponent(issue)}/signup`;
  const requestHref = `/editions/${encodeURIComponent(pubSlug)}/request`;
  const sv = input.signupValues ?? {};

  const body = `
<section aria-labelledby="ed-reader-title">
  <span class="ed-eyebrow">${esc(region)} · Issue ${esc(issue)} · Digital Edition</span>
  <h1 class="ed-h1" id="ed-reader-title">${esc(region)} Digital Edition · Issue ${esc(issue)}</h1>
  <p class="ed-lede">Companion pages, local notes, and neighbourhood extras for readers of Issue ${esc(issue)}.</p>
</section>

<section class="ed-sec" aria-labelledby="ed-chapters-title">
  <h2 class="ed-h2" id="ed-chapters-title">In this issue</h2>
  <div class="ed-grid ed-grid-2">
    <article class="ed-card">
      <span class="ed-pill">Pages 01 to 04</span>
      <h3 class="ed-h3" style="margin-top:10px">Neighbourhood notes &amp; permit map</h3>
      <p class="ed-note" style="margin-top:0;color:var(--br-ink-2)">Local planning notices, street-level notes, and the companion permit lookup for readers who scanned from the print pages.</p>
    </article>
    <article class="ed-card">
      <span class="ed-pill">Pages 05 to 08</span>
      <h3 class="ed-h3" style="margin-top:10px">After Nine &amp; community guide</h3>
      <p class="ed-note" style="margin-top:0;color:var(--br-ink-2)">Evening spots, neighbourhood recommendations, and reader notes collected for the chapter.</p>
    </article>
  </div>
</section>

<section class="ed-sec" id="gated-extras" aria-labelledby="ed-extras-title">
  <div class="ed-card">
    <span class="ed-pill">Reader list</span>
    <h2 class="ed-h2" id="ed-extras-title" style="margin-top:10px">Get the monthly edition</h2>
    <p class="ed-sub" style="margin-bottom:14px">${esc(EDITION_SIGNUP_PURPOSE)}</p>
    ${input.signupError ? `<p class="ed-status ed-status-err" role="alert">${esc(input.signupError)}</p>` : ""}
    <form class="ed-form" method="post" action="${signupHref}">
      <div class="ed-hp" aria-hidden="true">
        <label>Leave blank<input type="text" name="company_url" tabindex="-1" autocomplete="off"></label>
      </div>
      <input type="hidden" name="qr_code" value="${esc(input.qrCode ?? "")}">
      <input type="hidden" name="br_click" value="${esc(input.brClick ?? "")}">
      <input type="hidden" name="utm_source" value="${esc(input.utmSource ?? "")}">
      <input type="hidden" name="utm_medium" value="${esc(input.utmMedium ?? "")}">
      <input type="hidden" name="utm_campaign" value="${esc(input.utmCampaign ?? "")}">
      <div class="ed-row">
        <div class="ed-field">
          <label for="ed-reader-first-name">First name</label>
          <input id="ed-reader-first-name" type="text" name="first_name" required maxlength="80" autocomplete="given-name" inputmode="text" value="${esc(sv.first_name ?? "")}">
        </div>
        <div class="ed-field">
          <label for="ed-reader-postal">Postal code</label>
          <input id="ed-reader-postal" type="text" name="postal_code" required maxlength="10" autocomplete="postal-code" inputmode="text" autocapitalize="characters" placeholder="M4W 1A8" value="${esc(sv.postal_code ?? "")}">
        </div>
      </div>
      <div class="ed-field">
        <label for="ed-reader-email">Email</label>
        <input id="ed-reader-email" type="email" name="email" required maxlength="320" autocomplete="email" inputmode="email" autocapitalize="none" spellcheck="false" placeholder="you@example.com" value="${esc(sv.email ?? "")}">
      </div>
      <label class="ed-check">
        <input type="checkbox" name="consent" value="true" required${sv.consent ? " checked" : ""}>
        <span>Yes, send me the monthly publication and occasional updates on what is happening in my neighbourhood.</span>
      </label>
      <div>
        <button class="ed-cta" type="submit">Subscribe</button>
      </div>
    </form>
    <p class="ed-note">Unsubscribe any time.</p>
  </div>
</section>

<section class="ed-sec" aria-labelledby="ed-display-title">
  <h2 class="ed-h2" id="ed-display-title">Featured placements</h2>
  <p class="ed-note" style="margin-top:0;margin-bottom:16px">Paid display is always labelled, and so are our own brands.</p>
  <div class="ed-grid ed-grid-2">
    <div class="ed-slot-box">
      <div class="ed-slot-head">
        <span class="ed-pill ed-pill-paid">Paid placement</span>
        <span class="ed-note" style="margin:0">Opt-in sponsor slot</span>
      </div>
      <div data-br-slot="${esc(slotP08)}" data-br-format="landscape,card,mrec"></div>
      <p class="ed-note">Sponsor slots appear only where a local partner has opted into this issue.</p>
    </div>
    <div class="ed-slot-box">
      <div class="ed-slot-head">
        <span class="ed-pill ed-pill-house">House brand</span>
        <span class="ed-note" style="margin:0">Edition partner</span>
      </div>
      <div data-br-slot="${esc(slotP09)}" data-br-format="landscape,card,leaderboard"></div>
      <p class="ed-note">House brand placements are labelled clearly alongside editorial pages.</p>
    </div>
  </div>
</section>

<section class="ed-sec" aria-label="Partner inquiries">
  <p class="ed-note">Partner inquiries: <a href="${requestHref}">birchreserve.net/editions/${esc(pubSlug)}/request</a></p>
</section>`;

  const scripts = `<script async src="/ads/embed.js"></script>`;

  return editionShell({
    title: `${region} Digital Edition · Issue ${issue} · Birch Reserve`,
    pubSlug,
    issue,
    active: "reader",
    body,
    scripts,
  });
}

/** GET /editions/:pubSlug/:issue/thanks : confirmation after a request or reader signup (noindex). */
export function renderEditionThanksPage(input: { pubSlug: string; issue: string; kind: "request" | "reader" }): string {
  const { pubSlug, issue, kind } = input;
  const expansion = getBirchExpansionChapter(pubSlug);
  const region = expansion ? expansion.name : workingRegionLabel(pubSlug);
  const readerHref = `/editions/${encodeURIComponent(pubSlug)}/${encodeURIComponent(issue)}`;
  const requestHref = expansion
    ? `/thebirch/${encodeURIComponent(expansion.slug)}/request`
    : `/editions/${encodeURIComponent(pubSlug)}/request`;
  const routesHref = expansion ? `/thebirch/${encodeURIComponent(expansion.slug)}/routes` : null;

  const body = kind === "reader"
    ? `<section class="ed-card" style="max-width:620px;margin:24px auto">
  <span class="ed-eyebrow">${esc(region)} · Issue ${esc(issue)}</span>
  <h1 class="ed-h1" style="font-size:32px">You're on the reader list</h1>
  <p class="ed-lede" style="font-size:16px">Thanks for signing up. Companion notes and edition updates will arrive by email. Free, and you can unsubscribe any time.</p>
  <p style="margin-top:22px"><a class="ed-cta" href="${routesHref ?? readerHref}">${routesHref ? `View ${esc(region)} route status` : "Return to the digital edition"}</a></p>
</section>`
    : `<section class="ed-card" style="max-width:620px;margin:24px auto">
  <span class="ed-eyebrow">${esc(region)} · Friends of the Chapter</span>
  <h1 class="ed-h1" style="font-size:32px">Request received</h1>
  <p class="ed-lede" style="font-size:16px">Thank you. Our team reviews every placement inquiry by hand and replies by email with available formats and next steps.</p>
  <p class="ed-note">No payment is taken online. Nothing runs until you review and approve your proof.</p>
  <p style="margin-top:22px;display:flex;gap:12px;flex-wrap:wrap"><a class="ed-cta" href="${routesHref ?? readerHref}">${routesHref ? `View ${esc(region)} route status` : "View the digital edition"}</a><a class="ed-nav" style="display:inline-flex;align-items:center;padding:0 12px;font-size:14px" href="${requestHref}">Submit another request</a></p>
</section>`;

  return editionShell({
    title: `${kind === "reader" ? "Signed up" : "Request received"} · ${region} Edition · Birch Reserve`,
    pubSlug,
    issue,
    active: "thanks",
    body,
  });
}

/** Isolated 404 page returned when the draft-preview gate rejects a request (never links to `/` or `/buy`). */
export function renderEditionNotFoundPage(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Edition not available</title>
<style>${EDITION_CSS}</style>
</head>
<body>
<main class="ed-wrap" style="max-width:560px;padding-top:72px">
  <div class="ed-card">
    <span class="ed-eyebrow">Draft preview</span>
    <h1 class="ed-h1" style="font-size:28px">This edition is not public yet</h1>
    <p class="ed-note" style="margin-top:0;color:var(--br-ink-2)">Access requires a preview token until launch is approved.</p>
  </div>
</main>
</body>
</html>`;
}

const MEDIA_KIT_CSS = `${EDITION_CSS}
:root{--mk-paper:#FAF9F6;--mk-ink:#0F172A;--mk-em:#00B863;--mk-bl:#0091DA;--mk-si:#94A3B8;--mk-ag:#64748B;--mk-line:#E2E8F0}
html,body{background:var(--mk-paper);color:var(--mk-ink);overflow-x:clip}
a{color:var(--mk-ink)}
.mk-head{position:sticky;top:0;z-index:20;background:rgba(250,249,246,.96);backdrop-filter:blur(8px);border-bottom:1px solid rgba(148,163,184,.45)}
.mk-head-in{max-width:1040px;margin:0 auto;padding:10px 20px;min-height:60px;display:flex;align-items:center;justify-content:space-between;gap:10px 18px;flex-wrap:wrap}
.mk-brand{display:flex;align-items:center;gap:10px;flex-wrap:wrap;text-decoration:none}
.mk-dot{display:inline-block;width:8px;height:8px;border-radius:999px;background:var(--mk-em);flex:0 0 auto}
.mk-dot-bl{background:var(--mk-bl)}
.mk-wordmark{font-family:var(--br-serif);font-size:20px;line-height:1.1;color:var(--mk-ink);font-weight:500}
.mk-wordmark i{font-style:italic}
.mk-tag{font-size:11px;font-weight:600;letter-spacing:.16em;text-transform:uppercase;color:var(--mk-ag)}
.mk-nav{display:flex;align-items:center;gap:4px 8px;flex-wrap:wrap}
.mk-nav a{display:inline-flex;align-items:center;min-height:40px;padding:0 11px;border-radius:6px;font-size:13px;font-weight:500;color:var(--mk-ag);text-decoration:none;white-space:nowrap}
.mk-nav a:hover{background:#EEECE6;color:var(--mk-ink)}
.mk-nav a[aria-current=page]{color:var(--mk-ink);font-weight:600;box-shadow:inset 0 -2px 0 var(--mk-em)}
.mk-nav a.mk-nav-cta{background:var(--mk-ink);color:#fff;font-weight:600;padding:0 14px}
.mk-nav a.mk-nav-cta:hover{background:#1E293B;color:#fff}
.mk-wrap{max-width:1040px;margin:0 auto;padding:36px 20px 72px}
.mk-eyebrow{display:inline-flex;align-items:center;gap:8px;font-size:11px;font-weight:600;letter-spacing:.16em;text-transform:uppercase;color:var(--mk-ag);margin-bottom:12px}
.mk-h1{font-family:var(--br-serif);font-size:clamp(34px,5.2vw,54px);line-height:1.06;font-weight:500;margin:0 0 14px;letter-spacing:-.02em;color:var(--mk-ink)}
.mk-h1 i{font-style:italic}
.mk-h2{font-family:var(--br-serif);font-size:clamp(24px,3.2vw,34px);line-height:1.15;font-weight:500;margin:0 0 8px;color:var(--mk-ink);letter-spacing:-.015em}
.mk-h3{font-size:16px;font-weight:600;margin:0 0 6px;color:var(--mk-ink)}
.mk-lede{font-size:17px;line-height:1.58;color:var(--mk-ag);max-width:680px;margin:0 0 22px}
.mk-actions{display:flex;flex-wrap:wrap;gap:10px 12px;align-items:center}
.mk-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 20px;border-radius:999px;font-size:14px;font-weight:600;text-decoration:none;border:1.5px solid var(--mk-ink);transition:background .15s,color .15s,border-color .15s}
.mk-btn-pri{background:var(--mk-ink);color:#fff}
.mk-btn-pri:hover{background:#1E293B}
.mk-btn-em{background:var(--mk-em);color:#fff;border-color:var(--mk-em)}
.mk-btn-em:hover{background:#009952;border-color:#009952}
.mk-btn-sec{background:#fff;color:var(--mk-ink);border-color:rgba(15,23,42,.28)}
.mk-btn-sec:hover{border-color:var(--mk-ink);background:#F1F5F9}
.mk-btn-ghost{border-color:transparent;color:var(--mk-ag);padding:0 8px}
.mk-btn-ghost:hover{color:var(--mk-ink)}
.mk-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-top:28px}
.mk-stat{background:#fff;border:1px solid rgba(148,163,184,.45);border-radius:10px;padding:18px 16px}
.mk-stat-v{font-family:var(--br-serif);font-size:clamp(24px,3vw,32px);line-height:1.1;color:var(--mk-ink);font-weight:500}
.mk-stat-l{font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:.08em;color:var(--mk-ink);margin-top:6px}
.mk-stat-s{font-size:12.5px;color:var(--mk-ag);margin-top:4px;line-height:1.4}
.mk-sec{margin-top:52px;padding-top:36px;border-top:1px solid rgba(148,163,184,.4)}
.mk-sechead{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:12px 24px;margin-bottom:22px}
.mk-secdeck{font-size:14.5px;color:var(--mk-ag);max-width:520px;margin:0}
.mk-grid{display:grid;gap:16px}
.mk-grid-2{grid-template-columns:repeat(2,minmax(0,1fr))}
.mk-grid-3{grid-template-columns:repeat(3,minmax(0,1fr))}
.mk-grid-4{grid-template-columns:repeat(4,minmax(0,1fr))}
.mk-map-layout{display:grid;grid-template-columns:minmax(0,1.02fr) minmax(0,1.08fr);gap:24px;align-items:start}
.mk-card{background:#fff;border:1px solid rgba(148,163,184,.45);border-radius:10px;padding:22px}
.mk-card-ink{background:var(--mk-ink);color:#FAF9F6;border-color:var(--mk-ink)}
.mk-card-ink .mk-h2,.mk-card-ink .mk-h3{color:#FAF9F6}
.mk-card-ink .mk-muted{color:#CBD5E1}
.mk-muted{font-size:13.5px;color:var(--mk-ag);margin:0;line-height:1.55}
.mk-fine{font-size:12px;color:var(--mk-ag);margin:12px 0 0;line-height:1.55}
.mk-pill{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;border:1px solid rgba(148,163,184,.5);background:#FAF9F6;color:var(--mk-ink)}
.mk-pill-em{background:#ECFDF5;border-color:#A7F3D0;color:#065F46}
.mk-pill-bl{background:#F0F9FF;border-color:#BAE6FD;color:#075985}
.mk-pill-warn{background:#FFFBEB;border-color:#FDE68A;color:#92400E}
.mk-map-frame{background:#fff;border:1px solid rgba(148,163,184,.5);border-radius:10px;padding:14px}
.mk-map-svg{display:block;width:100%;max-width:100%;height:auto;border-radius:6px;background:#FAF9F6;border:1px solid #E2E8F0}
.mk-legend{display:flex;flex-wrap:wrap;gap:8px 14px;margin-top:12px;padding-top:12px;border-top:1px solid #E2E8F0;font-size:12px;color:var(--mk-ag)}
.mk-legend-item{display:inline-flex;align-items:center;gap:6px}
.mk-swatch{width:14px;height:10px;border-radius:2px;display:inline-block;flex:0 0 auto}
.mk-swatch-dash{width:18px;height:0;border-top:2px dashed #0091DA;display:inline-block;flex:0 0 auto}
.mk-swatch-dot{width:11px;height:11px;border-radius:999px;background:#0091DA;border:2px solid #FAF9F6;box-shadow:0 0 0 1.5px #0091DA;display:inline-block;flex:0 0 auto}
.mk-kpi-strip{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-bottom:14px}
.mk-kpi{border-top:2.5px solid var(--mk-em);padding-top:10px}
.mk-kpi-v{font-family:var(--br-serif);font-size:clamp(24px,2.8vw,32px);line-height:1.08;color:var(--mk-ink);font-weight:500}
.mk-kpi-l{font-size:12px;color:var(--mk-ag);margin-top:5px;line-height:1.35}
.mk-kpi-note{font-size:12px;color:var(--mk-ag);margin:0 0 16px;padding:8px 10px;background:#FAF9F6;border:1px solid #E2E8F0;border-left:2.5px solid var(--mk-em);border-radius:6px;line-height:1.45}
.mk-kpi-note strong{color:var(--mk-ink)}
.mk-table-wrap{width:100%;max-width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch}
.mk-census{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}
.mk-census thead th{font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--mk-ag);text-align:right;padding:0 0 8px 8px;border-bottom:1.5px solid var(--mk-ink);vertical-align:bottom}
.mk-census thead th:first-child{text-align:left;padding-left:0}
.mk-census tbody th{font-weight:400;text-align:left;color:var(--mk-ink);padding:5.5px 8px 5.5px 0;border-bottom:1px solid #E2E8F0}
.mk-census tbody td{text-align:right;color:var(--mk-ink);padding:5.5px 0 5.5px 8px;border-bottom:1px solid #E2E8F0;white-space:nowrap}
.mk-census tbody tr.mk-census-em td,.mk-census tbody tr.mk-census-em th{font-weight:600}
.mk-census tbody tr.mk-census-grp th{font-size:10.5px;font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:var(--mk-ag);padding:12px 0 5px;border-bottom:1px solid #CBD5E1;background:transparent}
.mk-biz-band{margin-top:24px;background:#fff;border:1px solid rgba(148,163,184,.45);border-radius:10px;padding:22px}
.mk-biz-head{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:8px 16px;padding-bottom:12px;border-bottom:1.5px solid var(--mk-ink)}
.mk-biz-title{font-family:var(--br-serif);font-size:clamp(19px,2.2vw,23px);font-weight:500;color:var(--mk-ink);margin:0}
.mk-biz-sub{font-size:12.5px;color:var(--mk-ag);margin:0}
.mk-biz-grid{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:0;margin-top:14px}
.mk-biz-cell{padding:4px 12px 4px 12px;border-left:1px solid #E2E8F0}
.mk-biz-cell:first-child{padding-left:0;border-left:0}
.mk-biz-v{font-family:var(--br-serif);font-size:clamp(24px,2.4vw,30px);line-height:1.05;color:var(--mk-ink);font-weight:500}
.mk-biz-l{font-size:12px;color:var(--mk-ag);margin-top:6px;line-height:1.35}
.mk-flatbar{display:flex;height:12px;border-radius:999px;overflow:hidden;background:#E2E8F0;margin:16px 0 10px}
.mk-flatbar-ed{width:70%;background:var(--mk-ink)}
.mk-flatbar-sp{width:30%;background:var(--mk-em)}
.mk-flatrows{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:16px}
.mk-flatrow{padding:12px;border:1px solid #E2E8F0;border-radius:8px;background:#FAF9F6}
.mk-flatrow-p{font-size:11px;font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:var(--mk-ag)}
.mk-flatrow-t{font-size:13.5px;font-weight:600;color:var(--mk-ink);margin-top:3px}
.mk-flatrow-s{font-size:12px;color:var(--mk-ag);margin-top:2px;line-height:1.4}
.mk-code{font-family:var(--br-mono);font-size:12.5px;background:#F1F5F9;border:1px solid #E2E8F0;border-radius:5px;padding:2px 6px;color:var(--mk-ink)}
.mk-pilot-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-top:18px}
.mk-pilot-cell{background:rgba(255,255,255,.07);border:1px solid rgba(148,163,184,.3);border-radius:8px;padding:14px}
.mk-pilot-v{font-family:var(--br-serif);font-size:28px;line-height:1.1;color:#fff}
.mk-pilot-l{font-size:12px;color:#CBD5E1;margin-top:4px}
.mk-route-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:20px 0 18px}
.mk-route-stat{background:#fff;border:1px solid rgba(148,163,184,.45);border-top:2.5px solid var(--mk-em);border-radius:10px;padding:16px}
.mk-route-stat-v{font-family:var(--br-serif);font-size:clamp(24px,2.8vw,32px);line-height:1.08;color:var(--mk-ink);font-weight:500;font-variant-numeric:tabular-nums}
.mk-route-stat-l{font-size:12.5px;color:var(--mk-ag);margin-top:6px;line-height:1.4}
.mk-route-shell{background:var(--mk-ink);border:1px solid rgba(148,163,184,.35);border-radius:16px;padding:14px;color:var(--mk-paper)}
.mk-route-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px 16px;padding:2px 4px 12px}
.mk-route-bar-l{display:inline-flex;align-items:center;gap:8px;font-size:12px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--mk-si)}
.mk-route-open{display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:0 14px;border-radius:999px;background:var(--mk-em);color:#0F172A;font-size:12.5px;font-weight:600;text-decoration:none;white-space:nowrap;transition:background .15s,color .15s}
.mk-route-open:hover{background:var(--mk-bl);color:var(--mk-paper)}
.mk-route-embed{border-radius:12px;overflow:hidden;border:1px solid rgba(148,163,184,.25);background:var(--mk-ink)}
.mk-field-strip{margin-top:14px;background:#fff;border:1px solid rgba(148,163,184,.45);border-left:3.5px solid var(--mk-bl);border-radius:10px;padding:16px 18px}
.mk-field-metrics{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;font-size:14px;font-weight:600;color:var(--mk-ink);font-variant-numeric:tabular-nums}
.mk-field-sep{color:var(--mk-si);font-weight:400}
.mk-field-note{font-size:12.5px;color:var(--mk-ag);margin:8px 0 0;line-height:1.5}
.mk-cta-band{margin-top:52px;background:var(--mk-ink);color:#FAF9F6;border-radius:14px;padding:32px 28px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:20px}
.mk-cta-band .mk-h2{color:#FAF9F6;margin-bottom:6px}
.mk-cta-band .mk-muted{color:#CBD5E1;max-width:540px}
.mk-cta-band .mk-btn-sec{background:transparent;color:#FAF9F6;border-color:rgba(250,249,246,.35)}
.mk-cta-band .mk-btn-sec:hover{border-color:#FAF9F6;background:rgba(255,255,255,.08)}
.mk-foot{border-top:1px solid rgba(148,163,184,.45);margin-top:48px;padding:24px 20px 44px;color:var(--mk-ag);font-size:13px}
.mk-foot-in{max-width:1040px;margin:0 auto;display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px 24px}
.mk-foot-links{display:flex;flex-wrap:wrap;gap:10px 18px}
.mk-foot-links a{color:var(--mk-ink);text-decoration:underline;text-underline-offset:3px}
@media(max-width:920px){.mk-map-layout{grid-template-columns:1fr}.mk-biz-grid{grid-template-columns:repeat(4,minmax(0,1fr));row-gap:16px}.mk-biz-cell:nth-child(4n+1){padding-left:0;border-left:0}}
@media(max-width:860px){.mk-stats,.mk-route-stats,.mk-grid-4,.mk-pilot-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.mk-grid-3,.mk-flatrows{grid-template-columns:1fr}}
@media(max-width:600px){.mk-head{position:static}.mk-wrap{padding:24px 16px 56px}.mk-grid-2,.mk-stats,.mk-route-stats,.mk-grid-4,.mk-pilot-grid,.mk-kpi-strip{grid-template-columns:1fr}.mk-route-shell{padding:10px}.mk-route-open{width:100%;justify-content:center}.mk-biz-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 12px}.mk-biz-cell,.mk-biz-cell:nth-child(4n+1){padding:10px 0 0;border-left:0;border-top:1px solid #E2E8F0}.mk-biz-cell:nth-child(1),.mk-biz-cell:nth-child(2){border-top:0;padding-top:0}.mk-census{font-size:12px}.mk-census thead th{font-size:10px;padding:0 0 6px 6px}.mk-census tbody th{padding:5px 6px 5px 0}.mk-census tbody td{padding:5px 0 5px 6px}.mk-head-in{padding:10px 16px}.mk-cta-band{padding:24px 20px}.mk-btn{width:100%}}`;

let cachedRosedaleMapSvg: string | null = null;
function loadRosedaleCoverageMapSvg(): string {
  if (cachedRosedaleMapSvg !== null) return cachedRosedaleMapSvg;
  const root = findEditionsRoot();
  if (!root) {
    throw new Error("Editions root not found while loading m4w-m4t-map.svg");
  }
  const raw = readFileSync(path.join(root, "rosedale", "media-kit", "m4w-m4t-map.svg"), "utf8").trim();
  cachedRosedaleMapSvg = raw.replace(
    /^<svg\b/,
    `<svg class="mk-map-svg" role="img" aria-label="Statistics Canada 2021 FSA boundaries for M4W Rosedale and M4T Moore Park and Summerhill with City of Toronto Rosedale-Moore Park neighbourhood 98 boundary, streets, green space, Mount Pleasant Cemetery, and local business strips"`,
  );
  return cachedRosedaleMapSvg;
}

/** GET /thebirch/media-kit : public no-login noindex editorial media kit overview for The Birch, Rosedale. */
export function renderBirchMediaKitPage(): string {
  const title = "Media Kit | The Birch, Rosedale";
  const desc =
    "Overview, M4W & M4T coverage map, verified Rosedale-Moore Park demographics, 70/30 flatplan, placement tiers, permanent QR attribution, and GPS field pilot summary for The Birch, Rosedale.";
  const canonical = "https://birchreserve.net/thebirch/media-kit";
  const ogImg = "https://birchreserve.net/editions/rosedale/01/assets/img/og-edition.png";

  return `<!doctype html>
<html lang="en-CA">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="The Birch, Rosedale">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(ogImg)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(ogImg)}">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,500;1,9..144,500&family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600&display=swap" rel="stylesheet">
<style>${MEDIA_KIT_CSS}</style>
</head>
<body>
<header class="mk-head">
  <div class="mk-head-in">
    <a class="mk-brand" href="/thebirch/rosedale">
      <span class="mk-dot" aria-hidden="true"></span>
      <span class="mk-wordmark">The Birch, <i>Rosedale</i></span>
      <span class="mk-tag">Media Kit</span>
    </a>
    <nav class="mk-nav" aria-label="The Birch Media Kit navigation">
      <a href="/thebirch/rosedale">Preview Issue 01</a>
      <a href="/thebirch/media-kit" aria-current="page">Media Kit</a>
      <a href="/thebirch/rosedale/routes">Route Map</a>
      <a href="/">Birch Reserve</a>
      <a class="mk-nav-cta" href="/thebirch/rosedale/request">Request a Place</a>
    </nav>
  </div>
</header>

<main class="mk-wrap">
  <section aria-labelledby="mk-hero-title">
    <span class="mk-eyebrow"><span class="mk-dot" aria-hidden="true"></span>Issue 01 · February 2027 · M4W &amp; M4T</span>
    <h1 class="mk-h1" id="mk-hero-title">The Birch, <i>Rosedale</i> Media Kit</h1>
    <p class="mk-lede">A print and companion digital local wellness publication delivered to 5,000 residential doors across Rosedale and Moore Park plus 1,000 strip copies along Yonge Street, Summerhill, and Mount Pleasant. Committed sponsor inventory is available by request only.</p>
    <div class="mk-actions">
      <a class="mk-btn mk-btn-pri" href="/thebirch/rosedale/request">Request a Place <span aria-hidden="true">&rarr;</span></a>
      <a class="mk-btn mk-btn-sec" href="/thebirch/rosedale">Preview Issue 01</a>
      <a class="mk-btn mk-btn-ghost" href="/">Back to Birch Reserve</a>
    </div>
    <p class="mk-fine">Requests only; no published pricing or self-serve booking. Our team replies by email with current availability, creative specifications, and production timing.</p>

    <div class="mk-stats" aria-label="Issue 01 overview metrics">
      <div class="mk-stat">
        <div class="mk-stat-v">5,000</div>
        <div class="mk-stat-l">Residential doors</div>
        <div class="mk-stat-s">M4W &amp; M4T hand-delivered routes with GPS verification</div>
      </div>
      <div class="mk-stat">
        <div class="mk-stat-v">1,000</div>
        <div class="mk-stat-l">Strip copies</div>
        <div class="mk-stat-s">Placed at cafes, studios, and local counters in M4W &amp; M4T</div>
      </div>
      <div class="mk-stat">
        <div class="mk-stat-v">70 / 30</div>
        <div class="mk-stat-l">20-page flatplan</div>
        <div class="mk-stat-s">14 editorial pages, 6 committed sponsor pages max</div>
      </div>
      <div class="mk-stat">
        <div class="mk-stat-v">30 days</div>
        <div class="mk-stat-l">Attribution window</div>
        <div class="mk-stat-s">Permanent print QR + companion digital reporting</div>
      </div>
    </div>
  </section>

  <section class="mk-sec" id="coverage-map" aria-labelledby="mk-map-title">
    <div class="mk-sechead">
      <div>
        <span class="mk-eyebrow"><span class="mk-dot mk-dot-bl" aria-hidden="true"></span>Distribution &amp; Demographics · M4W &amp; M4T</span>
        <h2 class="mk-h2" id="mk-map-title">Who lives here, and who trades here</h2>
      </div>
      <p class="mk-secdeck">The pilot postal areas, M4W and M4T, cover Rosedale, Moore Park and Summerhill. Detached home sale prices and 2021 Census figures sit beside the City neighbourhood, Rosedale-Moore Park.</p>
    </div>

    <div class="mk-map-layout">
      <figure class="mk-map-frame" style="margin:0">
        ${loadRosedaleCoverageMapSvg()}
        <div class="mk-legend" aria-label="Map legend">
          <span class="mk-legend-item"><span class="mk-swatch" style="background:rgba(0,184,99,.22);border:1.5px solid #0F172A"></span>M4W</span>
          <span class="mk-legend-item"><span class="mk-swatch" style="background:rgba(0,184,99,.38);border:1.5px solid #0F172A"></span>M4T</span>
          <span class="mk-legend-item"><span class="mk-swatch-dash" aria-hidden="true"></span>Rosedale-Moore Park (City neighbourhood 98)</span>
          <span class="mk-legend-item"><span class="mk-swatch-dot" aria-hidden="true"></span>Business strips</span>
          <span class="mk-legend-item"><span class="mk-swatch" style="background:rgba(0,145,218,.18);border:1px solid rgba(59,110,143,.45)"></span>Cemetery</span>
        </div>
        <figcaption class="mk-fine">Map: Statistics Canada FSA boundaries, 2021; City of Toronto neighbourhoods, centreline and green space.</figcaption>
      </figure>

      <div class="mk-card" id="demographics">
        <div class="mk-kpi-strip" aria-label="Headline Rosedale-Moore Park metrics">
          <div class="mk-kpi">
            <div class="mk-kpi-v">$334K</div>
            <div class="mk-kpi-l">average household income, Rosedale-Moore Park</div>
          </div>
          <div class="mk-kpi">
            <div class="mk-kpi-v">$4.3M</div>
            <div class="mk-kpi-l">average detached home sale price, Rosedale-Moore Park</div>
          </div>
          <div class="mk-kpi">
            <div class="mk-kpi-v">25,628</div>
            <div class="mk-kpi-l">residents across M4W and M4T</div>
          </div>
        </div>
        <p class="mk-kpi-note"><strong>Detached home sales:</strong> TRREB MLS, C09, 12 months Dec 2025 to Nov 2026, 85 detached sales; median $3.55M; Nov 2026 avg $4.43M.</p>

        <div class="mk-table-wrap">
          <table class="mk-census" aria-label="2021 Census comparison for M4W, M4T, and Rosedale-Moore Park">
            <thead>
              <tr>
                <th scope="col">2021 Census</th>
                <th scope="col">M4W</th>
                <th scope="col">M4T</th>
                <th scope="col">Rosedale-Moore Park</th>
              </tr>
            </thead>
            <tbody>
              <tr class="mk-census-grp"><th colspan="4" scope="colgroup">Household income, 2020</th></tr>
              <tr class="mk-census-em"><th scope="row">Average household income</th><td>$292K</td><td>$290K</td><td>$334K</td></tr>
              <tr><th scope="row">Median household income</th><td>$104K</td><td>$114K</td><td>$122K</td></tr>
              <tr class="mk-census-grp"><th colspan="4" scope="colgroup">Homes and tenure</th></tr>
              <tr><th scope="row">Owner households</th><td>56.0%</td><td>49.2%</td><td>57.6%</td></tr>
              <tr><th scope="row">Renter households</th><td>44.0%</td><td>50.7%</td><td>42.4%</td></tr>
              <tr class="mk-census-em"><th scope="row">Average dwelling value (all owner-occupied)</th><td>$2.55M</td><td>$2.27M</td><td>$2.66M</td></tr>
              <tr><th scope="row">Ground-level homes</th><td>2,005</td><td>1,720</td><td>3,490</td></tr>
              <tr><th scope="row">Apartments</th><td>6,070</td><td>3,375</td><td>6,365</td></tr>
              <tr class="mk-census-grp"><th colspan="4" scope="colgroup">People</th></tr>
              <tr><th scope="row">Population</th><td>15,296</td><td>10,332</td><td>20,080</td></tr>
              <tr><th scope="row">Occupied dwellings</th><td>8,071</td><td>5,099</td><td>9,879</td></tr>
              <tr><th scope="row">Median age</th><td>44.8</td><td>46.8</td><td>50.0</td></tr>
              <tr><th scope="row">Bachelor's degree or higher, age 15+</th><td>68.3%</td><td>66.3%</td><td>66.9%</td></tr>
              <tr><th scope="row">Average household size</th><td>1.9</td><td>2.0</td><td>2.0</td></tr>
            </tbody>
          </table>
        </div>
        <p class="mk-fine"><strong>Why the 2021 Census dwelling value ($2.66M) is lower:</strong> The Census figure blends all owner-occupied dwellings in Rosedale-Moore Park, including 6,365 apartments and condos (which average roughly $800K to $890K and pull the blended number down). The Birch distributes to ground-level freehold doors.</p>
      </div>
    </div>

    <div class="mk-biz-band" aria-labelledby="mk-biz-title">
      <div class="mk-biz-head">
        <h3 class="mk-biz-title" id="mk-biz-title">Approximate local businesses, M4W and M4T</h3>
        <p class="mk-biz-sub">Mapped venues inside the two postal areas</p>
      </div>
      <div class="mk-biz-grid" role="list" aria-label="Approximate mapped venues inside M4W and M4T">
        <div class="mk-biz-cell" role="listitem">
          <div class="mk-biz-v">167</div>
          <div class="mk-biz-l">venues across these seven categories</div>
        </div>
        <div class="mk-biz-cell" role="listitem">
          <div class="mk-biz-v">78</div>
          <div class="mk-biz-l">Restaurants, cafes and bakeries</div>
        </div>
        <div class="mk-biz-cell" role="listitem">
          <div class="mk-biz-v">21</div>
          <div class="mk-biz-l">Dental, optometry and medical</div>
        </div>
        <div class="mk-biz-cell" role="listitem">
          <div class="mk-biz-v">20</div>
          <div class="mk-biz-l">Boutiques, home and design</div>
        </div>
        <div class="mk-biz-cell" role="listitem">
          <div class="mk-biz-v">16</div>
          <div class="mk-biz-l">Salons, spas and beauty</div>
        </div>
        <div class="mk-biz-cell" role="listitem">
          <div class="mk-biz-v">16</div>
          <div class="mk-biz-l">Grocery and specialty food</div>
        </div>
        <div class="mk-biz-cell" role="listitem">
          <div class="mk-biz-v">10</div>
          <div class="mk-biz-l">Fitness, pilates and studios</div>
        </div>
        <div class="mk-biz-cell" role="listitem">
          <div class="mk-biz-v">6</div>
          <div class="mk-biz-l">Veterinary and pet</div>
        </div>
      </div>
      <p class="mk-fine"><strong>Transparency note:</strong> Approximate count of mapped venues inside M4W and M4T from OpenStreetMap via Overpass API, 25 December 2026, deduplicated; categories do not overlap. These figures are approximate mapped neighbourhood counts, not advertiser or Birch Reserve partner counts.</p>
      <p class="mk-fine"><strong>Sources:</strong> Detached home sale prices: TRREB MLS® System / Market Watch (District C09, Rosedale-Moore Park, Dec 2025 to Nov 2026; 85 detached sales, compiled via Valery/WOWA/TRREB C09 reports). Income, tenure, dwelling value, age and education: Statistics Canada, 2021 Census of Population, FSA profiles for M4W and M4T, and City of Toronto Neighbourhood Profiles 2021, Rosedale-Moore Park (98). Census dwelling value is the owner-estimated average across all owner-occupied dwellings (including apartments and condos). Ground-level homes are single-detached, semi-detached, row, duplex and other single-attached. Map: Statistics Canada FSA boundaries, 2021; City of Toronto neighbourhoods, centreline and green space. Area-level benchmarks are not audience or campaign guarantees.</p>
    </div>
  </section>

  <section class="mk-sec" id="route-proof" aria-labelledby="mk-route-title">
    <div class="mk-sechead">
      <div>
        <span class="mk-eyebrow"><span class="mk-dot" aria-hidden="true"></span>GPS-TRACKED ROUTE &amp; DROP PROOF</span>
        <h2 class="mk-h2" id="mk-route-title">Our team drops them and we track it.</h2>
      </div>
      <p class="mk-secdeck">Delivered by our own team, not left to chance. Every drop is GPS-tracked with block-level route proof, verified door counts, and QR scans by street so advertisers see where every copy lands.</p>
    </div>

    <div class="mk-route-stats" aria-label="Issue 01 route and drop proof figures">
      <div class="mk-route-stat">
        <div class="mk-route-stat-v">~1,881</div>
        <div class="mk-route-stat-l">Core Rosedale ground doors, verified</div>
      </div>
      <div class="mk-route-stat">
        <div class="mk-route-stat-v">5,000</div>
        <div class="mk-route-stat-l">Residential doors, Rosedale and Moore Park</div>
      </div>
      <div class="mk-route-stat">
        <div class="mk-route-stat-v">+1,000</div>
        <div class="mk-route-stat-l">Business-strip copies on curated strips</div>
      </div>
      <div class="mk-route-stat">
        <div class="mk-route-stat-v">6,000</div>
        <div class="mk-route-stat-l">Copies in total, Issue 01 pilot drop</div>
      </div>
    </div>

    <div class="mk-route-shell">
      <div class="mk-route-bar">
        <span class="mk-route-bar-l"><span class="mk-dot" aria-hidden="true"></span>Interactive GPS Route &amp; Drop Proof Map · M4W &amp; M4T</span>
        <a class="mk-route-open" href="/thebirch/rosedale/routes">Open full-screen route map <span aria-hidden="true">&rarr;</span></a>
      </div>
      <div class="mk-route-embed">
        <iframe src="https://fridayapp.org/share/birch-rosedale/routes" title="The Birch, Rosedale GPS Route and Drop Proof Map" style="width:100%;height:780px;border:0;border-radius:12px;display:block;background:#0F172A" loading="lazy"></iframe>
      </div>
    </div>

    <div class="mk-field-strip" aria-label="Field verification pilot metrics">
      <div class="mk-field-metrics">
        <span>472 doors walked (11.5 km)</span>
        <span class="mk-field-sep" aria-hidden="true">&middot;</span>
        <span>3.4% door QR scan rate</span>
        <span class="mk-field-sep" aria-hidden="true">&middot;</span>
        <span>26 total QR scans (16 door, 10 web)</span>
      </div>
      <p class="mk-field-note">Field verification from a separate Toronto door-drop pilot using the same GPS logging and QR tracking stack. Not Issue 01 Rosedale results.</p>
    </div>
  </section>

  <section class="mk-sec" id="flatplan" aria-labelledby="mk-flat-title">
    <div class="mk-sechead">
      <div>
        <span class="mk-eyebrow"><span class="mk-dot" aria-hidden="true"></span>Editorial Structure &amp; Inventory</span>
        <h2 class="mk-h2" id="mk-flat-title">70/30 20-page flatplan &amp; 4 placement tiers</h2>
      </div>
      <p class="mk-secdeck">Every issue protects the reader experience first. No one can buy a place in editorial pages, and paid display is always clearly labelled.</p>
    </div>

    <div class="mk-card">
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px">
        <h3 class="mk-h3" style="margin:0">Issue 01 · 20-page editorial balance</h3>
        <span class="mk-pill mk-pill-em">70% Editorial (14 pp) · 30% Committed Sponsor Space (6 pp)</span>
      </div>
      <div class="mk-flatbar" role="img" aria-label="70 percent editorial, 30 percent sponsor space">
        <div class="mk-flatbar-ed"></div>
        <div class="mk-flatbar-sp"></div>
      </div>
      <div class="mk-flatrows">
        <div class="mk-flatrow">
          <div class="mk-flatrow-p">Pages 01 to 05</div>
          <div class="mk-flatrow-t">Cover, One Rosedale &amp; Survey</div>
          <div class="mk-flatrow-s">Cover story, permit watch, neighbourhood notes, The Rosedale Survey, and After Nine.</div>
        </div>
        <div class="mk-flatrow">
          <div class="mk-flatrow-p">Pages 06 to 13</div>
          <div class="mk-flatrow-t">Escapes, Fitness &amp; The Table</div>
          <div class="mk-flatrow-s">Four Nonstop Escapes from YYZ, Move &amp; Recover studios, Blind Table sourdough test, and local dining.</div>
        </div>
        <div class="mk-flatrow">
          <div class="mk-flatrow-p">Pages 14 to 20</div>
          <div class="mk-flatrow-t">Real Estate, Directory &amp; Back Cover</div>
          <div class="mk-flatrow-s">The Birch Index, Off-Market briefs, At Your Door directory, Friends of the Chapter, and Back Cover.</div>
        </div>
      </div>
    </div>

    <div class="mk-grid mk-grid-4" style="margin-top:16px">
      <article class="mk-card">
        <span class="mk-pill">Tier 01</span>
        <h3 class="mk-h3" style="margin-top:10px">Cover Positions</h3>
        <p class="mk-muted">Outside back cover and inside cover full-page anchors. Includes matching companion digital feature and permanent print QR code.</p>
      </article>
      <article class="mk-card">
        <span class="mk-pill">Tier 02</span>
        <h3 class="mk-h3" style="margin-top:10px">Full-Page Section Anchor</h3>
        <p class="mk-muted">Dedicated full page adjacent to Escapes, Fitness, Food &amp; Drink, or Real Estate editorial, paired with companion digital placement and tracked QR.</p>
      </article>
      <article class="mk-card">
        <span class="mk-pill">Tier 03</span>
        <h3 class="mk-h3" style="margin-top:10px">Half-Page Display</h3>
        <p class="mk-muted">Clean horizontal or vertical half-page display unit in print, mirrored in the digital edition with its own permanent QR redirect.</p>
      </article>
      <article class="mk-card">
        <span class="mk-pill">Tier 04</span>
        <h3 class="mk-h3" style="margin-top:10px">Friends of the Chapter</h3>
        <p class="mk-muted">Curated local business card inside the neighbourhood directory and companion digital guide, wired with a tracked QR code.</p>
      </article>
    </div>
    <p class="mk-fine">All four placement tiers are committed inventory by request only. No public rates are listed online; details and specs are shared by email upon inquiry.</p>
  </section>

  <section class="mk-sec" id="attribution" aria-labelledby="mk-attr-title">
    <div class="mk-sechead">
      <div>
        <span class="mk-eyebrow"><span class="mk-dot mk-dot-bl" aria-hidden="true"></span>Measurement &amp; Reporting</span>
        <h2 class="mk-h2" id="mk-attr-title">Print-to-digital attribution built into every page</h2>
      </div>
      <p class="mk-secdeck">Every sponsor placement ships with real aggregate measurement from day one, keeping print scans and digital views cleanly separated.</p>
    </div>

    <div class="mk-grid mk-grid-3">
      <div class="mk-card">
        <span class="mk-code">/v1/ads/qr/:code</span>
        <h3 class="mk-h3" style="margin-top:12px">Permanent print QR</h3>
        <p class="mk-muted">Server-managed permanent redirect printed on your page. Never expires, filters automated bots, preserves UTMs, appends a unique <span class="mk-code">br_click</span> token, and lets you update the destination URL without reprinting.</p>
      </div>
      <div class="mk-card">
        <span class="mk-code">/ads/embed.js</span>
        <h3 class="mk-h3" style="margin-top:12px">Companion digital slots</h3>
        <p class="mk-muted">Opt-in publication placements inside the digital edition record viewable impressions and clicks independently from print QR scans so sponsors see exact channel performance.</p>
      </div>
      <div class="mk-card">
        <span class="mk-code">/ads/px.js</span>
        <h3 class="mk-h3" style="margin-top:12px">30-day br_click attribution</h3>
        <p class="mk-muted">Lightweight first-party pixel connects print QR scans and digital clicks to website conversions across a 30-day <span class="mk-code">br_click</span> window. Aggregate counts only; zero personal reader data sold or shared.</p>
      </div>
    </div>
  </section>

  <section class="mk-cta-band" aria-labelledby="mk-cta-title">
    <div>
      <h2 class="mk-h2" id="mk-cta-title">Interested in Issue 01?</h2>
      <p class="mk-muted">Tell us about your business, category, and preferred format. Our team reviews every inquiry directly and replies by email with formats, specs, and timing.</p>
    </div>
    <div class="mk-actions">
      <a class="mk-btn mk-btn-em" href="/thebirch/rosedale/request">Request a Place <span aria-hidden="true">&rarr;</span></a>
      <a class="mk-btn mk-btn-sec" href="/thebirch/rosedale">Preview Issue 01</a>
    </div>
  </section>
</main>

<footer class="mk-foot">
  <div class="mk-foot-in">
    <div>Published by Birch Reserve · Issue 01 · M4W &amp; M4T · Requests only; our team replies by email.</div>
    <nav class="mk-foot-links" aria-label="Media kit footer links">
      <a href="/thebirch/rosedale">Preview Issue 01</a>
      <a href="/thebirch/rosedale/routes">Route Map</a>
      <a href="/thebirch/rosedale/request">Request a Place</a>
      <a href="/">Back to Birch Reserve</a>
    </nav>
  </div>
</footer>
</body>
</html>`;
}

const ROUTES_WRAPPER_CSS = `:root{--rt-paper:#FAF9F6;--rt-ink:#0F172A;--rt-em:#00B863;--rt-bl:#0091DA;--rt-si:#94A3B8;--rt-ag:#64748B;--rt-serif:"Fraunces",Georgia,serif;--rt-sans:"IBM Plex Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
*,*::before,*::after{box-sizing:border-box}
html,body{margin:0;padding:0;height:100%;overflow:hidden;background:var(--rt-ink);color:var(--rt-ink);font-family:var(--rt-sans);-webkit-font-smoothing:antialiased}
.rt-bar{height:56px;background:var(--rt-paper);color:var(--rt-ink);border-bottom:1px solid rgba(148,163,184,.45);padding:0 16px;display:flex;align-items:center;justify-content:space-between;gap:12px}
.rt-left{display:flex;align-items:center;gap:12px;min-width:0}
.rt-back{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 12px;border-radius:999px;border:1px solid rgba(15,23,42,.22);background:#fff;color:var(--rt-ink);font-size:13px;font-weight:600;text-decoration:none;white-space:nowrap;transition:border-color .15s,background .15s}
.rt-back:hover{border-color:var(--rt-ink);background:#F1F5F9}
.rt-brand{display:inline-flex;align-items:center;gap:8px;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rt-dot{width:8px;height:8px;border-radius:999px;background:var(--rt-em);flex:0 0 auto}
.rt-br{font-size:12px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--rt-ink)}
.rt-x{font-size:12px;color:var(--rt-ag);font-weight:500}
.rt-birch{font-family:var(--rt-serif);font-size:17px;font-weight:500;color:var(--rt-ink);line-height:1}
.rt-birch i{font-style:italic}
.rt-right{display:flex;align-items:center;gap:10px;flex:0 0 auto}
.rt-tag{font-size:11px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--rt-ag);white-space:nowrap}
.rt-cta{display:inline-flex;align-items:center;height:34px;padding:0 14px;border-radius:999px;background:var(--rt-ink);color:var(--rt-paper);font-size:12.5px;font-weight:600;text-decoration:none;white-space:nowrap;transition:background .15s}
.rt-cta:hover{background:var(--rt-bl);color:var(--rt-paper)}
.rt-stage{width:100%;height:calc(100vh - 56px);height:calc(100dvh - 56px);background:var(--rt-ink)}
.rt-frame{width:100%;height:calc(100vh - 56px);height:calc(100dvh - 56px);border:0;display:block;background:var(--rt-ink)}
@media(max-width:760px){.rt-tag{display:none}}
@media(max-width:560px){.rt-bar{padding:0 10px;gap:8px}.rt-br,.rt-x{display:none}.rt-back{padding:0 10px;font-size:12px}.rt-cta{padding:0 12px;font-size:12px}}`;

/** GET /thebirch/rosedale/routes : public no-login noindex full-screen route-map wrapper for The Birch, Rosedale. */
export function renderBirchRosedaleRoutesPage(): string {
  const title = "Route & Drop Proof Map | The Birch, Rosedale";
  const desc =
    "Interactive GPS-tracked route and drop proof map for The Birch, Rosedale Issue 01 across M4W and M4T.";
  const canonical = "https://birchreserve.net/thebirch/rosedale/routes";

  return `<!doctype html>
<html lang="en-CA">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(canonical)}">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,500;1,9..144,500&family=IBM+Plex+Sans:wght@400;500;600&display=swap" rel="stylesheet">
<style>${ROUTES_WRAPPER_CSS}</style>
</head>
<body>
<header class="rt-bar">
  <div class="rt-left">
    <a class="rt-back" href="/thebirch/media-kit"><span aria-hidden="true">&larr;</span> Back to Media Kit</a>
    <div class="rt-brand" aria-label="Birch Reserve x The Birch, Rosedale">
      <span class="rt-dot" aria-hidden="true"></span>
      <span class="rt-br">Birch Reserve</span>
      <span class="rt-x" aria-hidden="true">x</span>
      <span class="rt-birch">The Birch, <i>Rosedale</i></span>
    </div>
  </div>
  <div class="rt-right">
    <span class="rt-tag">GPS Route &amp; Drop Proof</span>
    <a class="rt-cta" href="/thebirch/rosedale/request">Request a Place</a>
  </div>
</header>
<main class="rt-stage">
  <iframe class="rt-frame" src="https://fridayapp.org/share/birch-rosedale/routes" title="The Birch, Rosedale GPS Route and Drop Proof Map" style="width:100%;height:calc(100dvh - 56px);border:0;display:block;background:#0F172A" allow="fullscreen"></iframe>
</main>
</body>
</html>`;
}

const CHAPTER_ROUTES_CSS = `:root{
  --cr-paper:#FAF9F6;
  --cr-surface:#FFFFFF;
  --cr-ink:#0F172A;
  --cr-em:#008A4B;
  --cr-em-dot:#00B863;
  --cr-bl:#0091DA;
  --cr-si:#94A3B8;
  --cr-ag:#64748B;
  --cr-line:#E2E8F0;
  --cr-serif:Fraunces,Georgia,serif;
  --cr-sans:"IBM Plex Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
  --cr-mono:"IBM Plex Mono",ui-monospace,SFMono-Regular,Menlo,monospace;
}
*,*::before,*::after{box-sizing:border-box}
html,body{margin:0;padding:0;background:var(--cr-paper);color:var(--cr-ink);font-family:var(--cr-sans);font-size:15px;line-height:1.58;-webkit-font-smoothing:antialiased;overflow-x:clip}
a{color:var(--cr-ink);text-underline-offset:3px}
a:focus-visible{outline:2px solid var(--cr-bl);outline-offset:2px}
.cr-bar{position:sticky;top:0;z-index:20;min-height:58px;background:rgba(250,249,246,.96);backdrop-filter:blur(8px);border-bottom:1px solid rgba(148,163,184,.42);padding:8px 20px}
.cr-bar-in{max-width:1040px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;gap:10px 16px;flex-wrap:wrap}
.cr-left{display:flex;align-items:center;gap:12px;min-width:0;flex-wrap:wrap}
.cr-back{display:inline-flex;align-items:center;gap:6px;min-height:38px;padding:0 13px;border-radius:999px;border:1px solid rgba(15,23,42,.22);background:#FFFFFF;color:var(--cr-ink);font-size:13px;font-weight:600;text-decoration:none;white-space:nowrap;transition:border-color .15s,background .15s}
.cr-back:hover{border-color:var(--cr-ink);background:#F1F5F9}
.cr-brand{display:inline-flex;align-items:center;gap:8px;min-width:0}
.cr-dot{width:8px;height:8px;border-radius:999px;background:var(--cr-em);flex:0 0 auto}
.cr-dot-bl{background:var(--cr-bl)}
.cr-br{font-size:11.5px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--cr-ink)}
.cr-x{font-size:12px;color:var(--cr-ag);font-weight:500}
.cr-birch{font-family:var(--cr-serif);font-size:18px;font-weight:500;color:var(--cr-ink);line-height:1}
.cr-birch i{font-style:italic}
.cr-right{display:flex;align-items:center;gap:10px;flex:0 0 auto}
.cr-tag{font-size:11px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--cr-ag);white-space:nowrap}
.cr-cta{display:inline-flex;align-items:center;justify-content:center;min-height:38px;padding:0 16px;border-radius:999px;background:var(--cr-em);color:#FFFFFF;font-size:13px;font-weight:600;text-decoration:none;white-space:nowrap;transition:background .15s}
.cr-cta:hover{background:#00733E;color:#FFFFFF}
.cr-wrap{max-width:1040px;margin:0 auto;padding:34px 20px 68px}
.cr-eyebrow{display:inline-flex;align-items:center;gap:8px;font-size:11px;font-weight:600;letter-spacing:.15em;text-transform:uppercase;color:var(--cr-ag);margin-bottom:10px}
.cr-h1{font-family:var(--cr-serif);font-size:clamp(32px,4.8vw,48px);line-height:1.08;font-weight:500;margin:0 0 12px;letter-spacing:-.022em;color:var(--cr-ink)}
.cr-h1 i{font-style:italic}
.cr-h2{font-family:var(--cr-serif);font-size:clamp(22px,3vw,30px);line-height:1.18;font-weight:500;margin:0 0 8px;color:var(--cr-ink);letter-spacing:-.015em}
.cr-h3{font-size:16px;font-weight:600;margin:0 0 6px;color:var(--cr-ink)}
.cr-lede{font-size:16.5px;line-height:1.58;color:var(--cr-ag);max-width:680px;margin:0 0 22px}
.cr-actions{display:flex;flex-wrap:wrap;gap:10px 12px;align-items:center}
.cr-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 22px;border-radius:999px;font-size:14px;font-weight:600;text-decoration:none;border:1.5px solid var(--cr-ink);transition:background .15s,color .15s,border-color .15s}
.cr-btn-em{background:var(--cr-em);border-color:var(--cr-em);color:#FFFFFF}
.cr-btn-em:hover{background:#00733E;border-color:#00733E}
.cr-btn-sec{background:#FFFFFF;color:var(--cr-ink);border-color:rgba(15,23,42,.28)}
.cr-btn-sec:hover{border-color:var(--cr-ink);background:#F1F5F9}
.cr-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin-top:28px}
.cr-stat{background:#FFFFFF;border:1px solid rgba(148,163,184,.42);border-top:2.5px solid var(--cr-em);border-radius:12px;padding:18px 16px}
.cr-stat-v{font-family:var(--cr-serif);font-size:clamp(24px,2.8vw,32px);line-height:1.08;font-weight:500;color:var(--cr-ink);font-variant-numeric:tabular-nums}
.cr-stat-l{font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:.08em;color:var(--cr-ink);margin-top:6px}
.cr-stat-s{font-size:12.5px;color:var(--cr-ag);margin-top:4px;line-height:1.42}
.cr-sec{margin-top:42px}
.cr-status-panel{background:#FFFFFF;border:1px solid rgba(148,163,184,.45);border-left:4px solid var(--cr-bl);border-radius:14px;padding:24px 26px;box-shadow:0 12px 28px -24px rgba(15,23,42,.18)}
.cr-status-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px 16px;margin-bottom:12px}
.cr-pill{display:inline-flex;align-items:center;gap:6px;padding:4px 11px;border-radius:999px;font-size:11px;font-weight:600;letter-spacing:.09em;text-transform:uppercase;border:1px solid #BAE6FD;background:#F0F9FF;color:#075985}
.cr-pill-em{border-color:#A7F3D0;background:#ECFDF5;color:#065F46}
.cr-status-lead{font-size:16px;line-height:1.58;color:var(--cr-ink);margin:0 0 14px;max-width:780px}
.cr-status-lead a{color:var(--cr-bl);font-weight:600;text-decoration:underline}
.cr-status-list{margin:0;padding-left:18px;display:grid;gap:7px;font-size:13.5px;color:var(--cr-ag);line-height:1.5}
.cr-postal-row{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0 18px}
.cr-postal{font-family:var(--cr-mono);font-size:13px;font-weight:600;letter-spacing:.06em;padding:5px 12px;border-radius:8px;background:#FFFFFF;border:1.5px solid var(--cr-ink);color:var(--cr-ink)}
.cr-strips{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
.cr-strip-card{background:#FFFFFF;border:1px solid rgba(148,163,184,.42);border-radius:12px;padding:20px}
.cr-strip-k{font-family:var(--cr-mono);font-size:11px;font-weight:500;letter-spacing:.09em;text-transform:uppercase;color:var(--cr-bl);margin-bottom:6px}
.cr-muted{font-size:13.5px;color:var(--cr-ag);margin:0;line-height:1.52}
.cr-fine{font-size:12px;color:var(--cr-ag);margin:14px 0 0;line-height:1.55}
.cr-cta-band{margin-top:46px;background:var(--cr-ink);color:#FAF9F6;border-radius:14px;padding:28px 26px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:18px}
.cr-cta-band .cr-h2{color:#FAF9F6;margin-bottom:6px}
.cr-cta-band .cr-muted{color:#CBD5E1;max-width:540px}
.cr-cta-band .cr-btn-sec{background:transparent;color:#FAF9F6;border-color:rgba(250,249,246,.38)}
.cr-cta-band .cr-btn-sec:hover{border-color:#FAF9F6;background:rgba(255,255,255,.08)}
.cr-foot{border-top:1px solid rgba(148,163,184,.42);margin-top:48px;padding:22px 20px 44px;color:var(--cr-ag);font-size:13px}
.cr-foot-in{max-width:1040px;margin:0 auto;display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px 24px}
.cr-foot-links{display:flex;flex-wrap:wrap;gap:10px 18px}
.cr-foot-links a{color:var(--cr-ink);text-decoration:underline}
@media(max-width:860px){.cr-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.cr-strips{grid-template-columns:1fr}}
@media(max-width:600px){.cr-bar{position:static;padding:10px 16px}.cr-tag,.cr-br,.cr-x{display:none}.cr-wrap{padding:24px 16px 56px}.cr-stats{grid-template-columns:1fr}.cr-status-panel{padding:20px 16px}.cr-cta-band{padding:22px 18px}.cr-btn{width:100%}}`;

/** GET /thebirch/:chapterSlug/routes : public no-login noindex pre-launch route & catchment staging page for Phase 2 chapters. */
export function renderBirchChapterRoutesPage(chapter: BirchExpansionChapterConfig): string {
  const title = `Routes & Catchment | ${chapter.publicationTitle}`;
  const desc = `Verified 2021 Census ground-level freehold doors (${chapter.groundLevelHomes}), postal prefixes (${chapter.postalDisplay}), retail strip corridors, and Phase 2 pre-launch route status for ${chapter.publicationTitle}.`;
  const canonical = `https://birchreserve.net/thebirch/${encodeURIComponent(chapter.slug)}/routes`;
  const requestHref = `/thebirch/${encodeURIComponent(chapter.slug)}/request`;
  const routesHref = `/thebirch/${encodeURIComponent(chapter.slug)}/routes`;
  const ogImg = "https://birchreserve.net/editions/rosedale/01/assets/img/og-edition.png";

  return `<!doctype html>
<html lang="en-CA">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(chapter.publicationTitle)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(ogImg)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(ogImg)}">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,500;1,9..144,500&family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@400;500;600&display=swap" rel="stylesheet">
<style>${CHAPTER_ROUTES_CSS}</style>
</head>
<body>
<header class="cr-bar">
  <div class="cr-bar-in">
    <div class="cr-left">
      <a class="cr-back" href="/thebirch/media-kit"><span aria-hidden="true">&larr;</span> Back to Media Kit</a>
      <div class="cr-brand" aria-label="Birch Reserve x ${esc(chapter.publicationTitle)}">
        <span class="cr-dot" aria-hidden="true"></span>
        <span class="cr-br">Birch Reserve</span>
        <span class="cr-x" aria-hidden="true">x</span>
        <span class="cr-birch">The Birch, <i>${esc(chapter.name)}</i></span>
      </div>
    </div>
    <div class="cr-right">
      <span class="cr-tag">${esc(chapter.phaseShort)}</span>
      <a class="cr-cta" href="${esc(requestHref)}">Request a Place</a>
    </div>
  </div>
</header>

<main class="cr-wrap">
  <section aria-labelledby="cr-hero-title">
    <span class="cr-eyebrow"><span class="cr-dot" aria-hidden="true"></span>${esc(chapter.phaseLabel)}</span>
    <h1 class="cr-h1" id="cr-hero-title">The Birch, <i>${esc(chapter.name)}</i> Routes &amp; Catchment</h1>
    <p class="cr-lede">${esc(chapter.catchmentLabel)} (${esc(chapter.postalDisplay)}). Verified 2021 Census ground-level freehold footprint and retail strip corridors staged for the ${esc(chapter.preLaunchDropLabel)} (${esc(chapter.editorialSplitDetail)}).</p>
    <div class="cr-actions">
      <a class="cr-btn cr-btn-em" href="${esc(requestHref)}">Request a Place <span aria-hidden="true">&rarr;</span></a>
      <a class="cr-btn cr-btn-sec" href="/thebirch/rosedale/routes">View Rosedale Issue 01 Live Proof</a>
    </div>

    <div class="cr-stats" aria-label="${esc(chapter.name)} 2021 Census catchment metrics">
      <div class="cr-stat">
        <div class="cr-stat-v">${esc(chapter.groundLevelHomes)}</div>
        <div class="cr-stat-l">Ground-level freehold homes</div>
        <div class="cr-stat-s">${esc(chapter.occupiedDwellings)} total occupied dwellings (2021 Census)</div>
      </div>
      <div class="cr-stat">
        <div class="cr-stat-v">${esc(chapter.postalDisplay)}</div>
        <div class="cr-stat-l">Postal prefixes</div>
        <div class="cr-stat-s">${esc(chapter.catchmentLabel)}</div>
      </div>
      <div class="cr-stat">
        <div class="cr-stat-v">${esc(chapter.avgHomeValue)}</div>
        <div class="cr-stat-l">Average home value</div>
        <div class="cr-stat-s">${esc(chapter.avgHomeValueLabel)}</div>
      </div>
      <div class="cr-stat">
        <div class="cr-stat-v">${esc(chapter.avgHhi)}</div>
        <div class="cr-stat-l">Average household income</div>
        <div class="cr-stat-s">${esc(chapter.avgHhiLabel)}</div>
      </div>
    </div>
  </section>

  <section class="cr-sec" aria-labelledby="cr-status-title">
    <div class="cr-status-panel">
      <div class="cr-status-head">
        <span class="cr-pill"><span class="cr-dot cr-dot-bl" aria-hidden="true"></span>Pre-Launch Route Status</span>
        <span class="cr-pill cr-pill-em">${esc(chapter.phaseShort)}</span>
      </div>
      <h2 class="cr-h2" id="cr-status-title">Street-team delivery loops staged for Phase 2</h2>
      <p class="cr-status-lead">GPS-verified street-team loops staged for Phase 2 drop; Rosedale Issue 01 live proof available at <a href="/thebirch/rosedale/routes">/thebirch/rosedale/routes</a>.</p>
      <ul class="cr-status-list">
        <li>Live GPS walking tracks, verified block polygons, and street-team completion records publish on this page once the ${esc(chapter.name)} drop is walked in the field.</li>
        <li>No simulated GPS figures or projected scan counts are displayed ahead of field completion.</li>
        <li>Requests are open now for committed partner space and Local Specialist Contributors ahead of press close.</li>
      </ul>
    </div>
  </section>

  <section class="cr-sec" aria-labelledby="cr-strips-title">
    <span class="cr-eyebrow"><span class="cr-dot cr-dot-bl" aria-hidden="true"></span>Postal Prefixes &amp; Commercial Corridors</span>
    <h2 class="cr-h2" id="cr-strips-title">Retail strips paired with ${esc(chapter.catchmentLabel)} doors</h2>
    <p class="cr-muted">Counter and studio placements along key neighbourhood retail strips pair with ground-level residential drops across the postal prefixes below.</p>

    <div class="cr-postal-row" aria-label="Target postal prefixes">
      ${chapter.postalPrefixes.map((p) => `<span class="cr-postal">${esc(p)}</span>`).join("")}
    </div>

    <div class="cr-strips">
      ${chapter.retailStrips
        .map(
          (strip) => `<article class="cr-strip-card">
        <div class="cr-strip-k">Retail Strip Corridor</div>
        <h3 class="cr-h3">${esc(strip.name)}</h3>
        <p class="cr-muted" style="font-weight:500;color:var(--cr-ink);margin-bottom:6px">${esc(strip.corridor)}</p>
        <p class="cr-muted">${esc(strip.detail)}</p>
      </article>`,
        )
        .join("")}
    </div>
    <p class="cr-fine"><strong>Source:</strong> ${esc(chapter.censusSourceNote)}</p>
  </section>

  <section class="cr-cta-band" aria-labelledby="cr-cta-title">
    <div>
      <h2 class="cr-h2" id="cr-cta-title">Reserving space in ${esc(chapter.publicationTitle)}?</h2>
      <p class="cr-muted">Request committed issue space or apply as a Local Specialist Contributor. Requests only; our editorial team replies directly by email.</p>
    </div>
    <div class="cr-actions">
      <a class="cr-btn cr-btn-em" href="${esc(requestHref)}">Request a Place <span aria-hidden="true">&rarr;</span></a>
      <a class="cr-btn cr-btn-sec" href="/thebirch/media-kit">View Media Kit</a>
    </div>
  </section>
</main>

<footer class="cr-foot">
  <div class="cr-foot-in">
    <div>Published by BirchReserve.Net · ${esc(chapter.publicationTitle)} · ${esc(chapter.postalDisplay)} · Requests only; our team replies by email.</div>
    <nav class="cr-foot-links" aria-label="${esc(chapter.name)} route footer links">
      <a href="${esc(requestHref)}">Request a Place</a>
      <a href="${esc(routesHref)}">Route Status</a>
      <a href="/thebirch/rosedale/routes">Rosedale Live Proof</a>
      <a href="/thebirch/media-kit">Media Kit</a>
    </nav>
  </div>
</footer>
</body>
</html>`;
}
