/**
 * Isolated edition routes:
 *   GET  /thebirch                           (open no-login noindex 302 alias -> /editions/rosedale/01)
 *   GET  /thebirch/rosedale                  (open no-login noindex 302 alias -> /editions/rosedale/01)
 *   GET  /thebirch/rosedale/survey           (open no-login noindex 302 alias -> /editions/rosedale/01/survey.html)
 *   GET  /thebirch/rosedale/request          (open no-login noindex 302 alias -> /editions/rosedale/request)
 *   GET  /thebirch/rosedale/checkout-preview (open no-login noindex unlinked 302 alias -> /editions/rosedale/checkout-preview)
 *   GET  /thebirch/rosedale/media-kit        (open no-login noindex 302 alias -> /thebirch/media-kit)
 *   GET  /thebirch/media-kit                 (open no-login noindex hosted Media Kit overview page)
 *   GET  /thebirch/rosedale/routes           (open no-login noindex full-screen GPS route & drop proof map wrapper)
 *   GET  /thebirch/:chapterSlug/request      (open no-login noindex Phase 2 chapter two-door request funnel: forest-hill, leaside, lawrence-park)
 *   POST /thebirch/:chapterSlug/request      (open no-JS fallback for Phase 2 chapters; JS submits to POST /v1/leads kind=local_paper_request)
 *   GET  /thebirch/:chapterSlug/routes       (open no-login noindex Phase 2 chapter pre-launch route & catchment staging page)
 *   GET  /editions/:pubSlug/request          (open no-login noindex two-door request funnel)
 *   POST /editions/:pubSlug/request          (open no-JS fallback; JS submits to POST /v1/leads kind=local_paper_request)
 *   GET  /editions/:pubSlug/checkout-preview (open no-login noindex unlinked self-serve print checkout staging preview)
 *   POST /editions/:pubSlug/checkout-preview/stage (open staging payload validator; zero live Stripe charges)
 *   GET  /editions/:pubSlug/:issue/thanks
 *   GET  /editions/:pubSlug/:issue/live      (open real Postgres-backed aggregate counts; zero PII)
 *   POST /editions/:pubSlug/:issue/event     (open cookieless privacy-first aggregate analytics beacon; zero PII/IP)
 *   GET  /editions/:pubSlug/:issue/analytics (admin-authenticated aggregate edition & survey analytics summary)
 *   POST /editions/:pubSlug/:issue/signup    (open reusable Postgres-backed reader signup: first_name, email, postal_code + CASL consent)
 *   POST /editions/:pubSlug/:issue/survey/api/submit  (open strictly anonymous survey response storage; zero cookies/IP)
 *   POST /editions/:pubSlug/:issue/survey/api/unlock  (open separate reader unlock + hashed results token)
 *   GET  /editions/:pubSlug/:issue/survey/api/results (Bearer-authenticated thresholded aggregates; zero PII/write-ins)
 *   GET  /editions/:pubSlug/:issue           (open no-login mounted edition index.html when present, else parameterized fallback)
 *   GET  /editions/:pubSlug/:issue/*         (open no-login mounted edition subpages & assets with strict path-traversal 404s)
 *
 * Robots / indexing:
 *   - All edition routes send `X-Robots-Tag: noindex, nofollow` unless both
 *     EDITIONS_PUBLIC_ENABLED=true and EDITIONS_INDEX_ENABLED=true (and never on alwaysNoIndex routes).
 *   - Unknown / invalid / path-traversal paths return an isolated 404 with `X-Robots-Tag: noindex, nofollow`
 *     and never fall through to the priced homepage SPA.
 */
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import express, { Router, type IRouter, type Request, type Response } from "express";
import { safeEqual, verify } from "../lib/adserver/auth";
import { adminEmails } from "../lib/adserver/config";
import { recordQrRequestAttribution } from "../lib/adserver/service";
import {
  getEditionAnalyticsSummary,
  getEditionLiveSummary,
  recordEditionAnalyticsEvent,
  recordEditionReaderNote,
  upsertEditionSubscriber,
  type EditionAnalyticsEventName,
} from "../lib/adserver/store";
import {
  SURVEY_V2_QUESTION_CHAPTERS,
  getSurveyResults,
  getSurveySpec,
  hasValidResultsToken,
  insertSurveyResponse,
  isSurveyStorageUnavailableError,
  upsertSurveyUnlock,
  validateSurveySubmit,
  validateSurveyUnlock,
} from "../lib/editionSurvey";
import { upsertLeadSafe } from "../lib/leads";
import { sendIntake } from "../lib/overhaul/fridayIntake";
import { limiter } from "../lib/rateLimit";
import { alertSiteOf, sendSalesAlert } from "../lib/salesAlert";
import { isQaMarked, isTestLead } from "../lib/testTraffic";
import {
  BIRCH_EXPANSION_CHAPTERS,
  EDITION_ISSUE_RE,
  EDITION_SLUG_RE,
  isOpenEditionShowcaseAsset,
  normalizeCanadianPostalCode,
  normalizeLocalPaperWebsite,
  parseLocalPaperRequest,
  renderBirchChapterRoutesPage,
  renderBirchMediaKitPage,
  renderBirchRosedaleRoutesPage,
  renderEditionNotFoundPage,
  renderEditionRequestPage,
  renderEditionThanksPage,
  renderReaderEditionPage,
  resolveMountedEditionFile,
  type LocalPaperPlacement,
  type LocalPaperTrack,
} from "../lib/editions";
import {
  renderEditionCheckoutPreviewPage,
  validateCheckoutPreviewSubmission,
  type CheckoutPreviewTier,
} from "../lib/editionCheckoutPreview";

const PREVIEW_COOKIE = "br_ed_preview";
const EDITION_QR_COOKIE = "br_ed_qr";
const EDITION_CLICK_COOKIE = "br_ed_click";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const str = (v: unknown, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const cleanCode = (v: unknown) => str(v, 80).toLowerCase().replace(/[^a-z0-9-]/g, "");
const cleanClick = (v: unknown) => str(v, 60).replace(/[^A-Za-z0-9_-]/g, "");

function readCookie(req: Request, name: string): string {
  const raw = req.get("cookie") ?? "";
  for (const part of raw.split(/;\s*/)) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i) === name) {
      try {
        return decodeURIComponent(part.slice(i + 1));
      } catch {
        return part.slice(i + 1);
      }
    }
  }
  return "";
}

function isHttps(req: Request): boolean {
  const host = req.get("x-forwarded-host") ?? req.get("host") ?? "";
  return !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
}

function defaultIssue(): string {
  const v = (process.env.EDITIONS_DEFAULT_ISSUE ?? "01").trim().toLowerCase();
  return EDITION_ISSUE_RE.test(v) ? v : "01";
}

