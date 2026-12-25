/**
 * Hidden self-serve acceptance-gated checkout preview for The Birch editions.
 *
 * Served strictly behind the editions preview gate with `noindex, nofollow`
 * and NOT linked from public navigation, homepage, media kit, or issue pages
 * while The Birch remains request-only pre-fulfillment.
 *
 * Staging only: zero live Stripe charges or PaymentIntents are created here.
 * Structured so Birch Ad Engine can plug in Stripe manual-capture PaymentIntents next.
 */
import { randomBytes } from "node:crypto";
import { workingAreaTag, workingRegionLabel } from "./editions";

export const EDITORIAL_POLISH_ADDON_CAD_CENTS = 25000;

export type CheckoutPreviewTier = "half_page" | "full_page";

export type PrintPlacementSpec = {
  tier: CheckoutPreviewTier;
  label: string;
  trimWidthIn: number;
  trimHeightIn: number;
  bleedIn: number;
  bleedWidthIn: number;
  bleedHeightIn: number;
  dpi: number;
  trimWidthPx: number;
  trimHeightPx: number;
  bleedWidthPx: number;
  bleedHeightPx: number;
  orientation: "portrait" | "landscape";
};

export const PRINT_PLACEMENT_SPECS: Record<CheckoutPreviewTier, PrintPlacementSpec> = {
  full_page: {
    tier: "full_page",
    label: "Full Page",
    trimWidthIn: 9,
    trimHeightIn: 12,
    bleedIn: 0.125,
    bleedWidthIn: 9.25,
    bleedHeightIn: 12.25,
    dpi: 300,
    trimWidthPx: 2700,
    trimHeightPx: 3600,
    bleedWidthPx: 2775,
    bleedHeightPx: 3675,
    orientation: "portrait",
  },
  half_page: {
    tier: "half_page",
    label: "Half Page",
    trimWidthIn: 9,
    trimHeightIn: 6,
    bleedIn: 0.125,
    bleedWidthIn: 9.25,
    bleedHeightIn: 6.25,
    dpi: 300,
    trimWidthPx: 2700,
    trimHeightPx: 1800,
    bleedWidthPx: 2775,
    bleedHeightPx: 1875,
    orientation: "landscape",
  },
};

