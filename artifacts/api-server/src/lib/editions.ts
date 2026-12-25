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
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TOKENS_CSS } from "./brandTokens";

export const EDITION_SLUG_RE = /^[a-z0-9][a-z0-9-]{1,40}$/;
export const EDITION_ISSUE_RE = /^[a-z0-9][a-z0-9-]{0,20}$/;
export const EDITION_SIGNUP_PURPOSE =
  "Get the monthly publication and occasional updates on what is happening in your neighbourhood.";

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
  const readerHref = `/editions/${encodeURIComponent(opts.pubSlug)}/${encodeURIComponent(opts.issue)}`;
  const requestHref = `/editions/${encodeURIComponent(opts.pubSlug)}/request`;
  const mediaKitHref = opts.pubSlug === "rosedale" ? "/thebirch/media-kit" : null;
  const area = workingAreaTag(opts.pubSlug);
  const desc = opts.description ?? "Digital edition and partner inquiries for The Birch neighbourhood publication.";
  const ogImg = opts.ogImage ?? (opts.pubSlug === "rosedale" ? "https://birchreserve.net/editions/rosedale/01/assets/img/og-edition.png" : undefined);
  const canonical = opts.canonical;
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
<meta property="og:site_name" content="${esc(opts.pubSlug === "rosedale" ? "The Birch, Rosedale" : "Birch Reserve")}">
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
      <a href="${readerHref}"${opts.active === "reader" ? ' aria-current="page"' : ""}>Digital edition</a>
      ${mediaKitHref ? `<a href="${mediaKitHref}">Media kit</a>` : ""}
      <a href="${requestHref}"${opts.active === "request" ? ' aria-current="page"' : ""}>Request a place</a>
    </nav>
  </div>
</header>
<main class="ed-wrap">${opts.body}</main>
<footer class="ed-foot">
  <div class="ed-foot-in">
    <div>Requests only; our team replies by email. <a href="${requestHref}">Partner inquiries</a> · ${mediaKitHref ? `<a href="${mediaKitHref}">Media kit</a> · ` : ""}<a href="${readerHref}">Digital edition</a></div>
    <div>Digital edition. Publisher legal imprint and mailing address finalized prior to print.</div>
  </div>
</footer>
${opts.scripts ?? ""}
</body>
</html>`;
}

export type RequestPageInput = {
  pubSlug: string;
  defaultIssue: string;
  qrCode?: string;
  brClick?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  error?: string;
  values?: {
    company?: string;
    name?: string;
    email?: string;
    category?: string;
    preferred_format?: string;
    message?: string;
    consent?: boolean;
  };
};

const CATEGORIES = [
  "Dining & hospitality",
  "Health & wellness",
  "Home & design",
  "Local retail",
  "Professional services",
  "Arts & community",
  "Other",
] as const;

/** GET /editions/:pubSlug/request — isolated request-only sponsor & partner intake page. */
export function renderEditionRequestPage(input: RequestPageInput): string {
  const pubSlug = input.pubSlug;
  const issue = input.defaultIssue;
  const region = workingRegionLabel(pubSlug);
  const v = input.values ?? {};
  const fmt = v.preferred_format && ["print", "digital", "both"].includes(v.preferred_format) ? v.preferred_format : "both";
  const thanksHref = `/editions/${encodeURIComponent(pubSlug)}/${encodeURIComponent(issue)}/thanks?kind=request`;
  const postHref = `/editions/${encodeURIComponent(pubSlug)}/request`;

  const editionLabel = pubSlug === "rosedale" ? `The Birch, Rosedale · Issue ${issue}` : `${region} · Issue ${issue}`;
  const body = `
<section aria-labelledby="ed-hero-title">
  <span class="ed-eyebrow">${esc(editionLabel)}</span>
  <h1 class="ed-h1" id="ed-hero-title">Friends of the Chapter</h1>
  <p class="ed-lede">A small number of local names appear in each issue. Committed inventory, by request.</p>
  <p class="ed-sub">Print page, digital edition, and a tracked QR code, so you can see what your page did.</p>
  <a class="ed-cta" href="#request-form">Request a place</a>
  <p class="ed-note">Requests only; our team replies by email.</p>
</section>