function setRobotsHeaders(res: Response, opts: { alwaysNoIndex?: boolean; publicCache?: string } = {}): void {
  const isPublic = process.env.EDITIONS_PUBLIC_ENABLED === "true";
  const allowIndex = !opts.alwaysNoIndex && isPublic && process.env.EDITIONS_INDEX_ENABLED === "true";
  if (!allowIndex) res.set("X-Robots-Tag", "noindex, nofollow");
  res.set("Cache-Control", isPublic ? (opts.publicCache ?? "public, max-age=120") : "private, no-store");
}

function captureEditionQrCookies(req: Request, res: Response): void {
  const secure = isHttps(req) ? "; Secure" : "";
  const qr = cleanCode(req.query.qr ?? req.query.code);
  const brClick = cleanClick(req.query.br_click);
  if (qr) {
    res.append("Set-Cookie", `${EDITION_QR_COOKIE}=${encodeURIComponent(qr)}; Path=/editions; Max-Age=2592000; HttpOnly; SameSite=Lax${secure}`);
  }
  if (brClick) {
    res.append("Set-Cookie", `${EDITION_CLICK_COOKIE}=${encodeURIComponent(brClick)}; Path=/editions; Max-Age=2592000; HttpOnly; SameSite=Lax${secure}`);
  }
}

function captureOptionalPreviewCookie(req: Request, res: Response): void {
  const expected = (process.env.EDITIONS_PREVIEW_TOKEN ?? "").trim();
  const fromQuery = str(req.query.preview, 200);
  if (expected && fromQuery && safeEqual(fromQuery, expected)) {
    const secure = isHttps(req) ? "; Secure" : "";
    res.append("Set-Cookie", `${PREVIEW_COOKIE}=${encodeURIComponent(expected)}; Path=/; Max-Age=86400; HttpOnly; SameSite=Lax${secure}`);
  }
}

const ALIAS_PASSTHROUGH_PARAMS = [
  "preview",
  "qr",
  "code",
  "br_click",
  "track",
  "placement_interest",
  "tier",
  "placement_tier",
  "editorial_polish",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
] as const;

function buildAliasRedirectTarget(req: Request, canonicalPath: string): string {
  const qs = new URLSearchParams();
  for (const key of ALIAS_PASSTHROUGH_PARAMS) {
    const val = str(req.query[key], 200);
    if (val) qs.set(key, val);
  }
  const suffix = qs.toString();
  return suffix ? `${canonicalPath}?${suffix}` : canonicalPath;
}

function validSlug(raw: unknown): string | null {
  const s = String(raw ?? "").trim().toLowerCase();
  return EDITION_SLUG_RE.test(s) ? s : null;
}

function validIssue(raw: unknown): string | null {
  const s = String(raw ?? "").trim().toLowerCase();
  return EDITION_ISSUE_RE.test(s) && s !== "request" && s !== "checkout-preview" ? s : null;
}

function wantsJson(req: Request): boolean {
  return Boolean(req.is("application/json")) || (req.get("accept") ?? "").toLowerCase().includes("application/json");
}

const router: IRouter = Router();
const formBody = express.urlencoded({ extended: false, limit: "16kb" });
const jsonBody = express.json({ limit: "16kb" });

// Separate per-process random salts for in-memory rate limiting so raw IPs are never stored or correlated across endpoints.
const SURVEY_SUBMIT_SALT = randomBytes(16).toString("hex");
const SURVEY_UNLOCK_SALT = randomBytes(16).toString("hex");
const SURVEY_RESULTS_SALT = randomBytes(16).toString("hex");
const surveySubmitLimiter = limiter({ max: 120, windowMs: 10 * 60_000 });
const surveyUnlockLimiter = limiter({ max: 40, windowMs: 10 * 60_000 });
const surveyResultsLimiter = limiter({ max: 120, windowMs: 10 * 60_000 });

function surveyRateKey(req: Request, salt: string): string {
  const addr = req.ip ?? req.socket?.remoteAddress ?? "unknown";
  return createHash("sha256").update(`${salt}:${addr}`).digest("hex").slice(0, 24);
}

/* -------------------------------------------------------------------------- GET /thebirch & /thebirch/rosedale (open aliases) */
router.get(["/thebirch", "/thebirch/", "/thebirch/rosedale", "/thebirch/rosedale/"], (req: Request, res: Response) => {
  setRobotsHeaders(res, { alwaysNoIndex: true });
  captureOptionalPreviewCookie(req, res);
  captureEditionQrCookies(req, res);
  res.redirect(302, buildAliasRedirectTarget(req, "/editions/rosedale/01"));
});

router.get(["/thebirch/rosedale/survey", "/thebirch/rosedale/survey/"], (req: Request, res: Response) => {
  setRobotsHeaders(res, { alwaysNoIndex: true });
  captureOptionalPreviewCookie(req, res);
  captureEditionQrCookies(req, res);
  res.redirect(302, buildAliasRedirectTarget(req, "/editions/rosedale/01/survey.html"));
});

router.get(["/thebirch/rosedale/request", "/thebirch/rosedale/request/"], (req: Request, res: Response) => {
  setRobotsHeaders(res, { alwaysNoIndex: true });
  captureOptionalPreviewCookie(req, res);
  captureEditionQrCookies(req, res);
  res.redirect(302, buildAliasRedirectTarget(req, "/editions/rosedale/request"));
});

router.get(["/thebirch/rosedale/checkout-preview", "/thebirch/rosedale/checkout-preview/"], (req: Request, res: Response) => {
  setRobotsHeaders(res, { alwaysNoIndex: true, publicCache: "private, no-store" });
  captureOptionalPreviewCookie(req, res);
  captureEditionQrCookies(req, res);
  res.redirect(302, buildAliasRedirectTarget(req, "/editions/rosedale/checkout-preview"));
});

router.get(["/thebirch/rosedale/media-kit", "/thebirch/rosedale/media-kit/"], (req: Request, res: Response) => {
  setRobotsHeaders(res, { alwaysNoIndex: true });
  captureOptionalPreviewCookie(req, res);
  captureEditionQrCookies(req, res);
  res.redirect(302, buildAliasRedirectTarget(req, "/thebirch/media-kit"));
});

router.get(["/thebirch/media-kit", "/thebirch/media-kit/"], (req: Request, res: Response) => {
  setRobotsHeaders(res, { alwaysNoIndex: true });
  captureOptionalPreviewCookie(req, res);
  captureEditionQrCookies(req, res);
  res.type("html").send(renderBirchMediaKitPage());
});

router.get(["/thebirch/rosedale/routes", "/thebirch/rosedale/routes/"], (req: Request, res: Response) => {
  setRobotsHeaders(res, { alwaysNoIndex: true });
  captureOptionalPreviewCookie(req, res);
  captureEditionQrCookies(req, res);
  res.type("html").send(renderBirchRosedaleRoutesPage());
});

