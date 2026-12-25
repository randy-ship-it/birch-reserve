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
.cp-banner{background:#FFFFFF;border-bottom:1px solid var(--cb-line);padding:9px 20px;font-size:12.5px;color:var(--cb-ag)}
.cp-banner-in{max-width:1080px;margin:0 auto;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 16px}
.cp-badge{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;border:1px solid rgba(148,163,184,.55);background:var(--cb-paper);color:var(--cb-ink)}
.cp-badge-em{background:#ECFDF5;border-color:#A7F3D0;color:#065F46}
.cp-badge-bl{background:#F0F9FF;border-color:#BAE6FD;color:#075985}
.cp-badge-warn{background:#FFFBEB;border-color:#FDE68A;color:#92400E}
.cp-badge-err{background:#FEF2F2;border-color:#FECACA;color:#991B1B}
.cp-dot{display:inline-block;width:7px;height:7px;border-radius:999px;background:var(--cb-em);flex:0 0 auto}
.cp-dot-bl{background:var(--cb-bl)}
.cp-head{position:sticky;top:0;z-index:20;background:rgba(250,249,246,.96);backdrop-filter:blur(8px);border-bottom:1px solid rgba(148,163,184,.4)}
.cp-head-in{max-width:1080px;margin:0 auto;padding:10px 20px;min-height:60px;display:flex;align-items:center;justify-content:space-between;gap:10px 18px;flex-wrap:wrap}
.cp-brand{display:flex;align-items:center;gap:10px;text-decoration:none}
.cp-wordmark{font-family:var(--cb-serif);font-size:20px;line-height:1.1;color:var(--cb-ink);font-weight:500}
.cp-wordmark i{font-style:italic}
.cp-subtag{font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--cb-ag)}
.cp-nav{display:flex;align-items:center;gap:4px 8px;flex-wrap:wrap}
.cp-nav a{display:inline-flex;align-items:center;min-height:40px;padding:0 12px;border-radius:8px;font-size:13px;font-weight:500;color:var(--cb-ag);text-decoration:none}
.cp-nav a:hover{background:#F1F5F9;color:var(--cb-ink)}
.cp-wrap{max-width:1080px;margin:0 auto;padding:36px 20px 72px}
.cp-hero{max-width:740px}
.cp-eyebrow{display:inline-flex;align-items:center;gap:8px;font-size:11.5px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--cb-ag);margin-bottom:12px}
.cp-h1{font-family:var(--cb-serif);font-size:clamp(32px,4.8vw,48px);line-height:1.08;font-weight:500;margin:0 0 14px;letter-spacing:-.02em;color:var(--cb-ink)}
.cp-h1 i{font-style:italic}
.cp-h2{font-family:var(--cb-serif);font-size:clamp(22px,2.8vw,28px);line-height:1.18;font-weight:500;margin:0 0 6px;color:var(--cb-ink);letter-spacing:-.015em}
.cp-h3{font-size:16px;font-weight:600;margin:0 0 6px;color:var(--cb-ink)}
.cp-lede{font-size:16.5px;line-height:1.6;color:var(--cb-ag);margin:0 0 18px}
.cp-pills-row{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.cp-layout{display:grid;grid-template-columns:minmax(0,1.55fr) minmax(0,.95fr);gap:28px;margin-top:32px;align-items:start}
.cp-main{display:grid;gap:24px}
.cp-side{position:sticky;top:76px;display:grid;gap:16px}
.cp-card{background:var(--cb-surface);border:1px solid rgba(148,163,184,.42);border-radius:14px;padding:24px}
.cp-step-head{display:flex;align-items:center;gap:10px;margin-bottom:14px}
.cp-step-num{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:999px;background:var(--cb-paper);border:1px solid var(--cb-si);font-size:12px;font-weight:600;color:var(--cb-ink);flex:0 0 auto}
.cp-tiers{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
.cp-tier{position:relative;display:flex;flex-direction:column;justify-content:space-between;gap:12px;background:var(--cb-paper);border:1.5px solid rgba(148,163,184,.45);border-radius:12px;padding:18px;transition:border-color .15s,background .15s,box-shadow .15s}
.cp-tier-selectable{cursor:pointer}
.cp-tier-selectable:hover{border-color:var(--cb-ink);background:#FFFFFF}
.cp-tier.is-selected{background:#FFFFFF;border-color:var(--cb-em);box-shadow:0 0 0 3px rgba(0,184,99,.14)}
.cp-tier input[type=radio]{position:absolute;opacity:0;pointer-events:none}
.cp-tier-top{display:grid;gap:8px}
.cp-tier-title{font-family:var(--cb-serif);font-size:21px;line-height:1.15;font-weight:500;color:var(--cb-ink);margin:0}
.cp-tier-price{font-size:12.5px;font-weight:600;color:var(--cb-ink);background:#FFFFFF;border:1px dashed var(--cb-si);border-radius:8px;padding:8px 10px;line-height:1.4}
.cp-tier.is-selected .cp-tier-price{background:#FAF9F6;border-color:rgba(0,184,99,.55)}
.cp-tier-spec{font-family:var(--cb-mono);font-size:11.5px;color:var(--cb-ag);line-height:1.45}
.cp-tier-copy{font-size:13px;color:var(--cb-ag);margin:0;line-height:1.5}
.cp-tier-foot{padding-top:8px;border-top:1px solid var(--cb-line);font-size:12.5px;font-weight:600;color:var(--cb-ink)}
.cp-tier-cta{display:inline-flex;align-items:center;justify-content:center;gap:6px;width:100%;min-height:40px;padding:0 14px;border-radius:999px;background:#FFFFFF;color:var(--cb-ink);border:1.5px solid var(--cb-ink);font-size:13px;font-weight:600;text-decoration:none}
.cp-tier-cta:hover{background:var(--cb-ink);color:#FFFFFF}
.cp-addon{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:18px;border:1.5px solid rgba(148,163,184,.45);border-radius:12px;background:var(--cb-paper);cursor:pointer;transition:border-color .15s,background .15s}
.cp-addon.is-on{background:#FFFFFF;border-color:var(--cb-bl);box-shadow:0 0 0 3px rgba(0,145,218,.12)}
.cp-addon-body{display:grid;gap:6px}
.cp-addon-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.cp-addon-price{font-family:var(--cb-mono);font-size:13px;font-weight:600;color:var(--cb-bl)}
.cp-switch{position:relative;display:inline-flex;align-items:center;flex:0 0 auto;margin-top:2px}
.cp-switch input{position:absolute;opacity:0;width:44px;height:26px;cursor:pointer;margin:0}
.cp-switch-track{width:46px;height:26px;border-radius:999px;background:#CBD5E1;position:relative;transition:background .15s}
.cp-switch-track::after{content:"";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:999px;background:#FFFFFF;box-shadow:0 1px 3px rgba(15,23,42,.2);transition:transform .15s}
.cp-switch input:checked + .cp-switch-track{background:var(--cb-em)}
.cp-switch input:checked + .cp-switch-track::after{transform:translateX(20px)}
.cp-switch input:focus-visible + .cp-switch-track{outline:2px solid var(--cb-ink);outline-offset:2px}
.cp-drop{border:1.5px dashed var(--cb-si);border-radius:12px;background:var(--cb-paper);padding:22px;text-align:center;transition:border-color .15s,background .15s}
.cp-drop.is-drag{border-color:var(--cb-bl);background:#F0F9FF}
.cp-drop input[type=file]{display:none}
.cp-drop-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:42px;padding:0 18px;border-radius:999px;background:#FFFFFF;border:1.5px solid var(--cb-ink);color:var(--cb-ink);font-size:13.5px;font-weight:600;cursor:pointer;font-family:inherit}
.cp-drop-btn:hover{background:var(--cb-ink);color:#FFFFFF}
.cp-drop-hint{font-size:13px;color:var(--cb-ag);margin:10px 0 0}
.cp-spec-bar{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:14px}
.cp-spec-item{background:var(--cb-paper);border:1px solid var(--cb-line);border-radius:10px;padding:12px;font-size:12.5px;color:var(--cb-ag);line-height:1.45}
.cp-spec-item strong{display:block;color:var(--cb-ink);font-size:12.5px;margin-bottom:3px}
.cp-spec-item code{font-family:var(--cb-mono);font-size:11.5px;color:var(--cb-ink)}
.cp-pf{margin-top:16px;border:1px solid var(--cb-line);border-radius:12px;background:#FFFFFF;padding:16px;display:grid;gap:10px}
.cp-pf-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}
.cp-pf-list{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.cp-pf-row{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:8px 10px;border-radius:8px;background:var(--cb-paper);font-size:13px}
.cp-pf-label{font-weight:600;color:var(--cb-ink)}
.cp-pf-detail{color:var(--cb-ag);font-size:12.5px;margin-top:2px}
.cp-form-grid{display:grid;gap:14px}
.cp-row{display:grid;gap:14px;grid-template-columns:repeat(2,minmax(0,1fr))}
.cp-field{display:grid;gap:6px}
.cp-field label{font-size:13px;font-weight:600;color:var(--cb-ink)}
.cp-field input[type=text],.cp-field input[type=email],.cp-field input[type=url],.cp-field select,.cp-field textarea{width:100%;min-height:42px;padding:9px 12px;border:1px solid rgba(148,163,184,.65);border-radius:8px;background:#FFFFFF;color:var(--cb-ink);font-family:inherit;font-size:14px}
.cp-field textarea{min-height:92px;resize:vertical}
.cp-field input:focus,.cp-field select:focus,.cp-field textarea:focus{outline:2px solid var(--cb-bl);outline-offset:1px;border-color:var(--cb-bl)}
.cp-counter{font-size:12px;color:var(--cb-ag);display:flex;justify-content:space-between;gap:10px}
.cp-check{display:flex;align-items:flex-start;gap:10px;font-size:13px;color:var(--cb-ag);cursor:pointer;line-height:1.5}
.cp-check input{margin-top:3px;width:16px;height:16px;flex:0 0 auto;accent-color:var(--cb-em)}
.cp-summary-list{display:grid;gap:10px;margin:14px 0;padding:14px 0;border-top:1px solid var(--cb-line);border-bottom:1px solid var(--cb-line);font-size:13.5px}
.cp-summary-row{display:flex;justify-content:space-between;align-items:baseline;gap:12px}
.cp-summary-k{color:var(--cb-ag)}
.cp-summary-v{font-weight:600;color:var(--cb-ink);text-align:right}
.cp-policy{display:grid;gap:10px;margin:14px 0 0}
.cp-policy-item{display:flex;align-items:flex-start;gap:10px;font-size:13px;color:var(--cb-ag);line-height:1.5}
.cp-policy-mark{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:999px;background:#ECFDF5;color:#065F46;font-size:11px;font-weight:700;flex:0 0 auto;margin-top:2px}
.cp-submit{display:inline-flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:48px;padding:0 20px;border-radius:999px;background:var(--cb-em);color:#FFFFFF;border:1.5px solid var(--cb-em);font-size:14.5px;font-weight:600;cursor:pointer;font-family:inherit;transition:background .15s}
.cp-submit:hover{background:#009952;border-color:#009952}
.cp-submit:disabled{opacity:.65;cursor:not-allowed}
.cp-status{padding:12px 14px;border-radius:10px;font-size:13.5px;line-height:1.5;margin:12px 0 0}
.cp-status-err{background:#FEF2F2;border:1px solid #FECACA;color:#991B1B}
.cp-status-ok{background:#ECFDF5;border:1px solid #A7F3D0;color:#065F46}
.cp-json{margin-top:10px;padding:12px;border-radius:8px;background:var(--cb-paper);border:1px solid var(--cb-line);font-family:var(--cb-mono);font-size:11.5px;color:var(--cb-ink);overflow-x:auto;white-space:pre-wrap;word-break:break-word}
.cp-foot{border-top:1px solid rgba(148,163,184,.4);margin-top:56px;padding:24px 20px 44px;color:var(--cb-ag);font-size:13px}
.cp-foot-in{max-width:1080px;margin:0 auto;display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px 20px}
@media(max-width:960px){.cp-layout{grid-template-columns:1fr}.cp-side{position:static}.cp-tiers{grid-template-columns:1fr}}
@media(max-width:640px){.cp-head{position:static}.cp-wrap{padding:24px 16px 56px}.cp-row,.cp-spec-bar{grid-template-columns:1fr}.cp-field input,.cp-field select,.cp-field textarea{font-size:16px}}`;

export type CheckoutPreviewPageInput = {
  pubSlug: string;
  defaultIssue: string;
  qrCode?: string;
  brClick?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
};

/**
 * GET /editions/:pubSlug/checkout-preview
 * Hidden, draft-gated, noindex self-serve print checkout preview.
 */
export function renderEditionCheckoutPreviewPage(input: CheckoutPreviewPageInput): string {
  const pubSlug = input.pubSlug;
  const issue = input.defaultIssue;
  const region = workingRegionLabel(pubSlug);
  const area = workingAreaTag(pubSlug);
  const editionTitle = pubSlug === "rosedale" ? "The Birch, Rosedale" : `The Birch, ${region}`;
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
      <span>Hidden self-serve preview. Public intake remains request-only while pre-fulfillment; zero live Stripe charges.</span>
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
    <p class="cp-lede">Designed for local businesses who prefer to reserve space directly without a sales call. Choose your placement, run an instant artwork pre-flight check, and place a pre-authorization hold that only captures after our editors accept your page.</p>
    <div class="cp-pills-row">
      <span class="cp-badge cp-badge-em">No sales call by default</span>
      <span class="cp-badge cp-badge-bl">Pre-authorized only (manual capture)</span>
      <span class="cp-badge">Permanent /v1/ads/qr/:code included</span>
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
            <p class="cp-tier-copy">Limited committed spaces per issue with category separation. Placeholder rates below stay hidden until the print quote locks.</p>
          </div>
        </div>

        <div class="cp-tiers" role="radiogroup" aria-label="Print placement tier">
          <label class="cp-tier cp-tier-selectable" data-tier-card="half_page">
            <input type="radio" name="placement_tier" value="half_page">
            <div class="cp-tier-top">
              <span class="cp-badge">Limited committed spaces</span>
              <h3 class="cp-tier-title">Half Page</h3>
              <div class="cp-tier-price">Staging Preview (final rates lock upon print quote)</div>
              <div class="cp-tier-spec">9&quot; x 6&quot; trim · 9.25&quot; x 6.25&quot; w/ 0.125&quot; bleed (2775 x 1875 px @ 300 dpi)</div>
              <p class="cp-tier-copy">Horizontal print half page, companion digital slot, permanent <code>/v1/ads/qr/:code</code> redirect, and 30-day scan reporting.</p>
            </div>
            <div class="cp-tier-foot" data-tier-status="half_page">Select Half Page</div>
          </label>

          <label class="cp-tier cp-tier-selectable is-selected" data-tier-card="full_page">
            <input type="radio" name="placement_tier" value="full_page" checked>
            <div class="cp-tier-top">
              <span class="cp-badge cp-badge-em">Limited committed spaces</span>
              <h3 class="cp-tier-title">Full Page</h3>
              <div class="cp-tier-price">Staging Preview (final rates lock upon print quote)</div>
              <div class="cp-tier-spec">9&quot; x 12&quot; trim · 9.25&quot; x 12.25&quot; w/ 0.125&quot; bleed (2775 x 3675 px @ 300 dpi)</div>
              <p class="cp-tier-copy">Dedicated full print page with category separation, companion digital anchor, permanent <code>/v1/ads/qr/:code</code>, and anonymized GPS proof-of-drop.</p>
            </div>
            <div class="cp-tier-foot" data-tier-status="full_page">Selected: Full Page</div>
          </label>

          <div class="cp-tier" aria-label="Advertorial or One-Page Write-Up">
            <div class="cp-tier-top">
              <span class="cp-badge cp-badge-bl">Inquire Within</span>
              <h3 class="cp-tier-title">Advertorial / One-Page Write-Up</h3>
              <div class="cp-tier-price">Inquire Within · Staging Preview (final rates lock upon print quote; 2x to 3x Full Page)</div>
              <div class="cp-tier-spec">Custom editorial layout · 9&quot; x 12&quot; full-page story</div>
              <p class="cp-tier-copy">Editorial-grade one-page feature written and typeset with our editors, including photography direction and category separation.</p>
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
            <p class="cp-tier-copy">Keep every page of the magazine at the same calm, editorial standard.</p>
          </div>
        </div>

        <label class="cp-addon" id="cp-addon-card" for="cp-editorial-polish">
          <div class="cp-addon-body">
            <div class="cp-addon-head">
              <span class="cp-h3" style="margin:0">Editorial Polish Add-On</span>
              <span class="cp-addon-price">+$250 CAD</span>
              <span class="cp-badge">Optional</span>
            </div>
            <p class="cp-tier-copy">Bot-assisted re-typeset into The Birch's grid so typography, margins, bleed, and colour balance match the magazine's aesthetic. Recommended if you are supplying raw photography and copy instead of a press-ready PDF.</p>
          </div>
          <span class="cp-switch">
            <input type="checkbox" id="cp-editorial-polish" name="editorial_polish" value="true">
            <span class="cp-switch-track" aria-hidden="true"></span>
          </span>
        </label>
      </section>

      <section class="cp-card" aria-labelledby="cp-step3-title">
        <div class="cp-step-head">
          <span class="cp-step-num">3</span>
          <div>
            <h2 class="cp-h2" id="cp-step3-title">Print-Ready Artwork &amp; Short Blurb</h2>
            <p class="cp-tier-copy">Automated client-side pre-flight checks file type, pixel resolution at 300 dpi, bleed margins, and orientation before submission.</p>
          </div>
        </div>

        <div class="cp-drop" id="cp-dropzone">
          <input type="file" id="cp-file-input" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg">
          <p class="cp-h3" style="margin-bottom:8px">Upload print-ready artwork</p>
          <button type="button" class="cp-drop-btn" id="cp-file-btn">Choose PDF, PNG, or JPG</button>
          <p class="cp-drop-hint" id="cp-file-hint">Or drag and drop here. Checked locally in your browser; nothing uploads to a third-party server in staging preview.</p>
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
        </div>

        <div class="cp-form-grid" style="margin-top:20px">
          <div class="cp-field">
            <label for="cp-blurb">Short blurb for editorial review &amp; digital caption</label>
            <textarea id="cp-blurb" name="blurb" maxlength="280" required placeholder="Two concise sentences describing your offer, neighbourhood fit, and what readers should discover when they scan your QR code."></textarea>
            <div class="cp-counter">
              <span>Used for editorial review and companion digital listing.</span>
              <span id="cp-blurb-count">0 / 280</span>
            </div>
          </div>

          <div class="cp-row">
            <div class="cp-field">
              <label for="cp-business">Business name</label>
              <input id="cp-business" type="text" name="business_name" required maxlength="160" autocomplete="organization" placeholder="Rosedale Physiotherapy &amp; Recovery">
            </div>
            <div class="cp-field">
              <label for="cp-contact">Contact name</label>
              <input id="cp-contact" type="text" name="contact_name" required maxlength="120" autocomplete="name" placeholder="Full name">
            </div>
          </div>

          <div class="cp-row">
            <div class="cp-field">
              <label for="cp-email">Work email</label>
              <input id="cp-email" type="email" name="email" required maxlength="320" autocomplete="email" placeholder="you@business.com">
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
              <input id="cp-qr-url" type="url" name="qr_destination_url" maxlength="400" placeholder="https://yourbusiness.com/rosedale">
            </div>
          </div>
        </div>
      </section>
    </div>

    <aside class="cp-side" aria-label="Pre-authorization summary">
      <div class="cp-card">
        <span class="cp-badge cp-badge-bl">Acceptance-Gated Pre-Auth</span>
        <h2 class="cp-h2" style="margin-top:10px">Reservation Summary</h2>

        <div class="cp-summary-list">
          <div class="cp-summary-row">
            <span class="cp-summary-k">Placement</span>
            <span class="cp-summary-v" id="cp-sum-tier">Full Page</span>
          </div>
          <div class="cp-summary-row">
            <span class="cp-summary-k">Placement rate</span>
            <span class="cp-summary-v" style="font-size:12.5px;max-width:200px">Staging Preview (final rates lock upon print quote)</span>
          </div>
          <div class="cp-summary-row">
            <span class="cp-summary-k">Editorial Polish</span>
            <span class="cp-summary-v" id="cp-sum-polish">Not added</span>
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
            <div><strong>Pre-authorized only:</strong> Stripe places a manual-capture authorization hold. Funds are captured strictly after manual editorial acceptance.</div>
          </div>
          <div class="cp-policy-item">
            <span class="cp-policy-mark" aria-hidden="true">3</span>
            <div><strong>Automatic hold release:</strong> If a submission does not match the magazine's editorial standard or category separation, the hold releases automatically with zero charge.</div>
          </div>
        </div>

        <label class="cp-check" style="margin-top:16px">
          <input type="checkbox" id="cp-consent" name="consent" value="true" required>
          <span>I understand this is a staging preview. Submitting validates my placement payload without collecting card details or placing a live charge.</span>
        </label>

        <button class="cp-submit" type="submit" id="cp-submit-btn" style="margin-top:16px">Preview Pre-Authorization</button>

        <div id="cp-stage-result" aria-live="polite"></div>
      </div>

      <div class="cp-card" style="padding:18px 20px">
        <h3 class="cp-h3">Prefer to inquire by email first?</h3>
        <p class="cp-tier-copy" style="margin-bottom:12px">While pre-fulfillment, all active space requests and Local Specialist Contributor inquiries go through our two-door request page.</p>
        <a class="cp-tier-cta" href="${requestHref}">Open Two-Door Request Page <span aria-hidden="true">&rarr;</span></a>
      </div>
    </aside>
  </form>
</main>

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
  var dropzone = document.getElementById("cp-dropzone");
  var fileHint = document.getElementById("cp-file-hint");
  var pfOverall = document.getElementById("cp-pf-overall");
  var pfList = document.getElementById("cp-pf-list");
  var blurbInput = document.getElementById("cp-blurb");
  var blurbCount = document.getElementById("cp-blurb-count");
  var sumTier = document.getElementById("cp-sum-tier");
  var sumPolish = document.getElementById("cp-sum-polish");
  var sumPreflight = document.getElementById("cp-sum-preflight");
  var submitBtn = document.getElementById("cp-submit-btn");
  var resultBox = document.getElementById("cp-stage-result");

  var state = {
    tier: "full_page",
    file: null,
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

  function renderChecks(overallLevel, overallLabel, rows) {
    pfOverall.className = badgeClass(overallLevel);
    pfOverall.textContent = overallLabel;
    sumPreflight.textContent = overallLabel;
    pfList.innerHTML = rows.map(function(r){
      return '<li class="cp-pf-row"><div><div class="cp-pf-label">' + escHtml(r.label) + '</div><div class="cp-pf-detail">' + escHtml(r.detail) + '</div></div><span class="' + badgeClass(r.level) + '">' + badgeText(r.level) + '</span></li>';
    }).join("");
  }

  function inferMime(file) {
    if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return "application/pdf";
    if (file.type === "image/png" || /\.png$/i.test(file.name)) return "image/png";
    if (file.type === "image/jpeg" || /\.jpe?g$/i.test(file.name)) return "image/jpeg";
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
        cb({ level: "err", detail: "File does not begin with a valid PDF header (%PDF-)." });
        return;
      }
      var m = /\/(?:BleedBox|MediaBox)\s*\[\s*([0-9.\-]+)\s+([0-9.\-]+)\s+([0-9.\-]+)\s+([0-9.\-]+)\s*\]/.exec(text);
      if (!m) {
        cb({ level: "pass", detail: "Valid PDF header detected. Target trim is " + spec.trimInW + '" x ' + spec.trimInH + '" (' + spec.bleedInW + '" x ' + spec.bleedInH + '" with 0.125" bleed); press-proof verification runs on editorial review.' });
        return;
      }
      var wIn = Math.abs(parseFloat(m[3]) - parseFloat(m[1])) / 72;
      var hIn = Math.abs(parseFloat(m[4]) - parseFloat(m[2])) / 72;
      var dimStr = wIn.toFixed(2) + '" x ' + hIn.toFixed(2) + '"';
      var matchesBleed = Math.abs(wIn - spec.bleedInW) <= 0.15 && Math.abs(hIn - spec.bleedInH) <= 0.15;
      var matchesTrim = Math.abs(wIn - spec.trimInW) <= 0.15 && Math.abs(hIn - spec.trimInH) <= 0.15;
      if (matchesBleed) {
        cb({ level: "pass", detail: "PDF page box is " + dimStr + " (matches " + spec.label + ' with 0.125" bleed).' });
      } else if (matchesTrim) {
        cb({ level: "warn", detail: "PDF page box is " + dimStr + ' (matches trim, missing 0.125" bleed). Add bleed to ' + spec.bleedInW + '" x ' + spec.bleedInH + '" or toggle Editorial Polish.' });
      } else {
        cb({ level: "warn", detail: "PDF page box is " + dimStr + "; expected " + spec.bleedInW + '" x ' + spec.bleedInH + '" for ' + spec.label + ". Toggle Editorial Polish if you want us to re-typeset." });
      }
    };
    reader.onerror = function() {
      cb({ level: "warn", detail: "Could not read PDF dimensions locally. Server-side proof check will verify bleed and 300 dpi." });
    };
    reader.readAsArrayBuffer(slice);
  }

  function runPreflight(file) {
    var spec = SPECS[state.tier];
    if (!file) {
      state.artworkMeta = { file_name: null, mime_type: null, file_size_bytes: null, width_px: null, height_px: null, preflight_status: "not_uploaded" };
      renderChecks("pending", polishInput.checked ? "Optional (Editorial Polish)" : "Awaiting file", [
        { label: "File format", detail: "Accepts PDF (press-ready preferred), PNG, or JPG.", level: "pending" },
        { label: "Resolution & bleed (300 dpi)", detail: "Selected " + spec.label + " target: " + spec.bleedW + " x " + spec.bleedH + ' px (' + spec.bleedInW + '" x ' + spec.bleedInH + '" with 0.125" bleed).', level: "pending" }
      ]);
      return;
    }

    var mime = inferMime(file);
    var validType = mime === "application/pdf" || mime === "image/png" || mime === "image/jpeg";
    var kb = Math.round(file.size / 1024);
    var mb = (file.size / (1024 * 1024)).toFixed(2);
    var sizeLabel = file.size >= 1024 * 1024 ? mb + " MB" : kb + " KB";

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
      sizeDetail = sizeLabel + " looks small for 300 dpi print artwork. Verify image crispness or toggle Editorial Polish.";
    }
    rows.push({ label: "File size", detail: sizeDetail, level: sizeLevel });

    state.artworkMeta = {
      file_name: file.name,
      mime_type: validType ? mime : null,
      file_size_bytes: file.size,
      width_px: null,
      height_px: null,
      preflight_status: validType ? "warning" : "warning"
    };

    if (!validType) {
      renderChecks("err", "Unsupported format", rows);
      return;
    }

    if (mime === "application/pdf") {
      inspectPdfBox(file, spec, function(pdfRes) {
        rows.push({ label: "PDF page box & bleed", detail: pdfRes.detail, level: pdfRes.level });
        var hasErr = rows.some(function(r){ return r.level === "err"; });
        var hasWarn = rows.some(function(r){ return r.level === "warn"; });
        state.artworkMeta.preflight_status = hasErr || hasWarn ? "warning" : "pass";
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
      if (w < spec.trimW || h < spec.trimH) {
        dimLevel = "warn";
        dimDetail = w + " x " + h + " px (~" + effDpi + " dpi). Below 300 dpi target of " + spec.bleedW + " x " + spec.bleedH + " px for " + spec.label + ". Upload a higher-res export or toggle Editorial Polish.";
      } else if (w < spec.bleedW || h < spec.bleedH) {
        dimLevel = "warn";
        dimDetail = w + " x " + h + ' px meets trim size at 300 dpi, but lacks 0.125" bleed (' + spec.bleedW + " x " + spec.bleedH + " px). Add bleed or toggle Editorial Polish.";
      }
      rows.push({ label: "Resolution & bleed (300 dpi)", detail: dimDetail, level: dimLevel });

      var orientLevel = ratioDiff <= 0.1 ? "pass" : "warn";
      var orientDetail = ratioDiff <= 0.1
        ? "Aspect ratio matches " + spec.label + " (" + spec.orientation + ")."
        : "Detected " + (w >= h ? "landscape" : "portrait") + " proportions; " + spec.label + " expects " + spec.orientation + " (" + spec.bleedInW + '" x ' + spec.bleedInH + '").';
      rows.push({ label: "Orientation & framing", detail: orientDetail, level: orientLevel });

      var hasErr = rows.some(function(r){ return r.level === "err"; });
      var hasWarn = rows.some(function(r){ return r.level === "warn"; });
      state.artworkMeta.preflight_status = hasErr || hasWarn ? "warning" : "pass";
      renderChecks(hasErr ? "err" : hasWarn ? "warn" : "pass", hasErr ? "Needs fix" : hasWarn ? "Passed with warnings" : "Print-ready pass", rows);
    };
    img.onerror = function() {
      URL.revokeObjectURL(imgUrl);
      rows.push({ label: "Image decode", detail: "Could not read image dimensions. Export as standard PNG, JPG, or PDF.", level: "err" });
      state.artworkMeta.preflight_status = "warning";
      renderChecks("err", "Unreadable file", rows);
    };
    img.src = imgUrl;
  }

  function syncTierUi() {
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
    runPreflight(state.file);
  }

  for (var i = 0; i < tierRadios.length; i++) {
    tierRadios[i].addEventListener("change", function(ev) {
      if (ev.target.checked) {
        state.tier = ev.target.value;
        syncTierUi();
      }
    });
  }

  polishInput.addEventListener("change", function() {
    addonCard.classList.toggle("is-on", polishInput.checked);
    sumPolish.textContent = polishInput.checked ? "+$250 CAD (Editorial Polish)" : "Not added";
    if (!state.file) runPreflight(null);
  });

  blurbInput.addEventListener("input", function() {
    blurbCount.textContent = blurbInput.value.length + " / 280";
  });

  fileBtn.addEventListener("click", function() { fileInput.click(); });
  fileInput.addEventListener("change", function() {
    var f = fileInput.files && fileInput.files[0];
    if (f) {
      state.file = f;
      fileHint.textContent = "Selected: " + f.name;
      runPreflight(f);
    }
  });

  dropzone.addEventListener("dragover", function(ev) {
    ev.preventDefault();
    dropzone.classList.add("is-drag");
  });
  dropzone.addEventListener("dragleave", function() {
    dropzone.classList.remove("is-drag");
  });
  dropzone.addEventListener("drop", function(ev) {
    ev.preventDefault();
    dropzone.classList.remove("is-drag");
    var f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
    if (f) {
      state.file = f;
      fileHint.textContent = "Selected: " + f.name;
      runPreflight(f);
    }
  });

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
    fetch(form.getAttribute("data-stage-url"), {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify(payload)
    })
      .then(function(r){ return r.json().then(function(d){ return { ok: r.ok, d: d }; }); })
      .then(function(res){
        submitBtn.disabled = false;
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
        resultBox.innerHTML = '<p class="cp-status cp-status-err" role="alert">Could not validate staging preview right now. Please try again.</p>';
      });
  });

  syncTierUi();
})();
</script>
</body>
</html>`;
}
