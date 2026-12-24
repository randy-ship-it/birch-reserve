/**
 * Isolated, draft-gated edition routes:
 *   GET  /editions/:pubSlug/request
 *   POST /editions/:pubSlug/request          (no-JS fallback; JS submits to POST /v1/leads kind=local_paper_request)
 *   GET  /editions/:pubSlug/:issue
 *   POST /editions/:pubSlug/:issue/signup    (optional one-field reader email signup for gated extras)
 *   GET  /editions/:pubSlug/:issue/thanks
 *
 * Preview gate (env-driven):
 *   - Publicly open ONLY when EDITIONS_PUBLIC_ENABLED=true.
 *   - Otherwise requires EDITIONS_PREVIEW_TOKEN via `?preview=<token>`, `X-Editions-Preview` header,
 *     or `br_ed_preview` cookie (set automatically on a valid `?preview=` visit).
 *   - Without a valid token (or when EDITIONS_PREVIEW_TOKEN is unset), returns an isolated 404 with
 *     `X-Robots-Tag: noindex, nofollow`. Never falls through to the priced homepage SPA.
 */
import { createHash } from "node:crypto";
import express, { Router, type IRouter, type Request, type Response } from "express";
import { safeEqual } from "../lib/adserver/auth";
import { recordQrRequestAttribution } from "../lib/adserver/service";
import { upsertLeadSafe } from "../lib/leads";
import { sendIntake } from "../lib/overhaul/fridayIntake";
import { alertSiteOf, sendSalesAlert } from "../lib/salesAlert";
import { isTestLead } from "../lib/testTraffic";
import {
  EDITION_ISSUE_RE,
  EDITION_SLUG_RE,
  renderEditionNotFoundPage,
  renderEditionRequestPage,
  renderEditionThanksPage,
  renderReaderEditionPage,
} from "../lib/editions";

const PREVIEW_COOKIE = "br_ed_preview";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FORMATS_ALLOWED = new Set(["print", "digital", "both"]);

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

function setRobotsHeaders(res: Response, alwaysNoIndex = false): void {
  const allowIndex = !alwaysNoIndex && process.env.EDITIONS_PUBLIC_ENABLED === "true" && process.env.EDITIONS_INDEX_ENABLED === "true";
  if (!allowIndex) res.set("X-Robots-Tag", "noindex, nofollow");
  res.set("Cache-Control", process.env.EDITIONS_PUBLIC_ENABLED === "true" ? "public, max-age=120" : "private, no-store");
}

function checkPreviewGate(req: Request, res: Response): boolean {
  setRobotsHeaders(res);
  if (process.env.EDITIONS_PUBLIC_ENABLED === "true") return true;
  const expected = (process.env.EDITIONS_PREVIEW_TOKEN ?? "").trim();
  if (!expected) {
    res.status(404).type("html").send(renderEditionNotFoundPage());
    return false;
  }
  const fromQuery = str(req.query.preview, 200);
  const fromHeader = str(req.get("x-editions-preview"), 200);
  const fromCookie = readCookie(req, PREVIEW_COOKIE);
  const ok =
    (fromQuery !== "" && safeEqual(fromQuery, expected)) ||
    (fromHeader !== "" && safeEqual(fromHeader, expected)) ||
    (fromCookie !== "" && safeEqual(fromCookie, expected));
  if (!ok) {
    res.status(404).type("html").send(renderEditionNotFoundPage());
    return false;
  }
  if (fromQuery && safeEqual(fromQuery, expected)) {
    const secure = isHttps(req) ? "; Secure" : "";
    res.append("Set-Cookie", `${PREVIEW_COOKIE}=${encodeURIComponent(expected)}; Path=/editions; Max-Age=86400; HttpOnly; SameSite=Lax${secure}`);
  }
  return true;
}

function validSlug(raw: unknown): string | null {
  const s = String(raw ?? "").trim().toLowerCase();
  return EDITION_SLUG_RE.test(s) ? s : null;
}

function validIssue(raw: unknown): string | null {
  const s = String(raw ?? "").trim().toLowerCase();
  return EDITION_ISSUE_RE.test(s) && s !== "request" ? s : null;
}

const router: IRouter = Router();
const formBody = express.urlencoded({ extended: false, limit: "16kb" });

/* -------------------------------------------------------------------------- GET/POST /editions/:pubSlug/request */
router.get(["/editions/:pubSlug/request", "/editions/:pubSlug/request/"], (req: Request, res: Response) => {
  if (!checkPreviewGate(req, res)) return;
  const pubSlug = validSlug(req.params.pubSlug);
  if (!pubSlug) {
    res.status(404).type("html").send(renderEditionNotFoundPage());
    return;
  }
  res.type("html").send(
    renderEditionRequestPage({
      pubSlug,
      defaultIssue: defaultIssue(),
      qrCode: cleanCode(req.query.qr ?? req.query.code),
      brClick: cleanClick(req.query.br_click),
      utmSource: str(req.query.utm_source, 120),
      utmMedium: str(req.query.utm_medium, 120),
      utmCampaign: str(req.query.utm_campaign, 120),
    }),
  );
});