<section class="ed-sec" aria-labelledby="ed-includes-title">
  <h2 class="ed-h2" id="ed-includes-title">What a place includes</h2>
  <div class="ed-grid ed-grid-3">
    <div class="ed-card">
      <h3 class="ed-h3">Print page</h3>
      <p class="ed-note" style="margin-top:0;color:var(--br-ink-2)">A dedicated page or module printed in the neighbourhood issue, clearly labelled as paid display.</p>
    </div>
    <div class="ed-card">
      <h3 class="ed-h3">Digital edition placement</h3>
      <p class="ed-note" style="margin-top:0;color:var(--br-ink-2)">Matching placement inside the companion digital edition for readers who scan into the issue.</p>
    </div>
    <div class="ed-card">
      <h3 class="ed-h3">Tracked QR with a scan report</h3>
      <p class="ed-note" style="margin-top:0;color:var(--br-ink-2)">A permanent print QR code tied to your placement, with aggregate scan and response reporting.</p>
    </div>
  </div>
</section>

<section class="ed-sec" id="request-form" aria-labelledby="ed-form-title">
  <div class="ed-card">
    <h2 class="ed-h2" id="ed-form-title">Request a place</h2>
    <p class="ed-sub" style="margin-bottom:18px">Tell us about your business. We'll reply by email with formats and next steps.</p>
    <div id="ed-form-status">${input.error ? `<p class="ed-status ed-status-err" role="alert">${esc(input.error)}</p>` : ""}</div>
    <form class="ed-form" id="local-paper-request-form" method="post" action="${postHref}" data-thanks="${esc(thanksHref)}">
      <div class="ed-hp" aria-hidden="true">
        <label>Leave blank<input type="text" name="company_url" tabindex="-1" autocomplete="off"></label>
      </div>
      <input type="hidden" name="pub_slug" value="${esc(pubSlug)}">
      <input type="hidden" name="pub_issue" value="${esc(issue)}">
      <input type="hidden" name="qr_code" value="${esc(input.qrCode ?? "")}">
      <input type="hidden" name="br_click" value="${esc(input.brClick ?? "")}">
      <input type="hidden" name="utm_source" value="${esc(input.utmSource ?? "")}">
      <input type="hidden" name="utm_medium" value="${esc(input.utmMedium ?? "")}">
      <input type="hidden" name="utm_campaign" value="${esc(input.utmCampaign ?? "")}">

      <div class="ed-row">
        <div class="ed-field">
          <label for="lp-company">Business name</label>
          <input id="lp-company" type="text" name="company" required maxlength="160" autocomplete="organization" value="${esc(v.company ?? "")}">
        </div>
        <div class="ed-field">
          <label for="lp-name">Contact name</label>
          <input id="lp-name" type="text" name="name" required maxlength="120" autocomplete="name" value="${esc(v.name ?? "")}">
        </div>
      </div>

      <div class="ed-row">
        <div class="ed-field">
          <label for="lp-email">Email</label>
          <input id="lp-email" type="email" name="email" required maxlength="320" autocomplete="email" value="${esc(v.email ?? "")}">
        </div>
        <div class="ed-field">
          <label for="lp-category">Category</label>
          <select id="lp-category" name="category" required>
            <option value="">Select a category</option>
            ${CATEGORIES.map((cat) => `<option value="${esc(cat)}"${v.category === cat ? " selected" : ""}>${esc(cat)}</option>`).join("")}
          </select>
        </div>
      </div>

      <div class="ed-field">
        <label>Preferred format</label>
        <div class="ed-radios" role="radiogroup" aria-label="Preferred format">
          <label class="ed-radio"><input type="radio" name="preferred_format" value="print"${fmt === "print" ? " checked" : ""} required> Print</label>
          <label class="ed-radio"><input type="radio" name="preferred_format" value="digital"${fmt === "digital" ? " checked" : ""}> Digital</label>
          <label class="ed-radio"><input type="radio" name="preferred_format" value="both"${fmt === "both" ? " checked" : ""}> Both</label>
        </div>
      </div>

      <div class="ed-field">
        <label for="lp-message">Short note <span style="font-weight:400;color:var(--br-ink-3)">(optional)</span></label>
        <textarea id="lp-message" name="message" maxlength="1000" placeholder="Timing, neighbourhood focus, or questions">${esc(v.message ?? "")}</textarea>
      </div>

      <label class="ed-check">
        <input type="checkbox" name="consent" value="true" required${v.consent ? " checked" : ""}>
        <span>I'd like to hear back about a place in the edition. Unsubscribe any time.</span>
      </label>

      <div>
        <button class="ed-cta" type="submit" id="lp-submit">Request a place</button>
      </div>
    </form>
  </div>
</section>