/* -------------------------------------------------------------------------- Phase 2 expansion chapter shells (open no-login noindex) */
for (const chapter of BIRCH_EXPANSION_CHAPTERS) {
  router.get(
    [`/thebirch/${chapter.slug}/request`, `/thebirch/${chapter.slug}/request/`],
    (req: Request, res: Response) => {
      renderRequestPageResponse(req, res, chapter.slug);
    },
  );
  router.post(
    [`/thebirch/${chapter.slug}/request`, `/thebirch/${chapter.slug}/request/`],
    formBody,
    async (req: Request, res: Response) => {
      await handleRequestPagePost(req, res, chapter.slug, `/thebirch/${chapter.slug}/request`);
    },
  );
  router.get(
    [`/thebirch/${chapter.slug}/routes`, `/thebirch/${chapter.slug}/routes/`],
    (req: Request, res: Response) => {
      setRobotsHeaders(res, { alwaysNoIndex: true });
      captureOptionalPreviewCookie(req, res);
      captureEditionQrCookies(req, res);
      res.type("html").send(renderBirchChapterRoutesPage(chapter));
    },
  );
}

/* -------------------------------------------------------------------------- GET/POST /editions/:pubSlug/checkout-preview */
const CHECKOUT_PREVIEW_STAGE_LIMITER = limiter({ windowMs: 10 * 60_000, max: 40 });
const CHECKOUT_PREVIEW_STAGE_SALT = randomBytes(16).toString("hex");

router.get(["/editions/:pubSlug/checkout-preview", "/editions/:pubSlug/checkout-preview/"], (req: Request, res: Response) => {
  setRobotsHeaders(res, { alwaysNoIndex: true, publicCache: "private, no-store" });
  const pubSlug = validSlug(req.params.pubSlug);
  if (!pubSlug) {
    res.status(404).type("html").send(renderEditionNotFoundPage());
    return;
  }
  captureOptionalPreviewCookie(req, res);
  captureEditionQrCookies(req, res);
  const rawTier = str(req.query.tier ?? req.query.placement_tier, 30).toLowerCase();
  const initialTier: CheckoutPreviewTier = rawTier === "half_page" ? "half_page" : "full_page";
  const rawPolish = str(req.query.editorial_polish, 10).toLowerCase();
  const initialEditorialPolish = rawPolish === "true" || rawPolish === "1" || rawPolish === "yes";
  res.type("html").send(
    renderEditionCheckoutPreviewPage({
      pubSlug,
      defaultIssue: defaultIssue(),
      initialTier,
      initialEditorialPolish,
      qrCode: cleanCode(req.query.qr ?? req.query.code) || cleanCode(readCookie(req, EDITION_QR_COOKIE)) || cleanCode(readCookie(req, "br_qr")),
      brClick: cleanClick(req.query.br_click) || cleanClick(readCookie(req, EDITION_CLICK_COOKIE)),
      utmSource: str(req.query.utm_source, 120),
      utmMedium: str(req.query.utm_medium, 120),
      utmCampaign: str(req.query.utm_campaign, 120),
    }),
  );
});

router.post(["/editions/:pubSlug/checkout-preview/stage", "/editions/:pubSlug/checkout-preview/stage/"], jsonBody, (req: Request, res: Response) => {
  setRobotsHeaders(res, { alwaysNoIndex: true, publicCache: "private, no-store" });
  const pubSlug = validSlug(req.params.pubSlug);
  if (!pubSlug) {
    res.status(404).json({ ok: false, error: "Edition not available." });
    return;
  }
  const rl = CHECKOUT_PREVIEW_STAGE_LIMITER.hit(surveyRateKey(req, CHECKOUT_PREVIEW_STAGE_SALT));
  if (rl.limited) {
    res.set("Retry-After", String(rl.retryAfterSec)).status(429).json({ ok: false, error: "Too many staging preview requests. Try again shortly." });
    return;
  }
  const body = (req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {}) as Record<string, unknown>;
  const result = validateCheckoutPreviewSubmission(pubSlug, body);
  if (!result.ok) {
    res.status(400).json(result);
    return;
  }
  res.status(200).json(result);
});

/* -------------------------------------------------------------------------- GET/POST /editions/:pubSlug/request */
function renderRequestPageResponse(req: Request, res: Response, pubSlug: string): void {
  setRobotsHeaders(res, { alwaysNoIndex: true });
  captureOptionalPreviewCookie(req, res);
  captureEditionQrCookies(req, res);
  const rawTrack = str(req.query.track, 40).toLowerCase();
  const initialTrack: LocalPaperTrack =
    rawTrack === "specialist_contributor" ? "specialist_contributor" : "anchor_sponsor";
  const rawPlacement = str(req.query.placement_interest, 40).toLowerCase();
  const initialPlacement: LocalPaperPlacement | "" =
    rawPlacement === "half_page" || rawPlacement === "full_page" || rawPlacement === "advertorial"
      ? rawPlacement
      : "";
  res.type("html").send(
    renderEditionRequestPage({
      pubSlug,
      defaultIssue: defaultIssue(),
      initialTrack,
      initialPlacement,
      qrCode: cleanCode(req.query.qr ?? req.query.code) || cleanCode(readCookie(req, EDITION_QR_COOKIE)) || cleanCode(readCookie(req, "br_qr")),
      brClick: cleanClick(req.query.br_click) || cleanClick(readCookie(req, EDITION_CLICK_COOKIE)),
      utmSource: str(req.query.utm_source, 120),
      utmMedium: str(req.query.utm_medium, 120),
      utmCampaign: str(req.query.utm_campaign, 120),
    }),
  );
}