router.post(["/editions/:pubSlug/request", "/editions/:pubSlug/request/"], formBody, async (req: Request, res: Response) => {
  if (!checkPreviewGate(req, res)) return;
  const pubSlug = validSlug(req.params.pubSlug);
  if (!pubSlug) {
    res.status(404).type("html").send(renderEditionNotFoundPage());
    return;
  }
  const b = (req.body ?? {}) as Record<string, unknown>;
  const issue = validIssue(b.pub_issue) ?? defaultIssue();
  const thanksUrl = `/editions/${encodeURIComponent(pubSlug)}/${encodeURIComponent(issue)}/thanks?kind=request`;
  if (str(b.company_url, 200)) {
    res.redirect(303, thanksUrl);
    return;
  }
  const company = str(b.company, 160);
  const name = str(b.name, 120);
  const email = str(b.email, 320).toLowerCase();
  const category = str(b.category, 120);
  const preferredFormat = str(b.preferred_format, 40).toLowerCase();
  const message = str(b.message, 1000);
  const consent = b.consent === true || b.consent === "true" || b.consent === "on" || b.consent === "1";
  const qrCode = cleanCode(b.qr_code ?? b.qr);
  const brClick = cleanClick(b.br_click);
  const utmSource = str(b.utm_source, 120);
  const utmMedium = str(b.utm_medium, 120);
  const utmCampaign = str(b.utm_campaign, 120);

  if (!company || !name || !EMAIL_RE.test(email) || !category || !FORMATS_ALLOWED.has(preferredFormat) || !consent) {
    res.status(400).type("html").send(
      renderEditionRequestPage({
        pubSlug,
        defaultIssue: issue,
        qrCode,
        brClick,
        utmSource,
        utmMedium,
        utmCampaign,
        error: !consent
          ? "Please confirm permission for Birch Reserve to contact you about placement."
          : "Provide your business name, contact name, email, category, and preferred format.",
        values: { company, name, email, category, preferred_format: preferredFormat, message, consent },
      }),
    );
    return;
  }

  const leadTest = isTestLead({ email, name, company });
  const id = `local_paper:${createHash("sha256").update(`${email}|${pubSlug}|${preferredFormat}|${qrCode}|${Date.now()}`).digest("hex").slice(0, 20)}`;
  await upsertLeadSafe({
    id,
    source: "local_paper_request",
    sourceRef: qrCode || pubSlug,
    name,
    company,
    email,
    need: [
      `Format: ${preferredFormat}`,
      `Category: ${category}`,
      `Edition: ${pubSlug} / ${issue}`,
      qrCode && `QR: ${qrCode}`,
      message && `Note: ${message}`,
    ].filter(Boolean).join("\n").slice(0, 1000),
    pagePath: `/editions/${pubSlug}/request`,
    utmSource: utmSource || undefined,
    utmMedium: utmMedium || undefined,
    utmCampaign: utmCampaign || undefined,
    isTest: leadTest,
    meta: {
      category,
      preferred_format: preferredFormat,
      ...(qrCode ? { qr: qrCode } : {}),
      ...(brClick ? { br_click: brClick } : {}),
      pub_slug: pubSlug,
      pub_issue: issue,
      consent_at: new Date().toISOString(),
    },
  });

  if (qrCode || brClick) {
    await recordQrRequestAttribution({ qrCode: qrCode || null, clickId: brClick || null, dedupeRef: id, isTest: leadTest }).catch(() => undefined);
  }
  if (!leadTest) {
    await sendIntake({
      kind: "local_paper_request",
      email,
      name,
      company,
      message: message || undefined,
      path: `/editions/${pubSlug}/request`,
      meta: {
        source: "local_paper_request",
        category,
        preferred_format: preferredFormat,
        consent: "yes",
        ...(qrCode ? { qr_code: qrCode } : {}),
        ...(brClick ? { br_click: brClick } : {}),
        pub_slug: pubSlug,
        pub_issue: issue,
      },
      utm: { utm_source: utmSource || undefined, utm_medium: utmMedium || undefined, utm_campaign: utmCampaign || undefined },
    }).catch(() => undefined);
  }
  await sendSalesAlert({
    via: alertSiteOf(req),
    event: "inquiry",
    title: `local paper request: ${company}`,
    rows: [
      ["Form", "local_paper_request"],
      ["Company", company],
      ["Name", name],
      ["Email", email],
      ["Category", category],
      ["Format", preferredFormat],
      ["Edition", `${pubSlug}/${issue}`],
      ...(qrCode ? [["QR code", qrCode] as [string, string]] : []),
      ...(message ? [["Note", message] as [string, string]] : []),
    ],
    replyTo: email,
    isTest: leadTest,
  }).catch(() => undefined);

  res.redirect(303, thanksUrl);
});