<section class="ed-sec" aria-labelledby="ed-how-title">
  <h2 class="ed-h2" id="ed-how-title">How it works</h2>
  <div class="ed-grid ed-grid-4">
    <div class="ed-card">
      <div class="ed-step-num">1</div>
      <h3 class="ed-h3">Request</h3>
      <p class="ed-note" style="margin-top:0;color:var(--br-ink-2)">Share your business, category, and whether you want print, digital, or both.</p>
    </div>
    <div class="ed-card">
      <div class="ed-step-num">2</div>
      <h3 class="ed-h3">We reply by email</h3>
      <p class="ed-note" style="margin-top:0;color:var(--br-ink-2)">Our team replies directly with available inventory, specs, and timing.</p>
    </div>
    <div class="ed-card">
      <div class="ed-step-num">3</div>
      <h3 class="ed-h3">Artwork and proof</h3>
      <p class="ed-note" style="margin-top:0;color:var(--br-ink-2)">Review your page proof and tracked QR code before anything goes to press.</p>
    </div>
    <div class="ed-card">
      <div class="ed-step-num">4</div>
      <h3 class="ed-h3">Page</h3>
      <p class="ed-note" style="margin-top:0;color:var(--br-ink-2)">Your page runs in the issue alongside the companion digital edition.</p>
    </div>
  </div>
</section>`;

  const scripts = `<script>
(function(){
  var form = document.getElementById("local-paper-request-form");
  var status = document.getElementById("ed-form-status");
  var btn = document.getElementById("lp-submit");
  if (!form || !window.fetch) return;
  form.addEventListener("submit", function(ev){
    ev.preventDefault();
    var fd = new FormData(form);
    var payload = {
      kind: "local_paper_request",
      company: String(fd.get("company") || ""),
      name: String(fd.get("name") || ""),
      email: String(fd.get("email") || ""),
      message: String(fd.get("message") || ""),
      company_url: String(fd.get("company_url") || ""),
      path: window.location.pathname,
      fields: {
        category: String(fd.get("category") || ""),
        preferred_format: String(fd.get("preferred_format") || ""),
        consent: fd.get("consent") ? "true" : "",
        qr_code: String(fd.get("qr_code") || ""),
        br_click: String(fd.get("br_click") || ""),
        pub_slug: String(fd.get("pub_slug") || ""),
        pub_issue: String(fd.get("pub_issue") || "")
      },
      utm: {
        utm_source: String(fd.get("utm_source") || ""),
        utm_medium: String(fd.get("utm_medium") || ""),
        utm_campaign: String(fd.get("utm_campaign") || "")
      }
    };
    if (btn) btn.disabled = true;
    status.innerHTML = "";
    fetch("/v1/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    }).then(function(r){ return r.json().then(function(d){ return { ok: r.ok, d: d }; }); })
      .then(function(res){
        if (res.ok && res.d && res.d.ok) {
          window.location.assign(form.getAttribute("data-thanks") || "/editions/${encodeURIComponent(pubSlug)}/${encodeURIComponent(issue)}/thanks?kind=request");
        } else {
          if (btn) btn.disabled = false;
          status.innerHTML = '<p class="ed-status ed-status-err" role="alert">' + String((res.d && res.d.error) || "Please check your details and try again.").replace(/</g, "&lt;") + '</p>';
        }
      })
      .catch(function(){
        if (btn) btn.disabled = false;
        status.innerHTML = '<p class="ed-status ed-status-err" role="alert">Could not send right now. Please try again.</p>';
      });
  });
})();
</script>`;

  return editionShell({
    title: pubSlug === "rosedale" ? "Request a place | The Birch, Rosedale" : `Request a place | ${region} Edition`,
    description: `Partner inquiries for ${pubSlug === "rosedale" ? "The Birch, Rosedale" : `the ${region} edition`}. Print page, digital edition placement, and tracked QR reporting, by request.`,
    canonical: `https://birchreserve.net/editions/${encodeURIComponent(pubSlug)}/request`,
    pubSlug,
    issue,
    active: "request",
    body,
    scripts,
  });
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
          <input id="ed-reader-first-name" type="text" name="first_name" required maxlength="80" autocomplete="given-name" value="${esc(sv.first_name ?? "")}">
        </div>
        <div class="ed-field">
          <label for="ed-reader-postal">Postal code</label>
          <input id="ed-reader-postal" type="text" name="postal_code" required maxlength="10" autocomplete="postal-code" placeholder="M4W 1A8" value="${esc(sv.postal_code ?? "")}">
        </div>
      </div>
      <div class="ed-field">
        <label for="ed-reader-email">Email</label>
        <input id="ed-reader-email" type="email" name="email" required maxlength="320" autocomplete="email" placeholder="you@example.com" value="${esc(sv.email ?? "")}">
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