async function handleRequestPagePost(req: Request, res: Response, pubSlug: string, pagePath: string): Promise<void> {
  setRobotsHeaders(res, { alwaysNoIndex: true });
  const b = (req.body ?? {}) as Record<string, unknown>;
  const issue = validIssue(b.pub_issue) ?? defaultIssue();
  const thanksUrl = `/editions/${encodeURIComponent(pubSlug)}/${encodeURIComponent(issue)}/thanks?kind=request`;
  if (str(b.company_url, 200)) {
    res.redirect(303, thanksUrl);
    return;
  }
  const fallbackQr = cleanCode(readCookie(req, EDITION_QR_COOKIE)) || cleanCode(readCookie(req, "br_qr"));
  const fallbackClick = cleanClick(readCookie(req, EDITION_CLICK_COOKIE));
  const utmSource = str(b.utm_source, 120);
  const utmMedium = str(b.utm_medium, 120);
  const utmCampaign = str(b.utm_campaign, 120);
  const parsed = parseLocalPaperRequest(b, {}, { qrCode: fallbackQr, brClick: fallbackClick, pubSlug, pubIssue: issue });

  if (!parsed.ok) {
    const rawTrack = str(b.track, 40).toLowerCase();
    const errTrack: LocalPaperTrack = rawTrack === "specialist_contributor" ? "specialist_contributor" : "anchor_sponsor";
    res.status(400).type("html").send(
      renderEditionRequestPage({
        pubSlug,
        defaultIssue: issue,
        initialTrack: errTrack,
        qrCode: cleanCode(b.qr_code ?? b.qr) || fallbackQr,
        brClick: cleanClick(b.br_click) || fallbackClick,
        utmSource,
        utmMedium,
        utmCampaign,
        error: parsed.error,
        values: {
          track: errTrack,
          placement_interest: str(b.placement_interest, 60),
          preferred_issue: str(b.preferred_issue, 80),
          company: str(b.company, 160),
          name: str(b.name, 120),
          email: str(b.email, 320).toLowerCase(),
          phone: str(b.phone, 40),
          website: str(b.website, 240),
          category: str(b.category, 120),
          preferred_format: str(b.preferred_format, 40).toLowerCase(),
          specialty: str(b.specialty, 120),
          expertise_pitch: str(b.expertise_pitch, 240),
          monthly_inquiry_cap: str(b.monthly_inquiry_cap, 20),
          message: str(b.message, 1000),
          consent: b.consent === true || b.consent === "true" || b.consent === "on" || b.consent === "1",
        },
      }),
    );
    return;
  }

  const lp = parsed.data;
  const leadTest = isTestLead({ email: lp.email, name: lp.name, company: lp.company });
  const id = `local_paper:${createHash("sha256").update(`${lp.email}|${pubSlug}|${lp.track}|${lp.preferredFormat}|${lp.qrCode}|${Date.now()}`).digest("hex").slice(0, 20)}`;
  await upsertLeadSafe({
    id,
    source: "local_paper_request",
    sourceRef: lp.qrCode || pubSlug,
    name: lp.name,
    company: lp.company,
    phone: lp.phone || undefined,
    email: lp.email,
    need: [
      `Track: ${lp.track}`,
      lp.placementInterest && `Placement: ${lp.placementInterest}`,
      lp.preferredIssue && `Preferred issue: ${lp.preferredIssue}`,
      lp.specialty && `Specialty: ${lp.specialty}`,
      lp.monthlyInquiryCap !== null && `Monthly inquiry cap: ${lp.monthlyInquiryCap}`,
      `Format: ${lp.preferredFormat}`,
      `Category: ${lp.category}`,
      `Edition: ${pubSlug} / ${issue}`,
      lp.qrCode && `QR: ${lp.qrCode}`,
      lp.message && `Note: ${lp.message}`,
    ].filter(Boolean).join("\n").slice(0, 1000),
    pagePath,
    utmSource: utmSource || undefined,
    utmMedium: utmMedium || undefined,
    utmCampaign: utmCampaign || undefined,
    isTest: leadTest,
    meta: {
      track: lp.track,
      category: lp.category,
      preferred_format: lp.preferredFormat,
      ...(lp.placementInterest ? { placement_interest: lp.placementInterest } : {}),
      ...(lp.preferredIssue ? { preferred_issue: lp.preferredIssue } : {}),
      ...(lp.specialty ? { specialty: lp.specialty } : {}),
      ...(lp.expertisePitch ? { expertise_pitch: lp.expertisePitch } : {}),
      ...(lp.monthlyInquiryCap !== null ? { monthly_inquiry_cap: lp.monthlyInquiryCap } : {}),
      ...(lp.qrCode ? { qr: lp.qrCode } : {}),
      ...(lp.brClick ? { br_click: lp.brClick } : {}),
      pub_slug: pubSlug,
      chapter: pubSlug,
      pub_issue: issue,
      consent_at: new Date().toISOString(),
    },
  });

  if (lp.qrCode || lp.brClick) {
    await recordQrRequestAttribution({ qrCode: lp.qrCode || null, clickId: lp.brClick || null, dedupeRef: id, isTest: leadTest }).catch(() => undefined);
  }
  if (!leadTest) {
    await sendIntake({
      kind: "local_paper_request",
      email: lp.email,
      name: lp.name,
      company: lp.company,
      phone: lp.phone || undefined,
      website: normalizeLocalPaperWebsite(lp.website),
      message: lp.message || undefined,
      path: pagePath,
      meta: {
        source: "local_paper_request",
        track: lp.track,
        category: lp.category,
        preferred_format: lp.preferredFormat,
        ...(lp.placementInterest ? { placement_interest: lp.placementInterest } : {}),
        ...(lp.preferredIssue ? { preferred_issue: lp.preferredIssue } : {}),
        ...(lp.specialty ? { specialty: lp.specialty } : {}),
        ...(lp.expertisePitch ? { expertise_pitch: lp.expertisePitch } : {}),
        ...(lp.monthlyInquiryCap !== null ? { monthly_inquiry_cap: lp.monthlyInquiryCap } : {}),
        consent: "yes",
        ...(lp.qrCode ? { qr_code: lp.qrCode } : {}),
        ...(lp.brClick ? { br_click: lp.brClick } : {}),
        pub_slug: pubSlug,
        chapter: pubSlug,
        pub_issue: issue,
      },
      utm: { utm_source: utmSource || undefined, utm_medium: utmMedium || undefined, utm_campaign: utmCampaign || undefined },
    }).catch(() => undefined);
  }
  await sendSalesAlert({
    via: alertSiteOf(req),
    event: "inquiry",
    title: `local paper request (${lp.track}): ${lp.company}`,
    rows: [
      ["Form", "local_paper_request"],
      ["Track", lp.track],
      ...(lp.placementInterest ? [["Placement", lp.placementInterest] as [string, string]] : []),
      ...(lp.preferredIssue ? [["Preferred issue", lp.preferredIssue] as [string, string]] : []),
      ...(lp.specialty ? [["Specialty", lp.specialty] as [string, string]] : []),
      ...(lp.monthlyInquiryCap !== null ? [["Monthly inquiry cap", String(lp.monthlyInquiryCap)] as [string, string]] : []),
      ["Company", lp.company],
      ["Name", lp.name],
      ["Email", lp.email],
      ...(lp.phone ? [["Phone", lp.phone] as [string, string]] : []),
      ["Category", lp.category],
      ["Format", lp.preferredFormat],
      ["Chapter", pubSlug],
      ["Edition", `${pubSlug}/${issue}`],
      ...(lp.qrCode ? [["QR code", lp.qrCode] as [string, string]] : []),
      ...(lp.message ? [["Note", lp.message] as [string, string]] : []),
    ],
    replyTo: lp.email,
    isTest: leadTest,
  }).catch(() => undefined);

  res.redirect(303, thanksUrl);
}

router.get(["/editions/:pubSlug/request", "/editions/:pubSlug/request/"], (req: Request, res: Response) => {
  const pubSlug = validSlug(req.params.pubSlug);
  if (!pubSlug) {
    setRobotsHeaders(res, { alwaysNoIndex: true });
    res.status(404).type("html").send(renderEditionNotFoundPage());
    return;
  }
  renderRequestPageResponse(req, res, pubSlug);
});