/* -------------------------------------------------------------------------- GET /editions/:pubSlug/:issue/thanks */
router.get(["/editions/:pubSlug/:issue/thanks", "/editions/:pubSlug/:issue/thanks/"], (req: Request, res: Response) => {
  setRobotsHeaders(res, true);
  const pubSlug = validSlug(req.params.pubSlug);
  const issue = validIssue(req.params.issue);
  if (!pubSlug || !issue) {
    res.status(404).type("html").send(renderEditionNotFoundPage());
    return;
  }
  const kind = req.query.kind === "reader" ? "reader" : "request";
  res.type("html").send(renderEditionThanksPage({ pubSlug, issue, kind }));
});

/* -------------------------------------------------------------------------- POST /editions/:pubSlug/:issue/signup */
router.post(["/editions/:pubSlug/:issue/signup", "/editions/:pubSlug/:issue/signup/"], formBody, async (req: Request, res: Response) => {
  if (!checkPreviewGate(req, res)) return;
  const pubSlug = validSlug(req.params.pubSlug);
  const issue = validIssue(req.params.issue);
  if (!pubSlug || !issue) {
    res.status(404).type("html").send(renderEditionNotFoundPage());
    return;
  }
  const b = (req.body ?? {}) as Record<string, unknown>;
  const thanksUrl = `/editions/${encodeURIComponent(pubSlug)}/${encodeURIComponent(issue)}/thanks?kind=reader`;
  if (str(b.company_url, 200)) {
    res.redirect(303, thanksUrl);
    return;
  }
  const email = str(b.email, 320).toLowerCase();
  const qrCode = cleanCode(b.qr_code ?? b.qr);
  const brClick = cleanClick(b.br_click);
  const utmSource = str(b.utm_source, 120);
  const utmMedium = str(b.utm_medium, 120);
  const utmCampaign = str(b.utm_campaign, 120);
  if (!EMAIL_RE.test(email)) {
    res.status(400).type("html").send(
      renderReaderEditionPage({
        pubSlug,
        issue,
        qrCode,
        brClick,
        utmSource,
        utmMedium,
        utmCampaign,
        signupError: "Enter a valid email address.",
      }),
    );
    return;
  }
  const leadTest = isTestLead({ email });
  const id = `edition_reader:${createHash("sha256").update(`${email}|${pubSlug}|${issue}`).digest("hex").slice(0, 20)}`;
  await upsertLeadSafe({
    id,
    source: "email_capture",
    sourceRef: qrCode || `${pubSlug}-${issue}`,
    email,
    need: `Edition reader signup (${pubSlug} / issue ${issue})`,
    pagePath: `/editions/${pubSlug}/${issue}`,
    utmSource: utmSource || undefined,
    utmMedium: utmMedium || undefined,
    utmCampaign: utmCampaign || undefined,
    isTest: leadTest,
    meta: {
      capture_source: `edition_${pubSlug}_${issue}`,
      pub_slug: pubSlug,
      pub_issue: issue,
      ...(qrCode ? { qr: qrCode } : {}),
      ...(brClick ? { br_click: brClick } : {}),
      consent_at: new Date().toISOString(),
    },
  });
  if (qrCode || brClick) {
    await recordQrRequestAttribution({ qrCode: qrCode || null, clickId: brClick || null, dedupeRef: id, isTest: leadTest }).catch(() => undefined);
  }
  res.redirect(303, thanksUrl);
});

/* -------------------------------------------------------------------------- GET /editions/:pubSlug/:issue */
router.get(["/editions/:pubSlug/:issue", "/editions/:pubSlug/:issue/"], (req: Request, res: Response) => {
  if (!checkPreviewGate(req, res)) return;
  const pubSlug = validSlug(req.params.pubSlug);
  const issue = validIssue(req.params.issue);
  if (!pubSlug || !issue) {
    res.status(404).type("html").send(renderEditionNotFoundPage());
    return;
  }
  res.type("html").send(
    renderReaderEditionPage({
      pubSlug,
      issue,
      qrCode: cleanCode(req.query.qr ?? req.query.code),
      brClick: cleanClick(req.query.br_click),
      utmSource: str(req.query.utm_source, 120),
      utmMedium: str(req.query.utm_medium, 120),
      utmCampaign: str(req.query.utm_campaign, 120),
    }),
  );
});

/* Isolated fallback so any unknown /editions/* path never falls through to the priced SPA shell. */
router.use("/editions", (_req: Request, res: Response) => {
  setRobotsHeaders(res, true);
  res.status(404).type("html").send(renderEditionNotFoundPage());
});

export default router;