/** GET /editions/:pubSlug/:issue/thanks — confirmation after a request or reader signup (noindex). */
export function renderEditionThanksPage(input: { pubSlug: string; issue: string; kind: "request" | "reader" }): string {
  const { pubSlug, issue, kind } = input;
  const region = workingRegionLabel(pubSlug);
  const readerHref = `/editions/${encodeURIComponent(pubSlug)}/${encodeURIComponent(issue)}`;
  const requestHref = `/editions/${encodeURIComponent(pubSlug)}/request`;

  const body = kind === "reader"
    ? `<section class="ed-card" style="max-width:620px;margin:24px auto">
  <span class="ed-eyebrow">${esc(region)} · Issue ${esc(issue)}</span>
  <h1 class="ed-h1" style="font-size:32px">You're on the reader list</h1>
  <p class="ed-lede" style="font-size:16px">Thanks for signing up. Companion notes and edition updates will arrive by email. Free, and you can unsubscribe any time.</p>
  <p style="margin-top:22px"><a class="ed-cta" href="${readerHref}">Return to the digital edition</a></p>
</section>`
    : `<section class="ed-card" style="max-width:620px;margin:24px auto">
  <span class="ed-eyebrow">${esc(region)} · Friends of the Chapter</span>
  <h1 class="ed-h1" style="font-size:32px">Request received</h1>
  <p class="ed-lede" style="font-size:16px">Thank you. Our team reviews every placement inquiry by hand and replies by email with available formats and next steps.</p>
  <p class="ed-note">No payment is taken online. Nothing runs until you review and approve your proof.</p>
  <p style="margin-top:22px;display:flex;gap:12px;flex-wrap:wrap"><a class="ed-cta" href="${readerHref}">View the digital edition</a><a class="ed-nav" style="display:inline-flex;align-items:center;padding:0 12px;font-size:14px" href="${requestHref}">Submit another request</a></p>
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
.mk-map-layout{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,.95fr);gap:20px;align-items:start}
.mk-card{background:#fff;border:1px solid rgba(148,163,184,.45);border-radius:10px;padding:22px}
.mk-card-ink{background:var(--mk-ink);color:#FAF9F6;border-color:var(--mk-ink)}
.mk-card-ink .mk-h2,.mk-card-ink .mk-h3{color:#FAF9F6}
.mk-card-ink .mk-muted{color:#CBD5E1}
.mk-muted{font-size:13.5px;color:var(--mk-ag);margin:0;line-height:1.55}
.mk-fine{font-size:12px;color:var(--mk-ag);margin:12px 0 0;line-height:1.5}
.mk-pill{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;border:1px solid rgba(148,163,184,.5);background:#FAF9F6;color:var(--mk-ink)}
.mk-pill-em{background:#ECFDF5;border-color:#A7F3D0;color:#065F46}
.mk-pill-bl{background:#F0F9FF;border-color:#BAE6FD;color:#075985}
.mk-pill-warn{background:#FFFBEB;border-color:#FDE68A;color:#92400E}
.mk-map-frame{background:#fff;border:1px solid rgba(148,163,184,.5);border-radius:10px;padding:16px}
.mk-map-svg{display:block;width:100%;height:auto;border-radius:6px;background:#FAF9F6}
.mk-legend{display:flex;flex-wrap:wrap;gap:10px 16px;margin-top:12px;padding-top:12px;border-top:1px solid #E2E8F0;font-size:12px;color:var(--mk-ag)}
.mk-legend-item{display:inline-flex;align-items:center;gap:6px}
.mk-swatch{width:12px;height:12px;border-radius:3px;display:inline-block;flex:0 0 auto}
.mk-list{list-style:none;padding:0;margin:14px 0 0;display:grid;gap:10px}
.mk-list li{padding:12px 14px;border:1px solid #E2E8F0;border-radius:8px;background:#FAF9F6}
.mk-list-head{display:flex;align-items:baseline;justify-content:space-between;gap:10px;flex-wrap:wrap}
.mk-list-title{font-size:14px;font-weight:600;color:var(--mk-ink)}
.mk-list-count{font-size:12px;font-weight:600;color:var(--mk-bl)}
.mk-list-desc{font-size:12.5px;color:var(--mk-ag);margin:4px 0 0;line-height:1.45}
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
.mk-cta-band{margin-top:52px;background:var(--mk-ink);color:#FAF9F6;border-radius:14px;padding:32px 28px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:20px}
.mk-cta-band .mk-h2{color:#FAF9F6;margin-bottom:6px}
.mk-cta-band .mk-muted{color:#CBD5E1;max-width:540px}
.mk-cta-band .mk-btn-sec{background:transparent;color:#FAF9F6;border-color:rgba(250,249,246,.35)}
.mk-cta-band .mk-btn-sec:hover{border-color:#FAF9F6;background:rgba(255,255,255,.08)}
.mk-foot{border-top:1px solid rgba(148,163,184,.45);margin-top:48px;padding:24px 20px 44px;color:var(--mk-ag);font-size:13px}
.mk-foot-in{max-width:1040px;margin:0 auto;display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px 24px}
.mk-foot-links{display:flex;flex-wrap:wrap;gap:10px 18px}
.mk-foot-links a{color:var(--mk-ink);text-decoration:underline;text-underline-offset:3px}
@media(max-width:860px){.mk-stats,.mk-grid-4,.mk-pilot-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.mk-map-layout,.mk-grid-3,.mk-flatrows{grid-template-columns:1fr}}
@media(max-width:600px){.mk-wrap{padding:24px 16px 56px}.mk-grid-2,.mk-stats,.mk-grid-4,.mk-pilot-grid{grid-template-columns:1fr}.mk-head-in{padding:10px 16px}.mk-cta-band{padding:24px 20px}.mk-btn{width:100%}}`;

/** GET /thebirch/media-kit : draft-gated editorial media kit overview for The Birch, Rosedale. */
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
        <span class="mk-eyebrow"><span class="mk-dot mk-dot-bl" aria-hidden="true"></span>Distribution Footprint · M4W &amp; M4T</span>
        <h2 class="mk-h2" id="mk-map-title">Mapped coverage area &amp; local business corridors</h2>
      </div>
      <p class="mk-secdeck">One contiguous midtown Toronto footprint spanning South and North Rosedale (M4W) and Moore Park / Summerhill (M4T), anchored by three walkable retail strips.</p>
    </div>

    <div class="mk-map-layout">
      <figure class="mk-map-frame" style="margin:0">
        <svg class="mk-map-svg" viewBox="0 0 760 440" role="img" aria-label="Coverage diagram of M4W Rosedale and M4T Moore Park and Summerhill in Toronto showing Yonge Street, Mount Pleasant Road, St. Clair Avenue East, Bloor Street East, Bayview Avenue, and local commercial strip corridors">
          <rect width="760" height="440" fill="#FAF9F6"/>
          <!-- Subtle greenbelt / ravine backdrop -->
          <path d="M520 20 L740 20 L740 420 L480 420 C520 355 565 300 570 230 C575 160 540 90 520 20 Z" fill="#ECFDF5" opacity="0.8"/>
          <path d="M165 335 C270 322 395 328 535 292 L550 322 C410 358 275 352 165 362 Z" fill="#D1FAE5" opacity="0.7"/>
          <path d="M210 105 C320 98 445 104 548 118 L545 138 C442 124 322 118 210 124 Z" fill="#D1FAE5" opacity="0.65"/>

          <!-- M4T Moore Park & Summerhill North polygon -->
          <path d="M165 56 L516 56 L546 184 L165 206 Z" fill="#0091DA" fill-opacity="0.11" stroke="#0091DA" stroke-width="2.2" stroke-linejoin="round"/>
          <!-- M4W North & South Rosedale polygon -->
          <path d="M165 206 L546 184 L570 264 L520 364 L165 376 Z" fill="#00B863" fill-opacity="0.12" stroke="#00B863" stroke-width="2.2" stroke-linejoin="round"/>

          <!-- Major streets -->
          <!-- St. Clair Ave E -->
          <line x1="65" y1="68" x2="660" y2="68" stroke="#64748B" stroke-width="2.5"/>
          <!-- CPR Rail Line / Summerhill corridor -->
          <line x1="65" y1="208" x2="620" y2="182" stroke="#94A3B8" stroke-width="2" stroke-dasharray="6 5"/>
          <!-- Bloor St E -->
          <line x1="65" y1="376" x2="660" y2="376" stroke="#64748B" stroke-width="2.5"/>
          <!-- Yonge St -->
          <line x1="165" y1="26" x2="165" y2="414" stroke="#0F172A" stroke-width="3.2"/>
          <!-- Mt. Pleasant Rd -->
          <line x1="364" y1="26" x2="352" y2="395" stroke="#64748B" stroke-width="2.2"/>
          <!-- Bayview Ave -->
          <path d="M535 28 C552 135 588 228 532 396" fill="none" stroke="#64748B" stroke-width="2.2"/>

          <!-- Commercial strip highlights (strip copy placement corridors) -->
          <line x1="165" y1="74" x2="165" y2="368" stroke="#00B863" stroke-width="8" stroke-linecap="round" opacity="0.32"/>
          <line x1="165" y1="196" x2="300" y2="190" stroke="#0091DA" stroke-width="7" stroke-linecap="round" opacity="0.32"/>
          <line x1="364" y1="68" x2="358" y2="178" stroke="#0091DA" stroke-width="6" stroke-linecap="round" opacity="0.28"/>

          <!-- TTC Stations -->
          <circle cx="165" cy="68" r="5.5" fill="#0F172A" stroke="#FAF9F6" stroke-width="2"/>
          <circle cx="165" cy="196" r="5.5" fill="#0F172A" stroke="#FAF9F6" stroke-width="2"/>
          <circle cx="165" cy="306" r="5.5" fill="#0F172A" stroke="#FAF9F6" stroke-width="2"/>
          <circle cx="165" cy="376" r="5.5" fill="#0F172A" stroke="#FAF9F6" stroke-width="2"/>

          <!-- FSA & Neighbourhood Labels -->
          <rect x="218" y="102" width="126" height="46" rx="6" fill="#FFFFFF" fill-opacity="0.92" stroke="#0091DA" stroke-width="1.2"/>
          <text x="281" y="122" text-anchor="middle" font-family="IBM Plex Sans,sans-serif" font-size="14" font-weight="600" fill="#0F172A">M4T</text>
          <text x="281" y="139" text-anchor="middle" font-family="IBM Plex Sans,sans-serif" font-size="11" fill="#64748B">Moore Park &amp; Summerhill</text>

          <rect x="220" y="252" width="136" height="48" rx="6" fill="#FFFFFF" fill-opacity="0.92" stroke="#00B863" stroke-width="1.2"/>
          <text x="288" y="272" text-anchor="middle" font-family="IBM Plex Sans,sans-serif" font-size="14" font-weight="600" fill="#0F172A">M4W</text>
          <text x="288" y="289" text-anchor="middle" font-family="IBM Plex Sans,sans-serif" font-size="11" fill="#64748B">North &amp; South Rosedale</text>

          <!-- Street & Landmark Labels -->
          <text x="72" y="61" font-family="IBM Plex Sans,sans-serif" font-size="11" font-weight="600" fill="#475569">St. Clair Ave E</text>
          <text x="72" y="395" font-family="IBM Plex Sans,sans-serif" font-size="11" font-weight="600" fill="#475569">Bloor St E</text>
          <text x="153" y="256" text-anchor="end" font-family="IBM Plex Sans,sans-serif" font-size="11.5" font-weight="600" fill="#0F172A">Yonge St</text>
          <text x="153" y="270" text-anchor="end" font-family="IBM Plex Sans,sans-serif" font-size="10" fill="#64748B">Commercial strip</text>
          <text x="372" y="128" font-family="IBM Plex Sans,sans-serif" font-size="10.5" font-weight="600" fill="#475569">Mt. Pleasant Rd</text>
          <text x="582" y="198" font-family="IBM Plex Sans,sans-serif" font-size="10.5" font-weight="600" fill="#475569">Bayview Ave</text>
          <text x="585" y="213" font-family="IBM Plex Sans,sans-serif" font-size="10" fill="#64748B">&amp; Don Valley</text>
          <text x="415" y="328" font-family="IBM Plex Sans,sans-serif" font-size="10" font-style="italic" fill="#065F46">Rosedale Valley</text>
          <text x="415" y="182" font-family="IBM Plex Sans,sans-serif" font-size="10" fill="#64748B">CPR Tracks / Summerhill</text>

          <!-- Station labels -->
          <text x="154" y="72" text-anchor="end" font-family="IBM Plex Sans,sans-serif" font-size="10" fill="#0F172A">St. Clair</text>
          <text x="154" y="200" text-anchor="end" font-family="IBM Plex Sans,sans-serif" font-size="10" fill="#0F172A">Summerhill</text>
          <text x="154" y="310" text-anchor="end" font-family="IBM Plex Sans,sans-serif" font-size="10" fill="#0F172A">Rosedale</text>
          <text x="154" y="372" text-anchor="end" font-family="IBM Plex Sans,sans-serif" font-size="10" fill="#0F172A">Bloor-Yonge</text>

          <!-- Compass N -->
          <g transform="translate(706,52)">
            <circle cx="0" cy="0" r="18" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="1"/>
            <path d="M0 -10 L4 4 L0 1 L-4 4 Z" fill="#0F172A"/>
            <text x="0" y="14" text-anchor="middle" font-family="IBM Plex Sans,sans-serif" font-size="9" font-weight="600" fill="#64748B">N</text>
          </g>
        </svg>
        <div class="mk-legend" aria-label="Map legend">
          <span class="mk-legend-item"><span class="mk-swatch" style="background:rgba(0,184,99,.25);border:1.5px solid #00B863"></span>M4W · Rosedale residential</span>
          <span class="mk-legend-item"><span class="mk-swatch" style="background:rgba(0,145,218,.2);border:1.5px solid #0091DA"></span>M4T · Moore Park &amp; Summerhill</span>
          <span class="mk-legend-item"><span class="mk-swatch" style="background:rgba(0,184,99,.45)"></span>Strip copy retail corridors</span>
          <span class="mk-legend-item"><span class="mk-swatch" style="background:#D1FAE5"></span>Ravines &amp; parkland</span>
        </div>
        <figcaption class="mk-fine">Schematic FSA coverage diagram for M4W &amp; M4T (City of Toronto Rosedale-Moore Park approximation). Door routes target ground-level residential homes and selected lobbies; strip copies target walkable local retail.</figcaption>
      </figure>

      <div class="mk-card">
        <span class="mk-pill mk-pill-bl">Approximate commercial density</span>
        <h3 class="mk-h3" style="margin-top:12px">Businesses across M4W &amp; M4T</h3>
        <p class="mk-muted">Beyond residential doors, M4W and M4T are bordered by three high-foot-traffic neighbourhood strips with roughly <strong>300+ approximate local storefronts and practices</strong> (wellness, dining, specialty retail, clinics, and professional services).</p>
        <ul class="mk-list">
          <li>
            <div class="mk-list-head">
              <span class="mk-list-title">Yonge St (Bloor to St. Clair)</span>
              <span class="mk-list-count">Approx. 180 to 240 businesses</span>
            </div>
            <p class="mk-list-desc">Primary commercial spine linking Rosedale, Summerhill, and Yonge &amp; St. Clair: studios, physio and dental clinics, cafes, specialty food, boutiques, and restaurants.</p>
          </li>
          <li>
            <div class="mk-list-head">
              <span class="mk-list-title">Summerhill &amp; Shaftesbury Pocket</span>
              <span class="mk-list-count">Approx. 40 to 60 businesses</span>
            </div>
            <p class="mk-list-desc">High-frequency neighbourhood errands around Summerhill Station: specialty grocers, bakeries, optometry, vet care, wine, and personal wellness.</p>
          </li>
          <li>
            <div class="mk-list-head">
              <span class="mk-list-title">Mt. Pleasant &amp; St. Clair E Edge</span>
              <span class="mk-list-count">Approx. 60 to 90 businesses</span>
            </div>
            <p class="mk-list-desc">Neighbourhood hospitality, fitness, home design, and local service providers serving Moore Park and North Rosedale households.</p>
          </li>
        </ul>
        <p class="mk-fine"><strong>Transparency note:</strong> Business counts above are approximate street-level corridor estimates for M4W and M4T commercial strips, not a registry of advertisers or Birch Reserve partners. Strip copies (1,000 per issue) are placed selectively across participating local counters and waiting areas.</p>
      </div>
    </div>
  </section>

  <section class="mk-sec" id="demographics" aria-labelledby="mk-demo-title">
    <div class="mk-sechead">
      <div>
        <span class="mk-eyebrow"><span class="mk-dot" aria-hidden="true"></span>Verified Audience Profile · Rosedale-Moore Park</span>
        <h2 class="mk-h2" id="mk-demo-title">Postal-code demographics &amp; local household signals</h2>
      </div>
      <p class="mk-secdeck">Every benchmark below is sourced from public City of Toronto Neighbourhood Profile (2021 Census / Statistics Canada) and City of Toronto Open Data records.</p>
    </div>

    <div class="mk-grid mk-grid-4">
      <div class="mk-stat">
        <div class="mk-stat-v">$334K</div>
        <div class="mk-stat-l">Avg household income</div>
        <div class="mk-stat-s">Rosedale-Moore Park, before tax (2021 Census / StatCan)</div>
      </div>
      <div class="mk-stat">
        <div class="mk-stat-v">$2.66M</div>
        <div class="mk-stat-l">Avg dwelling value</div>
        <div class="mk-stat-s">Owner-estimated residential average (2021 Census / StatCan)</div>
      </div>
      <div class="mk-stat">
        <div class="mk-stat-v">3,490</div>
        <div class="mk-stat-l">Ground-level homes</div>
        <div class="mk-stat-s">Detached, semi-detached &amp; row houses suited for door drops</div>
      </div>
      <div class="mk-stat">
        <div class="mk-stat-v">9,879</div>
        <div class="mk-stat-l">Occupied dwellings</div>
        <div class="mk-stat-s">Total private residential households in neighbourhood profile</div>
      </div>
    </div>

    <div class="mk-grid mk-grid-3" style="margin-top:16px">
      <div class="mk-card">
        <span class="mk-pill">Household composition</span>
        <h3 class="mk-h3" style="margin-top:10px">Established homeowners &amp; families</h3>
        <p class="mk-muted">M4W and M4T combine long-tenure detached-home households in North and South Rosedale and Moore Park with walkable condo and townhome households along Yonge Street and St. Clair.</p>
      </div>
      <div class="mk-card">
        <span class="mk-pill mk-pill-em">Active home investment</span>
        <h3 class="mk-h3" style="margin-top:10px">309 permits filed in 2026</h3>
        <p class="mk-muted">City of Toronto Open Data (Dec 2026) shows 309 active building permits filed in M4W &amp; M4T in 2026 (199 in M4W) and 1,765 active projects on file, including 30 mentioning elevators and 14 pools.</p>
      </div>
      <div class="mk-card">
        <span class="mk-pill mk-pill-bl">Category fit</span>
        <h3 class="mk-h3" style="margin-top:10px">Wellness, dining, home &amp; travel</h3>
        <p class="mk-muted">Editorial coverage is built around everyday neighbourhood spend: movement and recovery, preventative health, specialty food and restaurants, architecture and home services, and nonstop winter escapes from YYZ.</p>
      </div>
    </div>
    <p class="mk-fine">Sources: City of Toronto Neighbourhood Profile (Rosedale-Moore Park, 2021 Census of Population / Statistics Canada) for income, dwelling value, and household counts; City of Toronto Open Data (counted December 2026) for M4W &amp; M4T building permits. Area-level benchmarks are not audience or campaign guarantees.</p>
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

  <section class="mk-sec" id="field-pilot" aria-labelledby="mk-pilot-title">
    <div class="mk-card mk-card-ink">
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px">
        <span class="mk-eyebrow" style="margin-bottom:0;color:#94A3B8"><span class="mk-dot" aria-hidden="true"></span>Field Operations Proof</span>
        <span class="mk-pill mk-pill-warn">Separate Toronto door-drop pilot, Dec 2026; not Issue 01 Rosedale results</span>
      </div>
      <h2 class="mk-h2" id="mk-pilot-title" style="margin-top:12px">GPS Field Verification Pilot Summary</h2>
      <p class="mk-muted" style="max-width:720px">Before launching Issue 01 in Rosedale, we field-tested our GPS-tracked door delivery workflow and permanent QR scan logging on a separate residential Toronto route in December 2026.</p>
      <div class="mk-pilot-grid" aria-label="GPS Field Verification pilot metrics">
        <div class="mk-pilot-cell">
          <div class="mk-pilot-v">472</div>
          <div class="mk-pilot-l">Doors walked &amp; GPS-logged</div>
        </div>
        <div class="mk-pilot-cell">
          <div class="mk-pilot-v">11.5 km</div>
          <div class="mk-pilot-l">Verified route distance</div>
        </div>
        <div class="mk-pilot-cell">
          <div class="mk-pilot-v">3.4%</div>
          <div class="mk-pilot-l">Door QR scan rate</div>
        </div>
        <div class="mk-pilot-cell">
          <div class="mk-pilot-v">26</div>
          <div class="mk-pilot-l">Total QR scans recorded</div>
        </div>
      </div>
      <p class="mk-fine" style="color:#CBD5E1"><strong>Disclosure:</strong> Separate Toronto door-drop pilot, Dec 2026; not Issue 01 Rosedale results. Historical pilot metrics are shared to demonstrate operational verification and QR instrumentation, not as a scan or response guarantee for Issue 01.</p>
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
      <a href="/thebirch/rosedale/request">Request a Place</a>
      <a href="/">Back to Birch Reserve</a>
    </nav>
  </div>
</footer>
</body>
</html>`;
}