export type CheckoutPreviewStageResult =
  | {
      ok: true;
      staging_preview: true;
      live_charge: false;
      preview_ref: string;
      received_at: string;
      submission: {
        pub_slug: string;
        placement_tier: CheckoutPreviewTier;
        placement_label: string;
        preferred_issue: string;
        business_name: string;
        contact_name: string;
        email: string;
        category: string;
        blurb: string;
        qr_destination_url: string | null;
        editorial_polish: boolean;
        artwork_meta: {
          file_name: string | null;
          mime_type: string | null;
          file_size_bytes: number | null;
          width_px: number | null;
          height_px: number | null;
          preflight_status: "pass" | "warning" | "not_uploaded";
        };
      };
      stripe_integration_contract: {
        mode: "staging_preview_only";
        capture_method: "manual";
        currency: "cad";
        placement_tier: CheckoutPreviewTier;
        placement_rate_status: "staging_preview_locked_upon_print_quote";
        editorial_polish_selected: boolean;
        editorial_polish_cad_cents: number;
        qr_redirect_pattern: "/v1/ads/qr/:code";
        hold_policy: string;
        metadata: Record<string, string>;
      };
    }
  | { ok: false; error: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_MIME = new Set(["application/pdf", "image/png", "image/jpeg"]);
const ALLOWED_PREFLIGHT = new Set(["pass", "warning", "not_uploaded"]);
const str = (v: unknown, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : "");

function cleanOptionalUrl(raw: unknown): string | null {
  const s = str(raw, 400);
  if (!s) return null;
  try {
    const withProto = /^https?:\/\//i.test(s) ? s : `https://${s}`;
    const u = new URL(withProto);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (!u.hostname || !u.hostname.includes(".")) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/**
 * Validate a staging checkout-preview submission and return the structured
 * Stripe manual-capture PaymentIntent contract without creating any live charge.
 */
export function validateCheckoutPreviewSubmission(
  pubSlug: string,
  body: Record<string, unknown>,
): CheckoutPreviewStageResult {
  const rawTier = str(body.placement_tier, 30).toLowerCase();
  if (rawTier !== "half_page" && rawTier !== "full_page") {
    return { ok: false, error: "Select Half Page or Full Page for self-serve preview. For Advertorials, use Inquire Within." };
  }
  const tier: CheckoutPreviewTier = rawTier;
  const spec = PRINT_PLACEMENT_SPECS[tier];

  const businessName = str(body.business_name ?? body.company, 160);
  const contactName = str(body.contact_name ?? body.name, 120);
  const email = str(body.email, 320).toLowerCase();
  const category = str(body.category, 120);
  const preferredIssue = str(body.preferred_issue, 80) || "Issue 01 (February 2027)";
  const blurb = str(body.blurb, 280);
  const editorialPolish =
    body.editorial_polish === true ||
    body.editorial_polish === "true" ||
    body.editorial_polish === "on" ||
    body.editorial_polish === "1";
  const consent =
    body.consent === true ||
    body.consent === "true" ||
    body.consent === "on" ||
    body.consent === "1";
  const qrUrlRaw = str(body.qr_destination_url, 400);
  const qrDestinationUrl = cleanOptionalUrl(qrUrlRaw);

  if (!businessName || !contactName || !EMAIL_RE.test(email) || !category) {
    return { ok: false, error: "Provide your business name, contact name, valid email, and category." };
  }
  if (!blurb || blurb.length < 10) {
    return { ok: false, error: "Add a short blurb (at least 10 characters) for editorial review." };
  }
  if (qrUrlRaw && !qrDestinationUrl) {
    return { ok: false, error: "Enter a valid website URL for your permanent print QR code, or leave it blank." };
  }
  if (!consent) {
    return { ok: false, error: "Confirm that you understand this is a staging preview with zero live charges." };
  }

  const rawArt = (body.artwork_meta && typeof body.artwork_meta === "object" ? body.artwork_meta : {}) as Record<string, unknown>;
  const fileName = str(rawArt.file_name, 200) || null;
  const rawMime = str(rawArt.mime_type, 80).toLowerCase();
  const mimeType = ALLOWED_MIME.has(rawMime) ? rawMime : null;
  const rawSize = typeof rawArt.file_size_bytes === "number" ? rawArt.file_size_bytes : Number(rawArt.file_size_bytes);
  const fileSizeBytes = Number.isFinite(rawSize) && rawSize > 0 ? Math.round(rawSize) : null;
  const rawW = typeof rawArt.width_px === "number" ? rawArt.width_px : Number(rawArt.width_px);
  const widthPx = Number.isFinite(rawW) && rawW > 0 ? Math.round(rawW) : null;
  const rawH = typeof rawArt.height_px === "number" ? rawArt.height_px : Number(rawArt.height_px);
  const heightPx = Number.isFinite(rawH) && rawH > 0 ? Math.round(rawH) : null;
  const rawPf = str(rawArt.preflight_status, 30).toLowerCase();
  const preflightStatus = (ALLOWED_PREFLIGHT.has(rawPf) ? rawPf : fileName ? "warning" : "not_uploaded") as
    | "pass"
    | "warning"
    | "not_uploaded";

  if (!fileName && !editorialPolish) {
    return { ok: false, error: "Attach print-ready artwork (PDF, PNG, or JPG) or toggle the $250 CAD Editorial Polish add-on." };
  }
  if (fileName && !mimeType) {
    return { ok: false, error: "Artwork must be a print-ready PDF, PNG, or JPG file." };
  }

  const previewRef = `stg_${pubSlug}_${randomBytes(6).toString("hex")}`;

  return {
    ok: true,
    staging_preview: true,
    live_charge: false,
    preview_ref: previewRef,
    received_at: new Date().toISOString(),
    submission: {
      pub_slug: pubSlug,
      placement_tier: tier,
      placement_label: spec.label,
      preferred_issue: preferredIssue,
      business_name: businessName,
      contact_name: contactName,
      email,
      category,
      blurb,
      qr_destination_url: qrDestinationUrl,
      editorial_polish: editorialPolish,
      artwork_meta: {
        file_name: fileName,
        mime_type: mimeType,
        file_size_bytes: fileSizeBytes,
        width_px: widthPx,
        height_px: heightPx,
        preflight_status: preflightStatus,
      },
    },
    stripe_integration_contract: {
      mode: "staging_preview_only",
      capture_method: "manual",
      currency: "cad",
      placement_tier: tier,
      placement_rate_status: "staging_preview_locked_upon_print_quote",
      editorial_polish_selected: editorialPolish,
      editorial_polish_cad_cents: editorialPolish ? EDITORIAL_POLISH_ADDON_CAD_CENTS : 0,
      qr_redirect_pattern: "/v1/ads/qr/:code",
      hold_policy:
        "Card is pre-authorized only with Stripe manual capture. Payment captures strictly after manual editorial acceptance; declined submissions release the hold automatically.",
      metadata: {
        pub_slug: pubSlug,
        placement_tier: tier,
        preferred_issue: preferredIssue,
        category,
        editorial_polish: editorialPolish ? "true" : "false",
        preflight_status: preflightStatus,
        preview_ref: previewRef,
      },
    },
  };
}

const esc = (s: unknown): string =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const CATEGORIES = [
  "Physio & recovery",
  "Dental, optometry & skin",
  "Dining, cafes & markets",
  "Fitness & studios",
  "Home & design",
  "Veterinary & pet",
  "Local retail & lifestyle",
  "Professional services",
  "Other",
] as const;

const ISSUES = [
  "Issue 01 (February 2027)",
  "Issue 02 (March 2027)",
  "Issue 03 (April 2027)",
  "Multi-issue reserve (3+ issues)",
] as const;

const CHECKOUT_PREVIEW_CSS = `:root{
  --cb-paper:#FAF9F6;
  --cb-surface:#FFFFFF;
  --cb-ink:#0F172A;
  --cb-em:#00B863;
  --cb-bl:#0091DA;
  --cb-si:#94A3B8;
  --cb-ag:#64748B;
  --cb-line:#E2E8F0;
  --cb-sans:"IBM Plex Sans",system-ui,-apple-system,"Segoe UI",sans-serif;
  --cb-serif:Fraunces,Georgia,serif;
  --cb-mono:"IBM Plex Mono",ui-monospace,SFMono-Regular,Menlo,monospace;
}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:var(--cb-paper);color:var(--cb-ink);font-family:var(--cb-sans);font-size:15px;line-height:1.58;-webkit-font-smoothing:antialiased;overflow-x:clip}
a{color:var(--cb-ink);text-underline-offset:3px}
a:focus-visible,button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible,summary:focus-visible{outline:2px solid var(--cb-bl);outline-offset:2px}
.cp-banner{background:#FFFFFF;border-bottom:1px solid var(--cb-line);padding:8px 20px;font-size:12.5px;color:var(--cb-ag)}
.cp-banner-in{max-width:1080px;margin:0 auto;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 16px}
.cp-badge{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;border:1px solid rgba(148,163,184,.55);background:var(--cb-paper);color:var(--cb-ink);white-space:nowrap}
.cp-badge-em{background:#ECFDF5;border-color:#A7F3D0;color:#065F46}
.cp-badge-bl{background:#F0F9FF;border-color:#BAE6FD;color:#075985}
.cp-badge-warn{background:#FFFBEB;border-color:#FDE68A;color:#92400E}
.cp-badge-err{background:#FEF2F2;border-color:#FECACA;color:#991B1B}
.cp-dot{display:inline-block;width:7px;height:7px;border-radius:999px;background:var(--cb-em);flex:0 0 auto}
.cp-dot-bl{background:var(--cb-bl)}
.cp-head{position:sticky;top:0;z-index:20;background:rgba(250,249,246,.96);backdrop-filter:blur(8px);border-bottom:1px solid rgba(148,163,184,.38)}
.cp-head-in{max-width:1080px;margin:0 auto;padding:8px 20px;min-height:58px;display:flex;align-items:center;justify-content:space-between;gap:8px 18px;flex-wrap:wrap}
.cp-brand{display:inline-flex;align-items:center;gap:10px;min-height:44px;text-decoration:none}
.cp-wordmark{font-family:var(--cb-serif);font-size:20px;line-height:1.1;color:var(--cb-ink);font-weight:500;white-space:nowrap}
.cp-wordmark i{font-style:italic}
.cp-subtag{font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--cb-ag);white-space:nowrap}
.cp-nav{display:flex;align-items:center;gap:4px 6px;flex-wrap:wrap}
.cp-nav a{display:inline-flex;align-items:center;min-height:44px;padding:0 12px;border-radius:8px;font-size:13px;font-weight:500;color:var(--cb-ag);text-decoration:none}
.cp-nav a:hover{background:#F1F5F9;color:var(--cb-ink)}
.cp-wrap{max-width:1080px;margin:0 auto;padding:28px 20px 80px}
.cp-hero{max-width:720px}
.cp-eyebrow{display:inline-flex;align-items:center;gap:8px;font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--cb-ag);margin-bottom:8px}
.cp-h1{font-family:var(--cb-serif);font-size:clamp(30px,4.5vw,44px);line-height:1.08;font-weight:500;margin:0 0 10px;letter-spacing:-.02em;color:var(--cb-ink)}
.cp-h1 i{font-style:italic}
.cp-h2{font-family:var(--cb-serif);font-size:clamp(21px,2.6vw,26px);line-height:1.18;font-weight:500;margin:0 0 4px;color:var(--cb-ink);letter-spacing:-.015em}
.cp-h3{font-size:15.5px;font-weight:600;margin:0 0 5px;color:var(--cb-ink)}
.cp-lede{font-size:16px;line-height:1.58;color:var(--cb-ag);margin:0 0 14px}
.cp-pills-row{display:flex;flex-wrap:wrap;gap:8px}
.cp-layout{display:grid;grid-template-columns:minmax(0,1.55fr) minmax(0,.95fr);gap:24px;margin-top:26px;align-items:start}
.cp-main{display:grid;gap:20px}
.cp-side{position:sticky;top:74px;display:grid;gap:14px}
.cp-card{background:var(--cb-surface);border:1px solid rgba(148,163,184,.4);border-radius:16px;padding:24px}
.cp-step-head{display:flex;align-items:flex-start;gap:12px;margin-bottom:16px}
.cp-step-num{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:999px;background:var(--cb-paper);border:1px solid var(--cb-si);font-size:12px;font-weight:600;color:var(--cb-ink);flex:0 0 auto;margin-top:2px}
.cp-tiers{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
.cp-tier{position:relative;display:flex;flex-direction:column;justify-content:space-between;gap:12px;min-width:0;background:var(--cb-paper);border:1.5px solid rgba(148,163,184,.45);border-radius:12px;padding:18px;transition:transform .16s cubic-bezier(.2,.8,.2,1),opacity .16s ease}
.cp-tier-wide{grid-column:1/-1;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:16px 20px}
.cp-tier-selectable{cursor:pointer}
.cp-tier-selectable:hover{border-color:var(--cb-ink);background:#FFFFFF;transform:translateY(-1px)}
.cp-tier-selectable:active{transform:translateY(0)}
.cp-tier.is-selected{background:#FFFFFF;border-color:var(--cb-em);box-shadow:0 0 0 3px rgba(0,184,99,.14)}
.cp-tier:has(input:focus-visible){outline:2px solid var(--cb-bl);outline-offset:2px}
.cp-tier input[type=radio]{position:absolute;opacity:0;pointer-events:none}
.cp-tier-top{display:grid;gap:8px;min-width:0}
.cp-tier-title{font-family:var(--cb-serif);font-size:20px;line-height:1.15;font-weight:500;color:var(--cb-ink);margin:0}
.cp-tier-price{font-size:12px;font-weight:600;color:var(--cb-ink);background:#FFFFFF;border:1px dashed var(--cb-si);border-radius:8px;padding:7px 9px;line-height:1.4}
.cp-tier.is-selected .cp-tier-price{background:#FAF9F6;border-color:rgba(0,184,99,.55)}
.cp-tier-spec{font-family:var(--cb-mono);font-size:11.5px;color:var(--cb-ag);line-height:1.45}
.cp-tier-copy{font-size:13px;color:var(--cb-ag);margin:0;line-height:1.5}
.cp-tier-copy code{overflow-wrap:anywhere}
.cp-tier-foot{padding-top:8px;border-top:1px solid var(--cb-line);font-size:12.5px;font-weight:600;color:var(--cb-ag);display:flex;align-items:center;justify-content:space-between;gap:6px}
.cp-tier.is-selected .cp-tier-foot{color:#065F46}
.cp-tier-cta{display:inline-flex;align-items:center;justify-content:center;gap:6px;width:100%;min-height:44px;padding:0 18px;border-radius:999px;background:#FFFFFF;color:var(--cb-ink);border:1.5px solid var(--cb-ink);font-size:13px;font-weight:600;text-decoration:none;white-space:nowrap;transition:transform .16s cubic-bezier(.2,.8,.2,1),opacity .16s ease}
.cp-tier-cta:hover{background:var(--cb-ink);color:#FFFFFF;transform:translateY(-1px)}
.cp-addon{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;min-height:44px;padding:18px;border:1.5px solid rgba(148,163,184,.45);border-radius:12px;background:var(--cb-paper);cursor:pointer;transition:transform .16s cubic-bezier(.2,.8,.2,1),opacity .16s ease}
.cp-addon:hover{border-color:var(--cb-ink);background:#FFFFFF}
.cp-addon.is-on{background:#FFFFFF;border-color:var(--cb-bl);box-shadow:0 0 0 3px rgba(0,145,218,.12)}
.cp-addon-body{display:grid;gap:6px}
.cp-addon-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.cp-addon-price{font-family:var(--cb-mono);font-size:13px;font-weight:600;color:var(--cb-bl)}
.cp-switch{position:relative;display:inline-flex;align-items:center;justify-content:center;min-width:48px;min-height:44px;flex:0 0 auto;margin:-6px -2px 0 0}
.cp-switch input{position:absolute;opacity:0;width:48px;height:44px;cursor:pointer;margin:0}
.cp-switch-track{width:46px;height:26px;border-radius:999px;background:#CBD5E1;position:relative}
.cp-switch-track::after{content:"";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:999px;background:#FFFFFF;box-shadow:0 1px 3px rgba(15,23,42,.22);transition:transform .16s cubic-bezier(.2,.8,.2,1)}
.cp-switch input:checked + .cp-switch-track{background:var(--cb-em)}
.cp-switch input:checked + .cp-switch-track::after{transform:translateX(20px)}
.cp-switch input:focus-visible + .cp-switch-track{outline:2px solid var(--cb-bl);outline-offset:2px}
.cp-drop{border:1.5px dashed var(--cb-si);border-radius:14px;background:var(--cb-paper);padding:20px;text-align:center;transition:transform .16s cubic-bezier(.2,.8,.2,1),opacity .16s ease}
.cp-drop.is-drag{border-color:var(--cb-bl);background:#F0F9FF;transform:scale(1.005)}
.cp-drop.has-file{border-style:solid;border-color:rgba(148,163,184,.55);background:#FFFFFF;text-align:left;padding:14px 16px}
.cp-drop input[type=file]{display:none}
.cp-drop-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 20px;border-radius:999px;background:#FFFFFF;border:1.5px solid var(--cb-ink);color:var(--cb-ink);font-size:13.5px;font-weight:600;cursor:pointer;font-family:inherit;transition:transform .16s cubic-bezier(.2,.8,.2,1),opacity .16s ease}
.cp-drop-btn:hover{background:var(--cb-ink);color:#FFFFFF;transform:translateY(-1px)}
.cp-drop-hint{font-size:12.5px;color:var(--cb-ag);margin:10px 0 0}
.cp-file-pill{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;animation:cpFade .16s ease}
.cp-file-pill[hidden]{display:none}
@keyframes cpFade{from{opacity:.01;transform:translateY(3px)}to{opacity:1;transform:translateY(0)}}
.cp-file-meta{display:flex;align-items:center;gap:12px;min-width:0;flex:1 1 220px}
.cp-thumb{width:56px;height:56px;border-radius:10px;border:1px solid var(--cb-line);background:var(--cb-paper);flex:0 0 auto;overflow:hidden;display:flex;align-items:center;justify-content:center;font-family:var(--cb-mono);font-size:12px;font-weight:600;color:var(--cb-ink)}
.cp-thumb img{width:100%;height:100%;object-fit:cover;display:block}
.cp-file-info{min-width:0;display:grid;gap:3px}
.cp-file-name{font-size:14px;font-weight:600;color:var(--cb-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cp-file-sub{font-family:var(--cb-mono);font-size:11.5px;color:var(--cb-ag)}
.cp-file-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.cp-pill-btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 14px;border-radius:999px;border:1px solid rgba(148,163,184,.65);background:#FFFFFF;color:var(--cb-ink);font-size:12.5px;font-weight:600;cursor:pointer;font-family:inherit;transition:transform .16s cubic-bezier(.2,.8,.2,1),opacity .16s ease}
.cp-pill-btn:hover{border-color:var(--cb-ink);background:var(--cb-paper)}
.cp-pill-btn-danger{color:#991B1B;border-color:#FECACA;background:#FEF2F2}
.cp-pill-btn-danger:hover{border-color:#991B1B}
.cp-spec-bar{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:12px}
.cp-spec-item{background:var(--cb-paper);border:1px solid var(--cb-line);border-radius:10px;padding:11px 12px;font-size:12px;color:var(--cb-ag);line-height:1.45}
.cp-spec-item strong{display:block;color:var(--cb-ink);font-size:12.5px;margin-bottom:2px}
.cp-spec-item code{font-family:var(--cb-mono);font-size:11.5px;color:var(--cb-ink)}
.cp-pf{margin-top:14px;border:1px solid var(--cb-line);border-radius:12px;background:#FFFFFF;padding:14px 16px;display:grid;gap:10px}
.cp-pf-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}
.cp-pf-list{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.cp-pf-row{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:8px 10px;border-radius:8px;background:var(--cb-paper);font-size:13px}
.cp-pf-label{font-weight:600;color:var(--cb-ink)}
.cp-pf-detail{color:var(--cb-ag);font-size:12.5px;margin-top:2px}
.cp-nudge{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px 14px;padding:12px 14px;border-radius:10px;border:1px solid #BAE6FD;background:#F0F9FF;font-size:13px;color:var(--cb-ink);animation:cpFade .16s ease}
.cp-nudge[hidden]{display:none}
.cp-nudge.is-resolved{border-color:#A7F3D0;background:#ECFDF5;color:#065F46}
.cp-nudge-copy{flex:1 1 240px;line-height:1.45}
.cp-nudge-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;padding:0 16px;border-radius:999px;background:var(--cb-bl);color:#FFFFFF;border:1.5px solid var(--cb-bl);font-size:13px;font-weight:600;cursor:pointer;font-family:inherit;white-space:nowrap;transition:transform .16s cubic-bezier(.2,.8,.2,1),opacity .16s ease}
.cp-nudge-btn:hover{background:#0279B8;border-color:#0279B8;transform:translateY(-1px)}
.cp-nudge-undo{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 12px;border-radius:999px;border:1px solid #A7F3D0;background:#FFFFFF;color:#065F46;font-size:12.5px;font-weight:600;cursor:pointer;font-family:inherit}
.cp-form-grid{display:grid;gap:14px}
.cp-row{display:grid;gap:14px;grid-template-columns:repeat(2,minmax(0,1fr))}
.cp-field{display:grid;gap:6px}
.cp-field label{font-size:13px;font-weight:600;color:var(--cb-ink)}
.cp-field input[type=text],.cp-field input[type=email],.cp-field input[type=url],.cp-field select,.cp-field textarea{width:100%;min-height:44px;padding:10px 12px;border:1px solid rgba(148,163,184,.65);border-radius:9px;background:#FFFFFF;color:var(--cb-ink);font-family:inherit;font-size:14.5px}
.cp-field textarea{min-height:88px;resize:vertical}
.cp-field input:focus,.cp-field select:focus,.cp-field textarea:focus{outline:2px solid var(--cb-bl);outline-offset:1px;border-color:var(--cb-bl)}
.cp-counter{font-size:12px;color:var(--cb-ag);display:flex;justify-content:space-between;gap:10px}
.cp-check{display:flex;align-items:flex-start;gap:10px;min-height:44px;padding:6px 0;font-size:13px;color:var(--cb-ag);cursor:pointer;line-height:1.5}
.cp-check input{margin-top:2px;width:18px;height:18px;flex:0 0 auto;accent-color:var(--cb-em)}
.cp-summary-list{display:grid;gap:9px;margin:14px 0;padding:14px 0;border-top:1px solid var(--cb-line);border-bottom:1px solid var(--cb-line);font-size:13.5px}
.cp-summary-row{display:flex;justify-content:space-between;align-items:baseline;gap:12px}
.cp-summary-k{color:var(--cb-ag)}
.cp-summary-v{font-weight:600;color:var(--cb-ink);text-align:right}
.cp-policy{display:grid;gap:9px;margin:12px 0 0}
.cp-policy-item{display:flex;align-items:flex-start;gap:9px;font-size:12.5px;color:var(--cb-ag);line-height:1.48}
.cp-policy-mark{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:999px;background:#ECFDF5;color:#065F46;font-size:11px;font-weight:700;flex:0 0 auto;margin-top:1px}
.cp-submit{display:inline-flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:48px;padding:0 20px;border-radius:999px;background:var(--cb-em);color:#FFFFFF;border:1.5px solid var(--cb-em);font-size:14.5px;font-weight:600;cursor:pointer;font-family:inherit;transition:transform .16s cubic-bezier(.2,.8,.2,1),opacity .16s ease}
.cp-submit:hover{background:#009952;border-color:#009952;transform:translateY(-1px)}
.cp-submit:active{transform:translateY(0)}
.cp-submit:disabled{opacity:.65;cursor:not-allowed;transform:none}
.cp-trust{display:flex;align-items:center;justify-content:center;gap:6px;margin:10px 0 0;font-size:12px;color:var(--cb-ag);text-align:center;line-height:1.45}
.cp-status{padding:12px 14px;border-radius:10px;font-size:13.5px;line-height:1.5;margin:12px 0 0}
.cp-status-err{background:#FEF2F2;border:1px solid #FECACA;color:#991B1B}
.cp-status-ok{background:#ECFDF5;border:1px solid #A7F3D0;color:#065F46}
.cp-json{margin-top:10px;padding:12px;border-radius:8px;background:var(--cb-paper);border:1px solid var(--cb-line);font-family:var(--cb-mono);font-size:11.5px;color:var(--cb-ink);overflow-x:auto;white-space:pre-wrap;word-break:break-word}
.cp-mobile-bar{display:none}
.cp-foot{border-top:1px solid rgba(148,163,184,.38);margin-top:52px;padding:24px 20px 44px;color:var(--cb-ag);font-size:13px}
.cp-foot-in{max-width:1080px;margin:0 auto;display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px 20px}
@media(max-width:960px){
  .cp-layout{grid-template-columns:1fr}
  .cp-side{position:static}
  .cp-tiers{grid-template-columns:1fr}
  .cp-mobile-bar{position:fixed;left:0;right:0;bottom:0;z-index:30;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 16px calc(10px + env(safe-area-inset-bottom,0px));background:rgba(255,255,255,.97);backdrop-filter:blur(10px);border-top:1px solid rgba(148,163,184,.45);box-shadow:0 -4px 16px rgba(15,23,42,.06);transition:transform .18s cubic-bezier(.2,.8,.2,1),opacity .18s ease}
  .cp-mobile-bar.is-hidden{opacity:0;transform:translateY(100%);pointer-events:none}
  .cp-mobile-meta{display:grid;gap:1px;min-width:0}
  .cp-mobile-title{font-size:13.5px;font-weight:600;color:var(--cb-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .cp-mobile-sub{font-size:12px;color:var(--cb-em);font-weight:600}
  .cp-mobile-cta{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 16px;border-radius:999px;background:var(--cb-ink);color:#FFFFFF;font-size:13px;font-weight:600;text-decoration:none;white-space:nowrap;flex:0 0 auto}
  .cp-foot{padding-bottom:92px}
}
@media(max-width:640px){.cp-head{position:static}.cp-subtag{display:none}.cp-wrap{padding:20px 16px 56px}.cp-card{padding:20px 16px}.cp-tiers,.cp-tier-wide,.cp-row,.cp-spec-bar{grid-template-columns:1fr}.cp-field input,.cp-field select,.cp-field textarea{font-size:16px}.cp-nudge-btn{width:100%}}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;transition-duration:.01ms!important}}`;

export type CheckoutPreviewPageInput = {
  pubSlug: string;
  defaultIssue: string;
  initialTier?: CheckoutPreviewTier;
  initialEditorialPolish?: boolean;
  qrCode?: string;
  brClick?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
};

/**
 * GET /editions/:pubSlug/checkout-preview
 * Unlinked, noindex self-serve print checkout staging preview (no login required).
 */
export function renderEditionCheckoutPreviewPage(input: CheckoutPreviewPageInput): string {
  const pubSlug = input.pubSlug;
  const issue = input.defaultIssue;
  const region = workingRegionLabel(pubSlug);
  const area = workingAreaTag(pubSlug);
  const editionTitle = pubSlug === "rosedale" ? "The Birch, Rosedale" : `The Birch, ${region}`;
  const initialTier: CheckoutPreviewTier = input.initialTier === "half_page" ? "half_page" : "full_page";
  const initialPolish = Boolean(input.initialEditorialPolish);
  const readerHref = `/editions/${encodeURIComponent(pubSlug)}/${encodeURIComponent(issue)}`;
  const requestHref = `/editions/${encodeURIComponent(pubSlug)}/request`;
  const advertorialHref =
    pubSlug === "rosedale"
      ? "/thebirch/rosedale/request?track=anchor_sponsor&placement_interest=advertorial"
      : `${requestHref}?track=anchor_sponsor&placement_interest=advertorial`;
  const mediaKitHref = pubSlug === "rosedale" ? "/thebirch/media-kit" : null;
  const stageEndpoint = `/editions/${encodeURIComponent(pubSlug)}/checkout-preview/stage`;

  return `<!doctype html>
<html lang="en-CA">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Self-Serve Checkout Preview | ${esc(editionTitle)}</title>
<meta name="description" content="Staging preview of the self-serve acceptance-gated print checkout for ${esc(editionTitle)}. Pre-authorization only, captured after manual editorial acceptance.">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,500;1,9..144,500&family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600&display=swap" rel="stylesheet">
<style>${CHECKOUT_PREVIEW_CSS}</style>
</head>
<body>
<div class="cp-banner" role="note" aria-label="Staging preview notice">
  <div class="cp-banner-in">
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
      <span class="cp-badge cp-badge-warn">Staging Preview</span>
      <span>Unlinked self-serve preview. Zero live Stripe charges on this route.</span>
    </div>
    <span>Published by BirchReserve.Net</span>
  </div>
</div>

<header class="cp-head">
  <div class="cp-head-in">
    <a class="cp-brand" href="${readerHref}">
      <span class="cp-dot" aria-hidden="true"></span>
      <span class="cp-wordmark">The Birch, <i>${esc(region)}</i></span>
      <span class="cp-subtag">${esc(area)}</span>
    </a>
    <nav class="cp-nav" aria-label="Preview navigation">
      <a href="${readerHref}">Digital edition</a>
      ${mediaKitHref ? `<a href="${mediaKitHref}">Media kit</a>` : ""}
      <a href="${requestHref}">Request a place</a>
    </nav>
  </div>
</header>

<main class="cp-wrap">
  <section class="cp-hero" aria-labelledby="cp-hero-title">
    <span class="cp-eyebrow"><span class="cp-dot cp-dot-bl" aria-hidden="true"></span>Self-Serve Acceptance-Gated Checkout Preview · Issue ${esc(issue)}</span>
    <h1 class="cp-h1" id="cp-hero-title">Reserve Print Space, With <i>Curated Editorial Acceptance</i></h1>
    <p class="cp-lede">Pick a placement, run instant 300 dpi artwork pre-flight, and stage a manual-capture pre-authorization that only charges after editorial acceptance.</p>
    <div class="cp-pills-row">
      <span class="cp-badge cp-badge-em">No sales call required</span>
      <span class="cp-badge cp-badge-bl">Pre-authorized only</span>
      <span class="cp-badge">Permanent /v1/ads/qr/:code</span>
    </div>
  </section>

  <form id="cp-stage-form" class="cp-layout" novalidate data-stage-url="${esc(stageEndpoint)}">
    <input type="hidden" name="qr_code" value="${esc(input.qrCode ?? "")}">
    <input type="hidden" name="br_click" value="${esc(input.brClick ?? "")}">
    <input type="hidden" name="utm_source" value="${esc(input.utmSource ?? "")}">
    <input type="hidden" name="utm_medium" value="${esc(input.utmMedium ?? "")}">
    <input type="hidden" name="utm_campaign" value="${esc(input.utmCampaign ?? "")}">

    <div class="cp-main">
      <section class="cp-card" aria-labelledby="cp-step1-title">
        <div class="cp-step-head">
          <span class="cp-step-num">1</span>
          <div>
            <h2 class="cp-h2" id="cp-step1-title">Choose a Placement</h2>
            <p class="cp-tier-copy">Limited committed spaces per issue with category separation. Final rates lock upon print quote.</p>
          </div>
        </div>

        <div class="cp-tiers" role="radiogroup" aria-label="Print placement tier">
          <label class="cp-tier cp-tier-selectable${initialTier === "half_page" ? " is-selected" : ""}" data-tier-card="half_page">
            <input type="radio" name="placement_tier" value="half_page"${initialTier === "half_page" ? " checked" : ""}>
            <div class="cp-tier-top">
              <span class="cp-badge">Limited committed spaces</span>
              <h3 class="cp-tier-title">Half Page</h3>
              <div class="cp-tier-price">Staging Preview (final rates lock upon print quote)</div>
              <div class="cp-tier-spec">9&quot; x 6&quot; trim · 9.25&quot; x 6.25&quot; w/ 0.125&quot; bleed (2775 x 1875 px @ 300 dpi)</div>
              <p class="cp-tier-copy">Horizontal print half page, companion digital slot, permanent <code>/v1/ads/qr/:code</code>, and 30-day scan reporting.</p>
            </div>
            <div class="cp-tier-foot" data-tier-status="half_page">${initialTier === "half_page" ? "Selected: Half Page" : "Select Half Page"}</div>
          </label>

          <label class="cp-tier cp-tier-selectable${initialTier === "full_page" ? " is-selected" : ""}" data-tier-card="full_page">
            <input type="radio" name="placement_tier" value="full_page"${initialTier === "full_page" ? " checked" : ""}>
            <div class="cp-tier-top">
              <span class="cp-badge cp-badge-em">Limited committed spaces</span>
              <h3 class="cp-tier-title">Full Page</h3>
              <div class="cp-tier-price">Staging Preview (final rates lock upon print quote)</div>
              <div class="cp-tier-spec">9&quot; x 12&quot; trim · 9.25&quot; x 12.25&quot; w/ 0.125&quot; bleed (2775 x 3675 px @ 300 dpi)</div>
              <p class="cp-tier-copy">Dedicated full print page with category separation, companion digital anchor, permanent <code>/v1/ads/qr/:code</code>, and GPS proof-of-drop.</p>
            </div>
            <div class="cp-tier-foot" data-tier-status="full_page">${initialTier === "full_page" ? "Selected: Full Page" : "Select Full Page"}</div>
          </label>

          <div class="cp-tier cp-tier-wide" aria-label="Advertorial or One-Page Write-Up">
            <div class="cp-tier-top">
              <span class="cp-badge cp-badge-bl">Inquire Within</span>
              <h3 class="cp-tier-title">Advertorial / One-Page Write-Up</h3>
              <div class="cp-tier-price">Inquire Within · Staging Preview (final rates lock upon print quote; 2x to 3x Full Page)</div>
              <div class="cp-tier-spec">Custom editorial layout · 9&quot; x 12&quot; full-page story</div>
              <p class="cp-tier-copy">One-page feature written and typeset with our editors, including photography direction and category separation.</p>
            </div>
            <div>
              <a class="cp-tier-cta" href="${esc(advertorialHref)}">Inquire via Door 1 <span aria-hidden="true">&rarr;</span></a>
            </div>
          </div>
        </div>
      </section>

      <section class="cp-card" aria-labelledby="cp-step2-title">
        <div class="cp-step-head">
          <span class="cp-step-num">2</span>
          <div>
            <h2 class="cp-h2" id="cp-step2-title">Optional Editorial Polish</h2>
            <p class="cp-tier-copy">Match The Birch grid, typography, bleed, and colour balance without hiring a print designer.</p>
          </div>
        </div>

        <label class="cp-addon${initialPolish ? " is-on" : ""}" id="cp-addon-card" for="cp-editorial-polish">
          <div class="cp-addon-body">
            <div class="cp-addon-head">
              <span class="cp-h3" style="margin:0">Editorial Polish Add-On</span>
              <span class="cp-addon-price">+$250 CAD</span>
              <span class="cp-badge">Optional</span>
            </div>
            <p class="cp-tier-copy">Bot-assisted studio re-typeset into The Birch grid so margins, 0.125&quot; bleed, and 300 dpi press output match the magazine aesthetic. Ideal if supplying raw photos or low-res files.</p>
          </div>
          <span class="cp-switch">
            <input type="checkbox" role="switch" aria-checked="${initialPolish ? "true" : "false"}" id="cp-editorial-polish" name="editorial_polish" value="true"${initialPolish ? " checked" : ""}>
            <span class="cp-switch-track" aria-hidden="true"></span>
          </span>
        </label>
      </section>

      <section class="cp-card" aria-labelledby="cp-step3-title">
        <div class="cp-step-head">
          <span class="cp-step-num">3</span>
          <div>
            <h2 class="cp-h2" id="cp-step3-title">Print-Ready Artwork &amp; Short Blurb</h2>
            <p class="cp-tier-copy">Instant local pre-flight checks file format, 300 dpi resolution, 0.125&quot; bleed margins, and orientation in your browser.</p>
          </div>
        </div>

        <div class="cp-drop" id="cp-dropzone">
          <input type="file" id="cp-file-input" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg">
          <div id="cp-drop-empty">
            <p class="cp-h3" style="margin-bottom:8px">Drop print-ready artwork here</p>
            <button type="button" class="cp-drop-btn" id="cp-file-btn">Choose PDF, PNG, or JPG</button>
            <p class="cp-drop-hint" id="cp-file-hint">Checked locally in your browser; nothing uploads to third-party servers in staging preview.</p>
          </div>
          <div class="cp-file-pill" id="cp-file-pill" hidden>
            <div class="cp-file-meta">
              <div class="cp-thumb" id="cp-file-thumb" aria-hidden="true">PDF</div>
              <div class="cp-file-info">
                <div class="cp-file-name" id="cp-file-name"></div>
                <div class="cp-file-sub" id="cp-file-sub"></div>
              </div>
            </div>
            <div class="cp-file-actions">
              <button type="button" class="cp-pill-btn" id="cp-file-replace">Replace</button>
              <button type="button" class="cp-pill-btn cp-pill-btn-danger" id="cp-file-remove" aria-label="Remove artwork file">Remove</button>
            </div>
          </div>
        </div>

        <div class="cp-spec-bar" aria-label="Print specifications">
          <div class="cp-spec-item">
            <strong>Full Page (9&quot; x 12&quot; trim)</strong>
            With 0.125&quot; bleed: <code>9.25&quot; x 12.25&quot;</code><br>
            300 dpi target: <code>2775 x 3675 px</code> (min trim <code>2700 x 3600 px</code>)
          </div>
          <div class="cp-spec-item">
            <strong>Half Page (9&quot; x 6&quot; trim)</strong>
            With 0.125&quot; bleed: <code>9.25&quot; x 6.25&quot;</code><br>
            300 dpi target: <code>2775 x 1875 px</code> (min trim <code>2700 x 1800 px</code>)
          </div>
        </div>

        <div class="cp-pf" id="cp-preflight-panel" aria-live="polite">
          <div class="cp-pf-head">
            <span class="cp-h3" style="margin:0">Automated Pre-Flight Check</span>
            <span class="cp-badge" id="cp-pf-overall">Awaiting file</span>
          </div>
          <ul class="cp-pf-list" id="cp-pf-list">
            <li class="cp-pf-row">
              <div>
                <div class="cp-pf-label">File format</div>
                <div class="cp-pf-detail">Accepts PDF (press-ready preferred), PNG, or JPG.</div>
              </div>
              <span class="cp-badge">Pending</span>
            </li>
            <li class="cp-pf-row">
              <div>
                <div class="cp-pf-label">Resolution &amp; bleed (300 dpi)</div>
                <div class="cp-pf-detail" id="cp-pf-target-hint">Selected Full Page target: 2775 x 3675 px (9.25&quot; x 12.25&quot; with 0.125&quot; bleed).</div>
              </div>
              <span class="cp-badge">Pending</span>
            </li>
          </ul>
          <div class="cp-nudge" id="cp-polish-nudge" hidden></div>
        </div>

        <div class="cp-form-grid" style="margin-top:18px">
          <div class="cp-field">
            <label for="cp-blurb">Short blurb for editorial review &amp; digital caption</label>
            <textarea id="cp-blurb" name="blurb" maxlength="280" inputmode="text" required placeholder="Two concise sentences describing your offer, neighbourhood fit, and what readers discover when scanning your QR code."></textarea>
            <div class="cp-counter">
              <span>Used for editorial review and companion digital listing.</span>
              <span id="cp-blurb-count">0 / 280</span>
            </div>
          </div>

          <div class="cp-row">
            <div class="cp-field">
              <label for="cp-business">Business name</label>
              <input id="cp-business" type="text" name="business_name" required maxlength="160" autocomplete="organization" inputmode="text" placeholder="Rosedale Physiotherapy &amp; Recovery">
            </div>
            <div class="cp-field">
              <label for="cp-contact">Contact name</label>
              <input id="cp-contact" type="text" name="contact_name" required maxlength="120" autocomplete="name" inputmode="text" placeholder="Full name">
            </div>
          </div>

          <div class="cp-row">
            <div class="cp-field">
              <label for="cp-email">Work email</label>
              <input id="cp-email" type="email" name="email" required maxlength="320" autocomplete="email" inputmode="email" autocapitalize="none" spellcheck="false" placeholder="you@business.com">
            </div>
            <div class="cp-field">
              <label for="cp-category">Category</label>
              <select id="cp-category" name="category" required>
                <option value="">Select a category</option>
                ${CATEGORIES.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("")}
              </select>
            </div>
          </div>

          <div class="cp-row">
            <div class="cp-field">
              <label for="cp-issue">Preferred issue</label>
              <select id="cp-issue" name="preferred_issue">
                ${ISSUES.map((iss) => `<option value="${esc(iss)}">${esc(iss)}</option>`).join("")}
              </select>
            </div>
            <div class="cp-field">
              <label for="cp-qr-url">Permanent QR destination URL <span style="font-weight:400;color:var(--cb-ag)">(optional)</span></label>
              <input id="cp-qr-url" type="url" name="qr_destination_url" maxlength="400" autocomplete="url" inputmode="url" autocapitalize="none" spellcheck="false" placeholder="https://yourbusiness.com/rosedale">
            </div>
          </div>
        </div>
      </section>
    </div>

    <aside class="cp-side" id="cp-summary-aside" aria-label="Pre-authorization summary">
      <div class="cp-card">
        <span class="cp-badge cp-badge-bl">Acceptance-Gated Pre-Auth</span>
        <h2 class="cp-h2" style="margin-top:10px">Reservation Summary</h2>

        <div class="cp-summary-list">
          <div class="cp-summary-row">
            <span class="cp-summary-k">Placement</span>
            <span class="cp-summary-v" id="cp-sum-tier">${initialTier === "half_page" ? "Half Page" : "Full Page"}</span>
          </div>
          <div class="cp-summary-row">
            <span class="cp-summary-k">Placement rate</span>
            <span class="cp-summary-v" style="font-size:12px;max-width:200px">Staging Preview (final rates lock upon print quote)</span>
          </div>
          <div class="cp-summary-row">
            <span class="cp-summary-k">Editorial Polish</span>
            <span class="cp-summary-v" id="cp-sum-polish">${initialPolish ? "+$250 CAD (Editorial Polish)" : "Not added"}</span>
          </div>
          <div class="cp-summary-row">
            <span class="cp-summary-k">Artwork pre-flight</span>
            <span class="cp-summary-v" id="cp-sum-preflight">Awaiting file</span>
          </div>
          <div class="cp-summary-row">
            <span class="cp-summary-k">Charge today</span>
            <span class="cp-summary-v" style="color:var(--cb-em)">$0 CAD (staging preview)</span>
          </div>
        </div>

        <div class="cp-policy" aria-label="How acceptance-gated checkout works">
          <div class="cp-policy-item">
            <span class="cp-policy-mark" aria-hidden="true">1</span>
            <div><strong>No sales call required:</strong> Reserve your issue slot directly online once self-serve checkout opens.</div>
          </div>
          <div class="cp-policy-item">
            <span class="cp-policy-mark" aria-hidden="true">2</span>
            <div><strong>Pre-authorized only:</strong> Stripe places a manual-capture hold that captures strictly after editorial acceptance.</div>
          </div>
          <div class="cp-policy-item">
            <span class="cp-policy-mark" aria-hidden="true">3</span>
            <div><strong>Automatic hold release:</strong> Declined submissions release the hold automatically with zero charge.</div>
          </div>
        </div>

        <label class="cp-check" style="margin-top:14px">
          <input type="checkbox" id="cp-consent" name="consent" value="true" required>
          <span>I understand this is a staging preview. Submitting validates my placement payload without collecting card details or placing a live charge.</span>
        </label>

        <button class="cp-submit" type="submit" id="cp-submit-btn" style="margin-top:14px">Preview Pre-Authorization</button>
        <p class="cp-trust"><span class="cp-dot" aria-hidden="true"></span>Zero charge today · Manual capture only after acceptance</p>

        <div id="cp-stage-result" aria-live="polite"></div>
      </div>

      <div class="cp-card" style="padding:18px 20px">
        <h3 class="cp-h3">Prefer to inquire by email first?</h3>
        <p class="cp-tier-copy" style="margin-bottom:12px">Active issue space requests and Local Specialist Contributor inquiries go through our two-door request page.</p>
        <a class="cp-tier-cta" href="${requestHref}">Open Two-Door Request Page <span aria-hidden="true">&rarr;</span></a>
      </div>
    </aside>
  </form>
</main>

<div class="cp-mobile-bar" id="cp-mobile-bar" role="region" aria-label="Sticky reservation summary">
  <div class="cp-mobile-meta">
    <div class="cp-mobile-title" id="cp-mobile-title">${initialTier === "half_page" ? "Half Page" : "Full Page"}${initialPolish ? " + Editorial Polish" : ""}</div>
    <div class="cp-mobile-sub">$0 CAD today · Staging preview</div>
  </div>
  <a class="cp-mobile-cta" href="#cp-summary-aside">Review &amp; preview</a>
</div>

<footer class="cp-foot">
  <div class="cp-foot-in">
    <div>Published by BirchReserve.Net · ${esc(editionTitle)} · Staging preview only (noindex, nofollow).</div>
    <div>Permanent print QR links use /v1/ads/qr/:code · Zero live charges on this route.</div>
  </div>
</footer>

<script>
(function(){
  var SPECS = {
    full_page: { label: "Full Page", trimW: 2700, trimH: 3600, bleedW: 2775, bleedH: 3675, trimInW: 9, trimInH: 12, bleedInW: 9.25, bleedInH: 12.25, orientation: "portrait" },
    half_page: { label: "Half Page", trimW: 2700, trimH: 1800, bleedW: 2775, bleedH: 1875, trimInW: 9, trimInH: 6, bleedInW: 9.25, bleedInH: 6.25, orientation: "landscape" }
  };

  var form = document.getElementById("cp-stage-form");
  var tierRadios = form.querySelectorAll('input[name="placement_tier"]');
  var polishInput = document.getElementById("cp-editorial-polish");
  var addonCard = document.getElementById("cp-addon-card");
  var fileInput = document.getElementById("cp-file-input");
  var fileBtn = document.getElementById("cp-file-btn");
  var fileReplaceBtn = document.getElementById("cp-file-replace");
  var fileRemoveBtn = document.getElementById("cp-file-remove");
  var dropzone = document.getElementById("cp-dropzone");
  var dropEmpty = document.getElementById("cp-drop-empty");
  var filePill = document.getElementById("cp-file-pill");
  var fileThumb = document.getElementById("cp-file-thumb");
  var fileNameEl = document.getElementById("cp-file-name");
  var fileSubEl = document.getElementById("cp-file-sub");
  var pfOverall = document.getElementById("cp-pf-overall");
  var pfList = document.getElementById("cp-pf-list");
  var nudgeBox = document.getElementById("cp-polish-nudge");
  var blurbInput = document.getElementById("cp-blurb");
  var blurbCount = document.getElementById("cp-blurb-count");
  var sumTier = document.getElementById("cp-sum-tier");
  var sumPolish = document.getElementById("cp-sum-polish");
  var sumPreflight = document.getElementById("cp-sum-preflight");
  var mobileTitle = document.getElementById("cp-mobile-title");
  var mobileBar = document.getElementById("cp-mobile-bar");
  var submitBtn = document.getElementById("cp-submit-btn");
  var resultBox = document.getElementById("cp-stage-result");

  var state = {
    tier: ${JSON.stringify(initialTier)},
    file: null,
    thumbUrl: null,
    hasPreflightWarning: false,
    warningReason: "",
    dragDepth: 0,
    artworkMeta: {
      file_name: null,
      mime_type: null,
      file_size_bytes: null,
      width_px: null,
      height_px: null,
      preflight_status: "not_uploaded"
    }
  };

  function escHtml(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function formatBytes(bytes) {
    if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(2) + " MB";
    return Math.max(1, Math.round(bytes / 1024)) + " KB";
  }

  function revokeThumb() {
    if (state.thumbUrl) {
      try { URL.revokeObjectURL(state.thumbUrl); } catch (_e) {}
      state.thumbUrl = null;
    }
  }

  function syncUrl() {
    if (!window.history || !window.history.replaceState || !window.URL) return;
    try {
      var u = new URL(window.location.href);
      u.searchParams.set("tier", state.tier);
      if (polishInput.checked) u.searchParams.set("editorial_polish", "true");
      else u.searchParams.delete("editorial_polish");
      window.history.replaceState(null, "", u.pathname + (u.search ? u.search : "") + u.hash);
    } catch (_e) {}
  }

  function syncMobileBar() {
    if (!mobileTitle) return;
    var label = SPECS[state.tier].label;
    mobileTitle.textContent = polishInput.checked ? label + " + Editorial Polish" : label;
  }

  function badgeClass(level) {
    if (level === "pass") return "cp-badge cp-badge-em";
    if (level === "warn") return "cp-badge cp-badge-warn";
    if (level === "err") return "cp-badge cp-badge-err";
    return "cp-badge";
  }

  function badgeText(level) {
    if (level === "pass") return "Pass";
    if (level === "warn") return "Warning";
    if (level === "err") return "Needs fix";
    return "Pending";
  }

  function renderPolishNudge() {
    if (!nudgeBox) return;
    if (!state.file || !state.hasPreflightWarning) {
      nudgeBox.hidden = true;
      nudgeBox.innerHTML = "";
      nudgeBox.classList.remove("is-resolved");
      return;
    }
    nudgeBox.hidden = false;
    if (polishInput.checked) {
      nudgeBox.classList.add("is-resolved");
      nudgeBox.innerHTML =
        '<div class="cp-nudge-copy"><strong>Editorial Polish enabled (+$250 CAD):</strong> Our studio will re-typeset your uploaded artwork to 300 dpi with 0.125&quot; bleed before press proof.</div>' +
        '<button type="button" class="cp-nudge-undo" id="cp-nudge-disable-polish" aria-pressed="true">Undo</button>';
    } else {
      nudgeBox.classList.remove("is-resolved");
      nudgeBox.innerHTML =
        '<div class="cp-nudge-copy"><strong>' + escHtml(state.warningReason || "Resolution or bleed warning detected.") + '</strong> Keep moving without re-exporting: add Editorial Polish and our studio will re-typeset your file to 300 dpi press specs.</div>' +
        '<button type="button" class="cp-nudge-btn" id="cp-nudge-enable-polish" aria-pressed="false">Add Editorial Polish (+$250 CAD)</button>';
    }
  }

  if (nudgeBox) {
    nudgeBox.addEventListener("click", function(ev) {
      var target = ev.target;
      if (!target || !target.id) return;
      if (target.id === "cp-nudge-enable-polish") {
        polishInput.checked = true;
        syncPolishUi(true);
      } else if (target.id === "cp-nudge-disable-polish") {
        polishInput.checked = false;
        syncPolishUi(true);
      }
    });
  }

  function renderFilePill(file, mime, extraMeta) {
    if (!file) {
      revokeThumb();
      dropzone.classList.remove("has-file");
      if (dropEmpty) dropEmpty.hidden = false;
      if (filePill) filePill.hidden = true;
      return;
    }
    dropzone.classList.add("has-file");
    if (dropEmpty) dropEmpty.hidden = true;
    if (filePill) filePill.hidden = false;
    var ext = mime === "application/pdf" ? "PDF" : mime === "image/png" ? "PNG" : mime === "image/jpeg" ? "JPG" : "FILE";
    if (fileNameEl) fileNameEl.textContent = file.name;
    if (fileSubEl) {
      fileSubEl.textContent = ext + " · " + formatBytes(file.size) + (extraMeta ? " · " + extraMeta : "");
    }
  }

  function setFileThumbnail(file, mime) {
    revokeThumb();
    if (!fileThumb) return;
    if (mime === "image/png" || mime === "image/jpeg") {
      var u = URL.createObjectURL(file);
      state.thumbUrl = u;
      fileThumb.innerHTML = '<img src="' + u + '" alt="Artwork thumbnail">';
    } else {
      fileThumb.textContent = mime === "application/pdf" ? "PDF" : "FILE";
    }
  }

  function renderChecks(overallLevel, overallLabel, rows) {
    pfOverall.className = badgeClass(overallLevel);
    pfOverall.textContent = overallLabel;
    sumPreflight.textContent = overallLabel;
    pfList.innerHTML = rows.map(function(r){
      return '<li class="cp-pf-row"><div><div class="cp-pf-label">' + escHtml(r.label) + '</div><div class="cp-pf-detail">' + escHtml(r.detail) + '</div></div><span class="' + badgeClass(r.level) + '">' + badgeText(r.level) + '</span></li>';
    }).join("");
    renderPolishNudge();
  }

  function inferMime(file) {
    if (file.type === "application/pdf" || /\\.pdf$/i.test(file.name)) return "application/pdf";
    if (file.type === "image/png" || /\\.png$/i.test(file.name)) return "image/png";
    if (file.type === "image/jpeg" || /\\.jpe?g$/i.test(file.name)) return "image/jpeg";
    return file.type || "unknown";
  }

  function inspectPdfBox(file, spec, cb) {
    var slice = file.slice(0, Math.min(file.size, 262144));
    var reader = new FileReader();
    reader.onload = function() {
      var text = "";
      try {
        var bytes = new Uint8Array(reader.result);
        var chunks = [];
        for (var i = 0; i < bytes.length; i++) chunks.push(String.fromCharCode(bytes[i]));
        text = chunks.join("");
      } catch (_e) {}
      var hasPdfSig = text.indexOf("%PDF-") === 0;
      if (!hasPdfSig) {
        cb({ level: "err", detail: "File does not begin with a valid PDF header (%PDF-).", meta: "Invalid PDF" });
        return;
      }
      var m = /\\/(?:BleedBox|MediaBox)\\s*\\[\\s*([0-9.\\-]+)\\s+([0-9.\\-]+)\\s+([0-9.\\-]+)\\s+([0-9.\\-]+)\\s*\\]/.exec(text);
      if (!m) {
        cb({ level: "pass", detail: "Valid PDF header detected. Target trim is " + spec.trimInW + '" x ' + spec.trimInH + '" (' + spec.bleedInW + '" x ' + spec.bleedInH + '" with 0.125" bleed); press-proof verification runs on editorial review.', meta: "PDF header ok" });
        return;
      }
      var wIn = Math.abs(parseFloat(m[3]) - parseFloat(m[1])) / 72;
      var hIn = Math.abs(parseFloat(m[4]) - parseFloat(m[2])) / 72;
      var dimStr = wIn.toFixed(2) + '" x ' + hIn.toFixed(2) + '"';
      var matchesBleed = Math.abs(wIn - spec.bleedInW) <= 0.15 && Math.abs(hIn - spec.bleedInH) <= 0.15;
      var matchesTrim = Math.abs(wIn - spec.trimInW) <= 0.15 && Math.abs(hIn - spec.trimInH) <= 0.15;
      if (matchesBleed) {
        cb({ level: "pass", detail: "PDF page box is " + dimStr + " (matches " + spec.label + ' with 0.125" bleed).', meta: dimStr });
      } else if (matchesTrim) {
        cb({ level: "warn", detail: "PDF page box is " + dimStr + ' (matches trim, missing 0.125" bleed). Add bleed to ' + spec.bleedInW + '" x ' + spec.bleedInH + '" or enable Editorial Polish.', meta: dimStr + " (no bleed)", reason: 'PDF is missing 0.125" bleed.' });
      } else {
        cb({ level: "warn", detail: "PDF page box is " + dimStr + "; expected " + spec.bleedInW + '" x ' + spec.bleedInH + '" for ' + spec.label + ". Enable Editorial Polish to re-typeset cleanly.", meta: dimStr, reason: "PDF page dimensions differ from " + spec.label + " specs." });
      }
    };
    reader.onerror = function() {
      cb({ level: "warn", detail: "Could not read PDF dimensions locally. Server-side proof check will verify bleed and 300 dpi.", meta: "PDF queued", reason: "PDF box could not be verified locally." });
    };
    reader.readAsArrayBuffer(slice);
  }

  function runPreflight(file) {
    var spec = SPECS[state.tier];
    state.hasPreflightWarning = false;
    state.warningReason = "";
    if (!file) {
      state.artworkMeta = { file_name: null, mime_type: null, file_size_bytes: null, width_px: null, height_px: null, preflight_status: "not_uploaded" };
      renderFilePill(null, null, "");
      renderChecks("pending", polishInput.checked ? "Optional (Editorial Polish)" : "Awaiting file", [
        { label: "File format", detail: "Accepts PDF (press-ready preferred), PNG, or JPG.", level: "pending" },
        { label: "Resolution & bleed (300 dpi)", detail: "Selected " + spec.label + " target: " + spec.bleedW + " x " + spec.bleedH + ' px (' + spec.bleedInW + '" x ' + spec.bleedInH + '" with 0.125" bleed).', level: "pending" }
      ]);
      return;
    }

    var mime = inferMime(file);
    var validType = mime === "application/pdf" || mime === "image/png" || mime === "image/jpeg";
    var sizeLabel = formatBytes(file.size);
    renderFilePill(file, mime, "Checking specs...");

    var rows = [];
    rows.push({
      label: "File format",
      detail: validType ? file.name + " (" + mime.replace("application/", "").replace("image/", "").toUpperCase() + ")" : file.name + " is unsupported. Upload PDF, PNG, or JPG.",
      level: validType ? "pass" : "err"
    });

    var sizeLevel = "pass";
    var sizeDetail = sizeLabel + " (within print upload bounds).";
    if (file.size > 50 * 1024 * 1024) {
      sizeLevel = "err";
      sizeDetail = sizeLabel + " exceeds the 50 MB upload ceiling.";
    } else if (file.size < 100 * 1024) {
      sizeLevel = "warn";
      sizeDetail = sizeLabel + " looks small for 300 dpi print artwork. Verify crispness or enable Editorial Polish.";
    }
    rows.push({ label: "File size", detail: sizeDetail, level: sizeLevel });

    state.artworkMeta = {
      file_name: file.name,
      mime_type: validType ? mime : null,
      file_size_bytes: file.size,
      width_px: null,
      height_px: null,
      preflight_status: "warning"
    };

    if (!validType) {
      renderFilePill(file, mime, "Unsupported format");
      renderChecks("err", "Unsupported format", rows);
      return;
    }

    if (mime === "application/pdf") {
      inspectPdfBox(file, spec, function(pdfRes) {
        rows.push({ label: "PDF page box & bleed", detail: pdfRes.detail, level: pdfRes.level });
        var hasErr = rows.some(function(r){ return r.level === "err"; });
        var hasWarn = rows.some(function(r){ return r.level === "warn"; });
        state.hasPreflightWarning = !hasErr && hasWarn;
        state.warningReason = pdfRes.reason || "PDF bleed or size warning detected.";
        state.artworkMeta.preflight_status = hasErr || hasWarn ? "warning" : "pass";
        renderFilePill(file, mime, pdfRes.meta || "");
        renderChecks(hasErr ? "err" : hasWarn ? "warn" : "pass", hasErr ? "Needs fix" : hasWarn ? "Passed with warnings" : "Print-ready pass", rows);
      });
      return;
    }

    var imgUrl = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function() {
      var w = img.naturalWidth;
      var h = img.naturalHeight;
      URL.revokeObjectURL(imgUrl);
      state.artworkMeta.width_px = w;
      state.artworkMeta.height_px = h;

      var effDpi = Math.round(Math.min(w / spec.bleedInW, h / spec.bleedInH));
      var ratio = w / h;
      var expectedRatio = spec.bleedW / spec.bleedH;
      var ratioDiff = Math.abs(ratio - expectedRatio) / expectedRatio;

      var dimLevel = "pass";
      var dimDetail = w + " x " + h + " px (~" + effDpi + " dpi at " + spec.bleedInW + '" x ' + spec.bleedInH + '"). Meets 300 dpi + 0.125" bleed target.';
      var warnReason = "";
      if (w < spec.trimW || h < spec.trimH) {
        dimLevel = "warn";
        dimDetail = w + " x " + h + " px (~" + effDpi + " dpi). Below 300 dpi target of " + spec.bleedW + " x " + spec.bleedH + " px for " + spec.label + ".";
        warnReason = "Low resolution detected (~" + effDpi + " dpi vs 300 dpi target).";
      } else if (w < spec.bleedW || h < spec.bleedH) {
        dimLevel = "warn";
        dimDetail = w + " x " + h + ' px meets trim size at 300 dpi, but lacks 0.125" bleed (' + spec.bleedW + " x " + spec.bleedH + " px).";
        warnReason = 'Artwork is missing 0.125" print bleed.';
      }
      rows.push({ label: "Resolution & bleed (300 dpi)", detail: dimDetail, level: dimLevel });

      var orientLevel = ratioDiff <= 0.1 ? "pass" : "warn";
      var orientDetail = ratioDiff <= 0.1
        ? "Aspect ratio matches " + spec.label + " (" + spec.orientation + ")."
        : "Detected " + (w >= h ? "landscape" : "portrait") + " proportions; " + spec.label + " expects " + spec.orientation + " (" + spec.bleedInW + '" x ' + spec.bleedInH + '").';
      rows.push({ label: "Orientation & framing", detail: orientDetail, level: orientLevel });

      var hasErr = rows.some(function(r){ return r.level === "err"; });
      var hasWarn = rows.some(function(r){ return r.level === "warn"; });
      state.hasPreflightWarning = !hasErr && hasWarn;
      state.warningReason = warnReason || (orientLevel === "warn" ? "Orientation mismatch for " + spec.label + "." : "Small file size for 300 dpi print.");
      state.artworkMeta.preflight_status = hasErr || hasWarn ? "warning" : "pass";
      renderFilePill(file, mime, w + " x " + h + " px (~" + effDpi + " dpi)");
      renderChecks(hasErr ? "err" : hasWarn ? "warn" : "pass", hasErr ? "Needs fix" : hasWarn ? "Passed with warnings" : "Print-ready pass", rows);
    };
    img.onerror = function() {
      URL.revokeObjectURL(imgUrl);
      rows.push({ label: "Image decode", detail: "Could not read image dimensions. Export as standard PNG, JPG, or PDF.", level: "err" });
      state.artworkMeta.preflight_status = "warning";
      renderFilePill(file, mime, "Unreadable image");
      renderChecks("err", "Unreadable file", rows);
    };
    img.src = imgUrl;
  }

  function handleSelectedFile(file) {
    if (!file) return;
    state.file = file;
    var mime = inferMime(file);
    setFileThumbnail(file, mime);
    runPreflight(file);
  }

  function syncPolishUi(updateUrl) {
    addonCard.classList.toggle("is-on", polishInput.checked);
    polishInput.setAttribute("aria-checked", polishInput.checked ? "true" : "false");
    sumPolish.textContent = polishInput.checked ? "+$250 CAD (Editorial Polish)" : "Not added";
    syncMobileBar();
    if (!state.file) runPreflight(null);
    else renderPolishNudge();
    if (updateUrl) syncUrl();
  }

  function syncTierUi(updateUrl) {
    var spec = SPECS[state.tier];
    sumTier.textContent = spec.label;
    var cards = form.querySelectorAll("[data-tier-card]");
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i];
      var key = c.getAttribute("data-tier-card");
      var active = key === state.tier;
      c.classList.toggle("is-selected", active);
      var foot = c.querySelector("[data-tier-status]");
      if (foot) foot.textContent = active ? "Selected: " + SPECS[key].label : "Select " + SPECS[key].label;
    }
    syncMobileBar();
    runPreflight(state.file);
    if (updateUrl) syncUrl();
  }

  for (var i = 0; i < tierRadios.length; i++) {
    tierRadios[i].addEventListener("change", function(ev) {
      if (ev.target.checked) {
        state.tier = ev.target.value;
        syncTierUi(true);
      }
    });
  }

  polishInput.addEventListener("change", function() {
    syncPolishUi(true);
  });

  blurbInput.addEventListener("input", function() {
    blurbCount.textContent = blurbInput.value.length + " / 280";
  });

  fileBtn.addEventListener("click", function() { fileInput.click(); });
  if (fileReplaceBtn) fileReplaceBtn.addEventListener("click", function() { fileInput.click(); });
  if (fileRemoveBtn) {
    fileRemoveBtn.addEventListener("click", function() {
      state.file = null;
      fileInput.value = "";
      runPreflight(null);
    });
  }
  fileInput.addEventListener("change", function() {
    var f = fileInput.files && fileInput.files[0];
    if (f) handleSelectedFile(f);
  });

  dropzone.addEventListener("dragenter", function(ev) {
    ev.preventDefault();
    state.dragDepth += 1;
    dropzone.classList.add("is-drag");
  });
  dropzone.addEventListener("dragover", function(ev) {
    ev.preventDefault();
    dropzone.classList.add("is-drag");
  });
  dropzone.addEventListener("dragleave", function(ev) {
    ev.preventDefault();
    state.dragDepth = Math.max(0, state.dragDepth - 1);
    if (state.dragDepth === 0) dropzone.classList.remove("is-drag");
  });
  dropzone.addEventListener("drop", function(ev) {
    ev.preventDefault();
    state.dragDepth = 0;
    dropzone.classList.remove("is-drag");
    var f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
    if (f) handleSelectedFile(f);
  });

  if (mobileBar && submitBtn && "IntersectionObserver" in window) {
    var io = new IntersectionObserver(function(entries) {
      var visible = entries[0] && entries[0].isIntersecting;
      mobileBar.classList.toggle("is-hidden", Boolean(visible));
    }, { threshold: 0.1 });
    io.observe(submitBtn);
  }

  window.addEventListener("pagehide", revokeThumb);

  form.addEventListener("submit", function(ev) {
    ev.preventDefault();
    resultBox.innerHTML = "";
    var fd = new FormData(form);
    var payload = {
      placement_tier: state.tier,
      editorial_polish: polishInput.checked,
      business_name: String(fd.get("business_name") || ""),
      contact_name: String(fd.get("contact_name") || ""),
      email: String(fd.get("email") || ""),
      category: String(fd.get("category") || ""),
      preferred_issue: String(fd.get("preferred_issue") || ""),
      blurb: String(fd.get("blurb") || ""),
      qr_destination_url: String(fd.get("qr_destination_url") || ""),
      consent: Boolean(fd.get("consent")),
      artwork_meta: state.artworkMeta
    };
    submitBtn.disabled = true;
    var defaultLabel = submitBtn.textContent;
    submitBtn.textContent = "Validating preview...";
    fetch(form.getAttribute("data-stage-url"), {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify(payload)
    })
      .then(function(r){ return r.json().then(function(d){ return { ok: r.ok, d: d }; }); })
      .then(function(res){
        submitBtn.disabled = false;
        submitBtn.textContent = defaultLabel;
        if (!res.ok || !res.d || !res.d.ok) {
          resultBox.innerHTML = '<p class="cp-status cp-status-err" role="alert">' + escHtml((res.d && res.d.error) || "Check your details and try again.") + '</p>';
          return;
        }
        var d = res.d;
        resultBox.innerHTML =
          '<div class="cp-status cp-status-ok" role="status">' +
          '<strong>Staging preview validated (' + escHtml(d.preview_ref) + ')</strong><br>' +
          'Zero live charges placed. Ready for Stripe manual-capture PaymentIntent integration upon launch.' +
          '<details style="margin-top:8px"><summary style="cursor:pointer;font-weight:600">Inspect Birch Ad Engine payload contract</summary>' +
          '<pre class="cp-json">' + escHtml(JSON.stringify(d.stripe_integration_contract, null, 2)) + '</pre></details>' +
          '</div>';
      })
      .catch(function(){
        submitBtn.disabled = false;
        submitBtn.textContent = defaultLabel;
        resultBox.innerHTML = '<p class="cp-status cp-status-err" role="alert">Could not validate staging preview right now. Please try again.</p>';
      });
  });

  syncPolishUi(false);
  syncTierUi(false);
})();
</script>
</body>
</html>`;
}