router.post(["/editions/:pubSlug/request", "/editions/:pubSlug/request/"], formBody, async (req: Request, res: Response) => {
  const pubSlug = validSlug(req.params.pubSlug);
  if (!pubSlug) {
    setRobotsHeaders(res, { alwaysNoIndex: true });
    res.status(404).type("html").send(renderEditionNotFoundPage());
    return;
  }
  await handleRequestPagePost(req, res, pubSlug, `/editions/${pubSlug}/request`);
});

/* -------------------------------------------------------------------------- GET /editions/:pubSlug/:issue/thanks */
router.get(["/editions/:pubSlug/:issue/thanks", "/editions/:pubSlug/:issue/thanks/"], (req: Request, res: Response) => {
  setRobotsHeaders(res, { alwaysNoIndex: true });
  const pubSlug = validSlug(req.params.pubSlug);
  const issue = validIssue(req.params.issue);
  if (!pubSlug || !issue) {
    res.status(404).type("html").send(renderEditionNotFoundPage());
    return;
  }
  const kind = req.query.kind === "reader" ? "reader" : "request";
  res.type("html").send(renderEditionThanksPage({ pubSlug, issue, kind }));
});

/* -------------------------------------------------------------------------- GET /editions/:pubSlug/:issue/live */
router.get(["/editions/:pubSlug/:issue/live", "/editions/:pubSlug/:issue/live/"], async (req: Request, res: Response) => {
  setRobotsHeaders(res, { alwaysNoIndex: true, publicCache: "public, max-age=30" });
  const pubSlug = validSlug(req.params.pubSlug);
  const issue = validIssue(req.params.issue);
  if (!pubSlug || !issue) {
    res.status(404).json({ ok: false, error: "Edition not available." });
    return;
  }
  try {
    const summary = await getEditionLiveSummary(pubSlug, issue);
    res.json({ ok: true, ...summary });
  } catch {
    res.status(503).json({ ok: false, error: "Live summary temporarily unavailable." });
  }
});

/* -------------------------------------------------------------------------- Edition Analytics (POST /event & GET /analytics) */
const EDITION_EVENT_LIMITER = limiter({ windowMs: 10 * 60_000, max: 180 });
const EDITION_EVENT_SALT = randomBytes(16).toString("hex");
const eventJsonBody = express.json({ limit: "4kb", type: ["application/json", "text/plain"] });
const EDITION_ANALYTICS_EVENTS = new Set<EditionAnalyticsEventName>([
  "page_view",
  "survey_start",
  "chapter_view",
  "question_skip",
  "survey_submit",
  "survey_unlock",
  "share_click",
  "expert_link_click",
  "sponsor_click",
]);

function sanitizeAnalyticsToken(raw: unknown, re: RegExp, max = 64): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed.includes("@") || trimmed.includes("://")) return null;
  const cleaned = trimmed.replace(re, "").slice(0, max);
  return cleaned || null;
}

function hasEditionAnalyticsAdminAuth(req: Request): boolean {
  const admToken = readCookie(req, "br_ads_adm");
  if (admToken) {
    const parsed = verify<{ e: string }>("adm", admToken);
    if (parsed && adminEmails().includes(parsed.e)) return true;
  }
  const linkVersion = process.env.ANALYTICS_LINK_VERSION?.trim() || "1";
  const kParam = typeof req.query.k === "string" ? req.query.k : "";
  if (kParam) {
    const parsedLink = verify<{ v: string }>("ana", kParam);
    if (parsedLink && parsedLink.v === linkVersion) return true;
  }
  const wantKey = process.env.ADS_ADMIN_KEY?.trim() ?? "";
  if (wantKey.length >= 24) {
    const headerKey = str(req.get("x-admin-key"), 200);
    const authHeader = req.get("authorization") ?? "";
    const bearerMatch = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
    const provided = headerKey || (bearerMatch ? bearerMatch[1]! : "");
    if (provided && safeEqual(provided, wantKey)) return true;
  }
  return false;
}

router.post(
  ["/editions/:pubSlug/:issue/event", "/editions/:pubSlug/:issue/event/"],
  eventJsonBody,
  async (req: Request, res: Response) => {
    setRobotsHeaders(res, { alwaysNoIndex: true, publicCache: "private, no-store" });
    const pubSlug = validSlug(req.params.pubSlug);
    const issue = validIssue(req.params.issue);
    if (!pubSlug || !issue) {
      res.status(404).json({ ok: false, error: "Edition not available." });
      return;
    }

    const rl = EDITION_EVENT_LIMITER.hit(surveyRateKey(req, EDITION_EVENT_SALT));
    if (rl.limited) {
      res.set("Retry-After", String(rl.retryAfterSec)).status(429).json({ ok: false, error: "Too many events." });
      return;
    }

    const body = (req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {}) as Record<string, unknown>;
    const rawEvent = str(body.event_name ?? body.event, 40).toLowerCase() as EditionAnalyticsEventName;
    if (!EDITION_ANALYTICS_EVENTS.has(rawEvent)) {
      res.status(400).json({ ok: false, error: "Unsupported analytics event." });
      return;
    }

    let chapter: number | null = null;
    let questionId: string | null = null;
    if (rawEvent === "chapter_view") {
      const rawCh = body.chapter_num ?? body.chapter;
      const n = typeof rawCh === "number" ? rawCh : Number.parseInt(String(rawCh ?? ""), 10);
      if (!Number.isInteger(n) || n < 1 || n > 7) {
        res.status(400).json({ ok: false, error: "Chapter must be an integer between 1 and 7." });
        return;
      }
      chapter = n;
    } else if (rawEvent === "question_skip") {
      const rawQ = str(body.question_id ?? body.questionId, 16).toLowerCase();
      const expectedCh = SURVEY_V2_QUESTION_CHAPTERS[rawQ];
      if (!expectedCh) {
        res.status(400).json({ ok: false, error: "Unsupported question_id." });
        return;
      }
      const rawCh = body.chapter_num ?? body.chapter;
      const n = typeof rawCh === "number" ? rawCh : Number.parseInt(String(rawCh ?? ""), 10);
      if (!Number.isInteger(n) || n < 1 || n > 7 || n !== expectedCh) {
        res.status(400).json({ ok: false, error: "Invalid chapter_num for question_id." });
        return;
      }
      questionId = rawQ;
      chapter = n;
    } else if (rawEvent === "sponsor_click") {
      const rawCh = body.chapter_num ?? body.chapter;
      if (rawCh !== undefined && rawCh !== null && rawCh !== "") {
        const n = typeof rawCh === "number" ? rawCh : Number.parseInt(String(rawCh), 10);
        if (!Number.isInteger(n) || n < 1 || n > 7) {
          res.status(400).json({ ok: false, error: "Chapter must be an integer between 1 and 7." });
          return;
        }
        chapter = n;
      }
    }

    const pageSlug = sanitizeAnalyticsToken(body.page_slug ?? body.pageSlug, /[^a-z0-9._/-]/g, 64);
    const targetKey = sanitizeAnalyticsToken(body.target_key ?? body.targetKey, /[^a-z0-9_-]/g, 64);
    const refSource = sanitizeAnalyticsToken(body.ref_source ?? body.refSource, /[^a-z0-9_:-]/g, 64);
    const isTest = Boolean(body.is_test) || isQaMarked(req);

    try {
      await recordEditionAnalyticsEvent({
        pubSlug,
        issue,
        eventName: rawEvent,
        pageSlug,
        chapter,
        questionId,
        targetKey,
        refSource,
        isTest,
      });
      res.status(202).json({ ok: true });
    } catch (err) {
      if (isSurveyStorageUnavailableError(err)) {
        res.status(503).json({ ok: false, error: "Analytics storage is not initialized yet." });
        return;
      }
      res.status(500).json({ ok: false, error: "Could not record event." });
    }
  },
);

