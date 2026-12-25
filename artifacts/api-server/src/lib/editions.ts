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
      <a href="${requestHref}"${opts.active === "request" ? ' aria-current="page"' : ""}>Request a place</a>
    </nav>
  </div>
</header>
<main class="ed-wrap">${opts.body}</main>
<footer class="ed-foot">
  <div class="ed-foot-in">
    <div>Requests only; our team replies by email. <a href="${requestHref}">Partner inquiries</a> · <a href="${readerHref}">Digital edition</a></div>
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