router.get(
  ["/editions/:pubSlug/:issue/analytics", "/editions/:pubSlug/:issue/analytics/"],
  async (req: Request, res: Response) => {
    res.set({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" });
    if (!hasEditionAnalyticsAdminAuth(req)) {
      res.status(401).json({ ok: false, error: "Admin authentication required." });
      return;
    }
    const pubSlug = validSlug(req.params.pubSlug);
    const issue = validIssue(req.params.issue);
    if (!pubSlug || !issue) {
      res.status(404).json({ ok: false, error: "Edition not available." });
      return;
    }
    const rawDays = Number.parseInt(String(req.query.days ?? "30"), 10);
    const days = Number.isFinite(rawDays) ? Math.max(1, Math.min(365, rawDays)) : 30;
    const includeTest = req.query.include_test === "true" || req.query.include_test === "1";

    try {
      const summary = await getEditionAnalyticsSummary(pubSlug, issue, { days, includeTest });
      res.status(200).json({ ok: true, pubSlug, issue, days, summary });
    } catch (err) {
      if (isSurveyStorageUnavailableError(err)) {
        res.status(503).json({ ok: false, error: "Analytics storage is not initialized yet." });
        return;
      }
      res.status(500).json({ ok: false, error: "Could not load analytics summary." });
    }
  },
);

/* -------------------------------------------------------------------------- POST /editions/:pubSlug/:issue/signup */
router.post(
  ["/editions/:pubSlug/:issue/signup", "/editions/:pubSlug/:issue/signup/"],
  jsonBody,
  formBody,
  async (req: Request, res: Response) => {
    const asJson = wantsJson(req);
    setRobotsHeaders(res, { alwaysNoIndex: true });
    const pubSlug = validSlug(req.params.pubSlug);
    const issue = validIssue(req.params.issue);
    if (!pubSlug || !issue) {
      if (asJson) res.status(404).json({ ok: false, error: "Edition not available." });
      else res.status(404).type("html").send(renderEditionNotFoundPage());
      return;
    }

    const b = (req.body ?? {}) as Record<string, unknown>;
    const thanksUrl = `/editions/${encodeURIComponent(pubSlug)}/${encodeURIComponent(issue)}/thanks?kind=reader`;
    if (str(b.company_url, 200)) {
      if (asJson) res.json({ ok: true, pubSlug, issue });
      else res.redirect(303, thanksUrl);
      return;
    }

    const firstName = str(b.first_name ?? b.firstName, 80);
    const email = str(b.email, 320).toLowerCase();
    const rawPostal = str(b.postal_code ?? b.postalCode, 20);
    const normalizedPostal = normalizeCanadianPostalCode(rawPostal);
    const consent = b.consent === true || b.consent === "true" || b.consent === "on" || b.consent === "1";

    const sourceQr =
      cleanCode(b.source_qr ?? b.qr_code ?? b.qr) ||
      cleanCode(req.query.qr ?? req.query.code) ||
      cleanCode(readCookie(req, EDITION_QR_COOKIE)) ||
      cleanCode(readCookie(req, "br_qr"));
    const brClick =
      cleanClick(b.br_click) ||
      cleanClick(req.query.br_click) ||
      cleanClick(readCookie(req, EDITION_CLICK_COOKIE));
    const utmSource = str(b.utm_source ?? req.query.utm_source, 120);
    const utmMedium = str(b.utm_medium ?? req.query.utm_medium, 120);
    const utmCampaign = str(b.utm_campaign ?? req.query.utm_campaign, 120);

    let validationError: string | null = null;
    if (!firstName) {
      validationError = "Enter your first name.";
    } else if (!EMAIL_RE.test(email)) {
      validationError = "Enter a valid email address.";
    } else if (!normalizedPostal) {
      validationError = "Enter a valid Canadian postal code (for example, M4W 1A8).";
    } else if (!consent) {
      validationError = "Please confirm your express consent to receive edition updates by email.";
    }

    if (validationError || !normalizedPostal) {
      if (asJson) {
        res.status(400).json({ ok: false, error: validationError ?? "Please check your details and try again." });
      } else {
        res.status(400).type("html").send(
          renderReaderEditionPage({
            pubSlug,
            issue,
            qrCode: sourceQr,
            brClick,
            utmSource,
            utmMedium,
            utmCampaign,
            signupError: validationError ?? "Please check your details and try again.",
            signupValues: {
              first_name: firstName,
              email,
              postal_code: rawPostal,
              consent,
            },
          }),
        );
      }
      return;
    }

    const consentAt = new Date();
    const leadTest = isTestLead({ email, name: firstName });

    // Primary Postgres persistence (zero emails sent).
    await upsertEditionSubscriber({
      pubSlug,
      issue,
      firstName,
      email,
      postalCode: normalizedPostal.postalCode,
      fsa: normalizedPostal.fsa,
      consentAt,
      sourceQr: sourceQr || null,
      brClick: brClick || null,
      utmSource: utmSource || null,
      utmMedium: utmMedium || null,
      utmCampaign: utmCampaign || null,
      isTest: leadTest,
    });

    // Best-effort unified lead record (no email sent).
    const id = `edition_reader:${createHash("sha256").update(`${email}|${pubSlug}`).digest("hex").slice(0, 20)}`;
    await upsertLeadSafe({
      id,
      source: "email_capture",
      sourceRef: sourceQr || `${pubSlug}-${issue}`,
      name: firstName,
      email,
      need: `Edition reader signup (${pubSlug} / issue ${issue} / ${normalizedPostal.fsa})`,
      pagePath: `/editions/${pubSlug}/${issue}`,
      utmSource: utmSource || undefined,
      utmMedium: utmMedium || undefined,
      utmCampaign: utmCampaign || undefined,
      isTest: leadTest,
      meta: {
        capture_source: `edition_${pubSlug}_${issue}`,
        pub_slug: pubSlug,
        pub_issue: issue,
        first_name: firstName,
        postal_code: normalizedPostal.postalCode,
        fsa: normalizedPostal.fsa,
        ...(sourceQr ? { qr: sourceQr } : {}),
        ...(brClick ? { br_click: brClick } : {}),
        consent_at: consentAt.toISOString(),
      },
    });

    if (sourceQr || brClick) {
      await recordQrRequestAttribution({
        qrCode: sourceQr || null,
        clickId: brClick || null,
        dedupeRef: id,
        isTest: leadTest,
      }).catch(() => undefined);
    }

    // Optional, non-blocking CRM sync (strictly respects FRIDAY_PUSH_DISABLED; never sends email).
    if (!leadTest && process.env.FRIDAY_PUSH_DISABLED !== "true") {
      void sendIntake({
        kind: "local_paper_reader",
        email,
        name: firstName,
        path: `/editions/${pubSlug}/${issue}`,
        meta: {
          source: "edition_subscriber",
          pub_slug: pubSlug,
          pub_issue: issue,
          postal_code: normalizedPostal.postalCode,
          fsa: normalizedPostal.fsa,
          consent: "yes",
          ...(sourceQr ? { source_qr: sourceQr } : {}),
        },
        utm: {
          utm_source: utmSource || undefined,
          utm_medium: utmMedium || undefined,
          utm_campaign: utmCampaign || undefined,
        },
      }).catch(() => undefined);
    }

    if (asJson) {
      res.json({
        ok: true,
        pubSlug,
        issue,
        fsa: normalizedPostal.fsa,
      });
    } else {
      res.redirect(303, thanksUrl);
    }
  },
);

const INTERACT_LIMITER = limiter({ windowMs: 10 * 60 * 1000, max: 30 });
const INTERACT_SALT = randomBytes(16).toString("hex");
const INTERACT_CHOICES = new Set(["A", "B", "C", "D", "E"]);
const INTERACT_TOPICS = new Set([
  "counter_loaf",
  "private_instructors",
  "private_chefs",
  "dental",
  "skin",
  "home",
  "concierge",
  "directory_trusted",
]);
const FSA_RE = /^[A-Za-z]\d[A-Za-z]$/;

router.post(
  ["/editions/:pubSlug/:issue/interact", "/editions/:pubSlug/:issue/interact/"],
  jsonBody,
  async (req: Request, res: Response) => {
    setRobotsHeaders(res, { alwaysNoIndex: true, publicCache: "private, no-store" });
    const pubSlug = validSlug(req.params.pubSlug);
    const issue = validIssue(req.params.issue);
    if (!pubSlug || !issue) {
      res.status(404).json({ ok: false, error: "Not found." });
      return;
    }

    const rl = INTERACT_LIMITER.hit(surveyRateKey(req, INTERACT_SALT));
    if (rl.limited) {
      res.set("Retry-After", String(rl.retryAfterSec)).status(429).json({ ok: false, error: "Too many submissions. Please try again in a few minutes." });
      return;
    }

    const body = (req.body && typeof req.body === "object" ? req.body : {}) as Record<string, unknown>;
    const honeypot = str(body.website ?? body.company_url, 120);
    if (honeypot) {
      res.status(200).json({ ok: true });
      return;
    }

    const kind = str(body.kind, 40);
    const rawPostal = str(body.postal_prefix ?? body.postalPrefix, 12).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3);
    const postalPrefix = FSA_RE.test(rawPostal) ? rawPostal : null;
    const isTest = Boolean(body.is_test) || isQaMarked(req);

    if (kind === "blind_table_vote") {
      const choice = str(body.choice, 8).toUpperCase();
      if (!INTERACT_CHOICES.has(choice)) {
        res.status(400).json({ ok: false, error: "Please choose loaf A, B, C, D, or E." });
        return;
      }
      const saved = await recordEditionReaderNote({
        pubSlug,
        issue,
        kind: "blind_table_vote",
        topic: "blind_table",
        choice,
        postalPrefix,
        isTest,
      });
      res.status(201).json({ ok: true, id: saved.id, kind: saved.kind, choice: saved.choice });
      return;
    }

    if (kind === "nomination") {
      const rawTopic = str(body.topic, 40).toLowerCase();
      const topic = INTERACT_TOPICS.has(rawTopic) ? rawTopic : "directory_trusted";
      const message = str(body.message, 400);
      if (message.length < 2) {
        res.status(400).json({ ok: false, error: "Please enter a name or short note for your nomination." });
        return;
      }
      const saved = await recordEditionReaderNote({
        pubSlug,
        issue,
        kind: "nomination",
        topic,
        message,
        postalPrefix,
        isTest,
      });
      res.status(201).json({ ok: true, id: saved.id, kind: saved.kind, topic: saved.topic });
      return;
    }

    if (kind === "after_nine") {
      const message = str(body.message, 600);
      if (message.length < 6) {
        res.status(400).json({ ok: false, error: "Please write a brief question for After Nine." });
        return;
      }
      const saved = await recordEditionReaderNote({
        pubSlug,
        issue,
        kind: "after_nine",
        topic: "after_nine",
        message,
        postalPrefix,
        isTest,
      });
      res.status(201).json({ ok: true, id: saved.id, kind: saved.kind });
      return;
    }

    res.status(400).json({ ok: false, error: "Unsupported interaction type." });
  },
);

/* -------------------------------------------------------------------------- Survey API: /editions/:pubSlug/:issue/survey/api/* */
router.post(
  ["/editions/:pubSlug/:issue/survey/api/submit", "/editions/:pubSlug/:issue/survey/api/submit/"],
  jsonBody,
  async (req: Request, res: Response) => {
    setRobotsHeaders(res, { alwaysNoIndex: true, publicCache: "private, no-store" });
    const pubSlug = validSlug(req.params.pubSlug);
    const issue = validIssue(req.params.issue);
    const surveyId = pubSlug && issue ? `${pubSlug}-${issue}` : "";
    if (!surveyId || !getSurveySpec(surveyId)) {
      res.status(404).json({ ok: false, error: "Survey not found." });
      return;
    }
    const rl = surveySubmitLimiter.hit(surveyRateKey(req, SURVEY_SUBMIT_SALT));
    if (rl.limited) {
      res.set("Retry-After", String(rl.retryAfterSec)).status(429).json({ ok: false, error: "Too many requests. Please wait a minute and try again." });
      return;
    }

    const validated = validateSurveySubmit(surveyId, req.body);
    if (!validated.ok) {
      res.status(400).json({ ok: false, error: validated.error });
      return;
    }

    try {
      await insertSurveyResponse({
        ...validated.data,
        isTest: isQaMarked(req),
      });
      res.status(200).json({ ok: true });
    } catch (err) {
      if (isSurveyStorageUnavailableError(err)) {
        res.status(503).json({ error: "Survey storage is not initialized yet." });
        return;
      }
      res.status(500).json({ error: "Could not save survey response." });
    }
  },
);

router.post(
  ["/editions/:pubSlug/:issue/survey/api/unlock", "/editions/:pubSlug/:issue/survey/api/unlock/"],
  jsonBody,
  async (req: Request, res: Response) => {
    setRobotsHeaders(res, { alwaysNoIndex: true, publicCache: "private, no-store" });
    const pubSlug = validSlug(req.params.pubSlug);
    const issue = validIssue(req.params.issue);
    const surveyId = pubSlug && issue ? `${pubSlug}-${issue}` : "";
    if (!pubSlug || !issue || !getSurveySpec(surveyId)) {
      res.status(404).json({ ok: false, error: "Survey not found." });
      return;
    }
    const rl = surveyUnlockLimiter.hit(surveyRateKey(req, SURVEY_UNLOCK_SALT));
    if (rl.limited) {
      res.set("Retry-After", String(rl.retryAfterSec)).status(429).json({ ok: false, error: "Too many requests. Please wait a minute and try again." });
      return;
    }

    const validated = validateSurveyUnlock(surveyId, req.body);
    if (!validated.ok) {
      res.status(400).json({ ok: false, error: validated.error });
      return;
    }

    const isTest =
      isTestLead({
        email: validated.data.email,
        name: `${validated.data.firstName} ${validated.data.lastName ?? ""}`.trim(),
      }) || isQaMarked(req);

    try {
      const { resultsToken } = await upsertSurveyUnlock({
        ...validated.data,
        pubSlug,
        issue,
        isTest,
      });
      res.status(200).json({ ok: true, resultsToken });
    } catch (err) {
      if (isSurveyStorageUnavailableError(err)) {
        res.status(503).json({ error: "Survey storage is not initialized yet." });
        return;
      }
      res.status(500).json({ error: "Could not unlock survey results." });
    }
  },
);

router.get(
  ["/editions/:pubSlug/:issue/survey/api/results", "/editions/:pubSlug/:issue/survey/api/results/"],
  async (req: Request, res: Response) => {
    setRobotsHeaders(res, { alwaysNoIndex: true, publicCache: "private, no-store" });
    const pubSlug = validSlug(req.params.pubSlug);
    const issue = validIssue(req.params.issue);
    const surveyId = pubSlug && issue ? `${pubSlug}-${issue}` : "";
    if (!surveyId || !getSurveySpec(surveyId)) {
      res.status(404).json({ ok: false, error: "Survey not found." });
      return;
    }
    const rl = surveyResultsLimiter.hit(surveyRateKey(req, SURVEY_RESULTS_SALT));
    if (rl.limited) {
      res.set("Retry-After", String(rl.retryAfterSec)).status(429).json({ ok: false, error: "Too many requests. Please wait a minute and try again." });
      return;
    }

    const authHeader = req.get("authorization") ?? "";
    const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
    if (!match) {
      res.status(401).json({ error: "Unlock required." });
      return;
    }

    try {
      const valid = await hasValidResultsToken(surveyId, match[1]!);
      if (!valid) {
        res.status(401).json({ error: "Unlock required." });
        return;
      }
      const results = await getSurveyResults(surveyId);
      if (!results) {
        res.status(404).json({ error: "Survey not found." });
        return;
      }
      res.status(200).json(results);
    } catch (err) {
      if (isSurveyStorageUnavailableError(err)) {
        res.status(503).json({ error: "Survey storage is not initialized yet." });
        return;
      }
      res.status(500).json({ error: "Could not load survey results." });
    }
  },
);

/* -------------------------------------------------------------------------- GET /editions/:pubSlug/:issue */
router.get(["/editions/:pubSlug/:issue", "/editions/:pubSlug/:issue/"], (req: Request, res: Response) => {
  setRobotsHeaders(res);
  const pubSlug = validSlug(req.params.pubSlug);
  const issue = validIssue(req.params.issue);
  if (!pubSlug || !issue) {
    res.status(404).type("html").send(renderEditionNotFoundPage());
    return;
  }
  captureOptionalPreviewCookie(req, res);
  captureEditionQrCookies(req, res);

  const mounted = resolveMountedEditionFile(pubSlug, issue, "index.html");
  if (mounted) {
    res.set("Content-Type", mounted.contentType).send(readFileSync(mounted.filePath));
    return;
  }

  res.type("html").send(
    renderReaderEditionPage({
      pubSlug,
      issue,
      qrCode: cleanCode(req.query.qr ?? req.query.code) || cleanCode(readCookie(req, EDITION_QR_COOKIE)) || cleanCode(readCookie(req, "br_qr")),
      brClick: cleanClick(req.query.br_click) || cleanClick(readCookie(req, EDITION_CLICK_COOKIE)),
      utmSource: str(req.query.utm_source, 120),
      utmMedium: str(req.query.utm_medium, 120),
      utmCampaign: str(req.query.utm_campaign, 120),
    }),
  );
});

/* -------------------------------------------------------------------------- GET /editions/:pubSlug/:issue/*assetPath */
router.get("/editions/:pubSlug/:issue/*assetPath", (req: Request, res: Response) => {
  const pubSlug = validSlug(req.params.pubSlug);
  const issue = validIssue(req.params.issue);
  const rawAsset = (req.params as Record<string, string | string[] | undefined>).assetPath;
  const relPath = Array.isArray(rawAsset) ? rawAsset.join("/") : String(rawAsset ?? "");
  const isOpenShowcase = Boolean(pubSlug && issue && isOpenEditionShowcaseAsset(pubSlug, issue, relPath));

  setRobotsHeaders(res, isOpenShowcase ? { alwaysNoIndex: true, publicCache: "public, max-age=3600" } : {});
  if (!pubSlug || !issue) {
    res.status(404).type("html").send(renderEditionNotFoundPage());
    return;
  }
  const mounted = resolveMountedEditionFile(pubSlug, issue, relPath);
  if (!mounted) {
    res.status(404).type("html").send(renderEditionNotFoundPage());
    return;
  }
  if (mounted.isHtml) {
    captureOptionalPreviewCookie(req, res);
    captureEditionQrCookies(req, res);
  } else if (process.env.EDITIONS_PUBLIC_ENABLED === "true") {
    res.set("Cache-Control", "public, max-age=3600");
  } else if (isOpenShowcase) {
    res.set("Cache-Control", "private, max-age=300");
  }
  res.set("Content-Type", mounted.contentType).send(readFileSync(mounted.filePath));
});

/* Isolated fallback so any unknown /editions/* path never falls through to the priced SPA shell. */
router.use("/editions", (_req: Request, res: Response) => {
  setRobotsHeaders(res, { alwaysNoIndex: true });
  res.status(404).type("html").send(renderEditionNotFoundPage());
});

export default router;
