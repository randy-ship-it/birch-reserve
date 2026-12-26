/**
 * birchreserve.net overhaul API (Nov 12 2026). Standalone: no DB imports, so the
 * same router runs in production (mounted in app.ts) and in the preview function.
 *
 *  POST /v1/match            match-your-audience (modelled) -> Friday
 *  GET  /v1/area/quote       lock-down-my-area quote (modelled)
 *  POST /v1/area/checkout    Stripe Checkout (gated: AREA_LOCK_ENABLED / AREA_LOCK_LIVE)
 *  POST /v1/leads            email gate + publisher / agency inquiries -> Friday
 *  POST /v1/advertise/brands-access  access-code gate for brand list + per-hub volumes
 *  GET  /v1/advertise/brands-access  same payload with a signed token
 *  GET  /v1/overhaul/status  which checkouts are open (no secrets)
 */
import { CALLBACK_KEY_HEADER, callbackKeyOk } from "../lib/callbackKey";
import express, { Router, type IRouter, type Request, type Response } from "express";
import { fetchSiteSignals } from "../lib/overhaul/fetchSite";
import { emptySignals, normalizeUrl, scoreMatch } from "../lib/overhaul/audienceMatch";
import { quoteAreaLock, type Currency } from "../lib/overhaul/model";
import { buildAreaLockSession, checkoutGate } from "../lib/overhaul/checkout";
import { intakeExternalId, sendIntake, type IntakeKind } from "../lib/overhaul/fridayIntake";
import { PREMIUM_INQUIRY_MESSAGE, isPremiumOffer } from "../lib/premiumInquireOnly";
import { sendSalesAlert, alertSiteOf } from "../lib/salesAlert";
import { isSyntheticIntake, isTestIdentity, isTestLead } from "../lib/testTraffic";
import { coarseRegion, recordPulse } from "../lib/activityPulse";
import { GTM_BOT_ALERT_TO, GTM_BOT_BUSINESS_LINE, GTM_BOT_KIND, GTM_BOT_SOURCE, GTM_BOT_STAGES, GTM_BOT_PREFS } from "../lib/overhaul/gtmBot";
import { MEDIA_KIT_CATEGORIES } from "../lib/overhaul/mediaKit";
import { PARTNERS_KIND, PARTNER_LIMITS, PARTNER_TRACK_KEYS, partnerTrackName, partnerTrackKey } from "../lib/overhaul/partners";
import { upsertLeadSafe } from "../lib/leads";
import { queueFridayPush } from "../lib/fridayPush";
import { recordQrRequestAttribution } from "../lib/adserver/service";
import { normalizeLocalPaperWebsite, parseLocalPaperRequest, type ParsedLocalPaperRequest } from "../lib/editions";
import { ACT_OPENNESS, ACT_ROLES, activationMeta, activationSummary, parseActivation } from "../lib/overhaul/adActivation";
import { createHash } from "node:crypto";
import { buildBrandsAccessPayload, codeMatches, signBrandsAccessToken, verifyBrandsAccessToken } from "../lib/overhaul/brandsAccess";

export type CreateSession = (params: Record<string, unknown>) => Promise<{ url: string | null; livemode: boolean }>;

const hits = new Map<string, number[]>();
function limited(req: Request, max: number, windowMs = 60_000): boolean {
  const ip = String(req.headers["x-forwarded-for"] ?? req.ip ?? "").split(",").pop()!.trim() || "anon";
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < windowMs);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > max;
}

const str = (v: unknown, max = 500) => String(v ?? "").trim().slice(0, max);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LOCAL_PAPER_REQUEST_KIND: IntakeKind = "local_paper_request";
const LEAD_KINDS: IntakeKind[] = ["hub_access", "cobranded_hub_inquiry", "display_cpc_inquiry", "publisher_studio", "area_lock_interest", "agency_inquiry", "deposit_interest", "premium_inquiry", "gtm_setup_inquiry", "street_team_inquiry", PARTNERS_KIND, LOCAL_PAPER_REQUEST_KIND];

function originOf(req: Request): string {
  const host = String(req.headers["x-forwarded-host"] ?? req.headers.host ?? "birchreserve.net");
  return `https://${host}`;
}

function utmOf(body: Record<string, unknown>): Record<string, string | undefined> {
  const u = (body.utm ?? {}) as Record<string, unknown>;
  return { utm_source: str(u.utm_source, 120) || undefined, utm_medium: str(u.utm_medium, 120) || undefined, utm_campaign: str(u.utm_campaign, 120) || undefined };
}

export function createOverhaulRouter(deps: { createSession?: CreateSession; log?: (msg: string, extra?: unknown) => void } = {}): IRouter {
  const router: IRouter = Router();
  const log = deps.log ?? (() => undefined);
  const json = express.json({ limit: "16kb" });

  router.get(["/publish", "/publish/"], (_req, res) => res.redirect(301, "/publish/brands"));
  // Short alias for the one-link media kit (keeps any query, e.g. UTM tags).
  // /kit is an alias of the one-link media kit (Randy, Nov 13 2026 9:41 PM ET): one clean link, no conflicting packages.
  router.get(["/kit", "/kit/"], (req, res) => {
    const q = req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : "";
    res.redirect(302, `/media-kit${q}`);
  });
  router.get(["/mediakit", "/mediakit/"], (req, res) => {
    const q = req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : "";
    res.redirect(301, `/media-kit${q}`);
  });
  // Typo / shorthand aliases (Randy, Nov 15 2026). /sell-ads is the inventory-host
  // signup. /sellads is the same path without the hyphen. /buy-ads and /buyads
  // are ad-buyer paths and go to the live brand advertiser page.
  router.get(["/sellads", "/sellads/"], (req, res) => {
    const q = req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : "";
    res.redirect(301, `/sell-ads${q}`);
  });
  router.get(["/buy-ads", "/buy-ads/", "/buyads", "/buyads/"], (req, res) => {
    const q = req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : "";
    res.redirect(301, `/advertise/brands${q}`);
  });

  router.get("/v1/overhaul/status", (_req, res) => {
    const area = checkoutGate(process.env, "AREA_LOCK_ENABLED", "AREA_LOCK_LIVE");
    const deposits = checkoutGate(process.env, "SPONSOR_DEPOSITS_ENABLED", "SPONSOR_DEPOSITS_LIVE");
    res.set("Cache-Control", "no-store");
    // Area placement is in PREMIUM_INQUIRE_ONLY: never advertise card checkout for it.
    res.json({ areaLockCheckout: area.open && !isPremiumOffer("area-lock"), areaLockInquireOnly: isPremiumOffer("area-lock"), depositCheckout: deposits.open, stripeMode: area.mode, friday: Boolean(process.env.FRIDAY_API_URL && process.env.FRIDAY_API_KEY) });
  });

  router.post("/v1/match", json, async (req: Request, res: Response) => {
    if (limited(req, 12)) {
      res.status(429).json({ error: "Too many checks in a minute. Try again shortly." });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const url = normalizeUrl(str(body.url, 400));
    const blurb = str(body.blurb, 2000);
    const email = str(body.email, 320);
    if (!url) {
      res.status(400).json({ error: "Enter your website, like yourstudio.com." });
      return;
    }
    const signals = process.env.MATCH_FETCH_DISABLED === "true" ? emptySignals(url, "Site fetch is off on this preview.") : await fetchSiteSignals(url);
    const result = scoreMatch(signals, blurb);
    const friday = await sendIntake({
      kind: "match_tool",
      email: EMAIL_RE.test(email) ? email : undefined,
      company: str(body.company, 160) || undefined,
      website: url,
      message: blurb || undefined,
      path: "/match",
      meta: {
        match_score: result.score,
        match_label: result.label,
        business_type: result.businessType,
        recommended: result.recommended.product,
        top_categories: result.topCategories.map((c) => `${c.label}:${c.strength}`).join(", "),
        site_title: signals.title.slice(0, 200) || undefined,
        site_fetched: signals.fetched,
        method: result.method,
        is_test: body.is_test === true || undefined,
      },
      utm: utmOf(body),
    });
    log("match", { host: signals.host, score: result.score, friday: friday.status });
    res.json({
      ...result,
      site: { host: signals.host, title: signals.title, description: signals.description, fetched: signals.fetched, note: signals.fetchNote ?? null, products: signals.products.slice(0, 6) },
      stored: friday.status,
    });
  });

  router.get("/v1/area/quote", (req: Request, res: Response) => {
    const cur = str(req.query.currency, 3).toLowerCase();
    const q = quoteAreaLock(str(req.query.postal, 12), Number(req.query.term ?? 3), cur === "cad" || cur === "usd" ? (cur as Currency) : undefined);
    if (!q.ok) {
      res.status(400).json(q);
      return;
    }
    res.set("Cache-Control", "no-store");
    res.json(q);
  });

  router.post("/v1/area/checkout", json, async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const gate = checkoutGate(process.env, "AREA_LOCK_ENABLED", "AREA_LOCK_LIVE");
    const built = buildAreaLockSession(body, originOf(req));
    if (!built.ok) {
      res.status(400).json({ error: built.error });
      return;
    }
    // Every attempt reaches Friday, paid or not.
    const meta = built.params.metadata as Record<string, string>;
    const friday = await sendIntake({ kind: "area_lock_interest", email: str(body.email, 320), company: meta.business, website: meta.website || undefined, path: "/advertise/local", meta: { ...meta, checkout_open: gate.open, amount: built.amountCents / 100, currency: built.currency } });
    await sendSalesAlert({
      via: alertSiteOf(req),
      event: "seat_hold",
      title: `Area placement: ${meta.business || str(body.email, 320) || "local business"}`,
      rows: [["Business", meta.business], ["Email", str(body.email, 320)], ["Website", meta.website], ["Amount", `${built.amountCents / 100} ${String(built.currency).toUpperCase()}`], ["Checkout open", String(gate.open)], ["Page", "/advertise/local"]],
      replyTo: str(body.email, 320),
      isTest: isTestIdentity({ email: str(body.email, 320), name: meta.business }),
    });
    // PREMIUM_INQUIRE_ONLY: an area placement is never paid by card. The intake above is the inquiry.
    if (isPremiumOffer("area-lock")) {
      res.status(200).json({ held: true, inquire_only: true, message: `Inquiry sent. ${PREMIUM_INQUIRY_MESSAGE} We'll confirm your area within 1 business day. No charge was made.`, stored: friday.status });
      return;
    }
    if (!gate.open || !deps.createSession) {
      res.status(200).json({ held: true, message: "Reserved by inquiry. We'll confirm your area within 1 business day. No charge today.", stored: friday.status });
      return;
    }
    try {
      const session = await deps.createSession(built.params);
      res.json({ url: session.url, livemode: session.livemode, stored: friday.status });
    } catch (err) {
      log("area checkout failed", err);
      res.status(502).json({ error: "Checkout could not open. Email randy@scalehealth.ca and we'll hold your area." });
    }
  });

  router.post("/v1/leads", json, async (req: Request, res: Response) => {
    if (limited(req, 20)) {
      res.status(429).json({ error: "Too many requests. Try again shortly." });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const kind = str(body.kind, 40) as IntakeKind;
    const email = str(body.email, 320);
    if (!LEAD_KINDS.includes(kind)) {
      res.status(400).json({ error: "Unknown form." });
      return;
    }
    if (!EMAIL_RE.test(email)) {
      res.status(400).json({ error: "Add a work email." });
      return;
    }
    const fields = (body.fields ?? {}) as Record<string, unknown>;
    const meta: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(fields).slice(0, 20)) if (/^[a-z_]{2,40}$/.test(k)) meta[k] = str(v, 500);
    // Partnerships: strict server-side validation + length limits, honeypot drop, never trusts the browser's checks.
    let partnerTrack = "";
    if (kind === PARTNERS_KIND) {
      if (str(body.company_url, 200) || str(fields["company_url"], 200)) {
        res.json({ ok: true, stored: "skipped", alert: "skipped" });
        return;
      }
      const L = PARTNER_LIMITS;
      const over = (v: unknown, n: number) => String(v ?? "").trim().length > n;
      partnerTrack = partnerTrackKey(str(meta["partner_track"], 60));
      meta["partner_track"] = partnerTrack;
      const bad =
        !PARTNER_TRACK_KEYS.includes(partnerTrack) ||
        !str(body.name, L.name) || !str(body.company, L.company) ||
        over(body.name, L.name) || over(body.company, L.company) || over(body.email, L.email) || over(body.phone, L.phone) || over(body.website, L.website) || over(body.message, L.notes) ||
        over(fields["region"], L.region) || over(fields["reach"], L.reach) ||
        (str(body.phone, L.phone) !== "" && !/^[0-9+()\-.\s]{7,40}$/.test(str(body.phone, L.phone))) ||
        // eslint-disable-next-line no-control-regex
        /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(`${body.name}${body.company}${body.message}`);
      if (bad) {
        res.status(400).json({ error: "Check your track, name, company, email and phone, then try again." });
        return;
      }
      for (const k of Object.keys(meta)) if (!["partner_track", "region", "reach", "offer"].includes(k)) delete meta[k];
    }
    // Local paper two-door edition intake (Track A anchor_sponsor / Track B specialist_contributor): strict server-side validation, consent required, QR + br_click preserved.
    let localPaperMeta: ParsedLocalPaperRequest | null = null;
    if (kind === LOCAL_PAPER_REQUEST_KIND) {
      if (str(body.company_url, 200) || str(fields["company_url"], 200) || str(body.hp, 200)) {
        res.json({ ok: true, stored: "skipped", alert: "skipped" });
        return;
      }
      const parsed = parseLocalPaperRequest(body, fields);
      if (!parsed.ok) {
        res.status(400).json({ error: parsed.error });
        return;
      }
      const lp = parsed.data;
      localPaperMeta = lp;
      for (const k of Object.keys(meta)) delete meta[k];
      meta["source"] = "local_paper_request";
      meta["track"] = lp.track;
      meta["category"] = lp.category;
      meta["preferred_format"] = lp.preferredFormat;
      meta["consent"] = "yes";
      if (lp.placementInterest) meta["placement_interest"] = lp.placementInterest;
      if (lp.preferredIssue) meta["preferred_issue"] = lp.preferredIssue;
      if (lp.specialty) meta["specialty"] = lp.specialty;
      if (lp.expertisePitch) meta["expertise_pitch"] = lp.expertisePitch;
      if (lp.monthlyInquiryCap !== null) meta["monthly_inquiry_cap"] = lp.monthlyInquiryCap;
      if (lp.qrCode) meta["qr_code"] = lp.qrCode;
      if (lp.brClick) meta["br_click"] = lp.brClick;
      if (lp.pubSlug) {
        meta["pub_slug"] = lp.pubSlug;
        meta["chapter"] = lp.pubSlug;
      }
      if (lp.pubIssue) meta["pub_issue"] = lp.pubIssue;
    }
    const resolvedCompany = localPaperMeta ? localPaperMeta.company : (str(body.company, 160) || undefined);
    const resolvedPhone = localPaperMeta?.phone || str(body.phone, 40) || undefined;
    const resolvedWebsite = localPaperMeta
      ? normalizeLocalPaperWebsite(localPaperMeta.website)
      : (normalizeUrl(str(body.website, 400)) ?? undefined);
    const resolvedMessage = localPaperMeta ? (localPaperMeta.message || undefined) : (str(body.message, 2000) || undefined);
    const leadTest = isTestLead({ email, name: str(body.name, 120), company: resolvedCompany ?? "", test: body.test });
    const intake = {
      kind,
      email,
      name: str(body.name, 120) || undefined,
      company: resolvedCompany,
      phone: resolvedPhone,
      website: resolvedWebsite,
      message: resolvedMessage,
      path: str(body.path, 200) || undefined,
      meta,
      utm: utmOf(body),
    };
    // Partnerships and local paper requests: store one row in the local leads store. Never throws.
    let storedLeadId: string | undefined;
    if (kind === PARTNERS_KIND) {
      const id = `partners:${createHash("sha256").update(`${email.toLowerCase()}|${partnerTrack}|${intake.message ?? ""}|${Date.now()}`).digest("hex").slice(0, 20)}`;
      const lead = await upsertLeadSafe({
        id, source: "partners", sourceRef: id,
        name: intake.name, company: intake.company, email: email.toLowerCase(), phone: intake.phone,
        need: [`Track: ${partnerTrackName(partnerTrack)}`, meta["region"] && `Region: ${meta["region"]}`, intake.message && `Notes: ${intake.message}`].filter(Boolean).join("\n").slice(0, 1000),
        size: typeof meta["reach"] === "string" ? meta["reach"] : undefined, pagePath: intake.path, isTest: leadTest,
        meta: { partner_track: partnerTrack, category: partnerTrack },
      } as Parameters<typeof upsertLeadSafe>[0]);
      storedLeadId = lead?.id;
    } else if (kind === LOCAL_PAPER_REQUEST_KIND && localPaperMeta) {
      const lp = localPaperMeta;
      const utm = intake.utm;
      const id = `local_paper:${createHash("sha256").update(`${email.toLowerCase()}|${lp.pubSlug}|${lp.track}|${lp.preferredFormat}|${lp.qrCode}|${Date.now()}`).digest("hex").slice(0, 20)}`;
      const lead = await upsertLeadSafe({
        id,
        source: "local_paper_request",
        sourceRef: lp.qrCode || lp.pubSlug || id,
        name: intake.name,
        company: intake.company,
        phone: intake.phone,
        email: email.toLowerCase(),
        need: [
          `Track: ${lp.track}`,
          lp.placementInterest && `Placement: ${lp.placementInterest}`,
          lp.preferredIssue && `Preferred issue: ${lp.preferredIssue}`,
          lp.specialty && `Specialty: ${lp.specialty}`,
          lp.monthlyInquiryCap !== null && `Monthly inquiry cap: ${lp.monthlyInquiryCap}`,
          `Format: ${lp.preferredFormat}`,
          `Category: ${lp.category}`,
          lp.pubSlug && `Edition: ${lp.pubSlug}${lp.pubIssue ? ` / ${lp.pubIssue}` : ""}`,
          lp.qrCode && `QR: ${lp.qrCode}`,
          intake.message && `Note: ${intake.message}`,
        ].filter(Boolean).join("\n").slice(0, 1000),
        pagePath: intake.path,
        utmSource: utm.utm_source,
        utmMedium: utm.utm_medium,
        utmCampaign: utm.utm_campaign,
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
          ...(lp.pubSlug ? { pub_slug: lp.pubSlug, chapter: lp.pubSlug } : {}),
          ...(lp.pubIssue ? { pub_issue: lp.pubIssue } : {}),
          consent_at: new Date().toISOString(),
        },
      } as Parameters<typeof upsertLeadSafe>[0]);
      storedLeadId = lead?.id;
      if (lp.qrCode || lp.brClick) {
        await recordQrRequestAttribution({
          qrCode: lp.qrCode || null,
          clickId: lp.brClick || null,
          dedupeRef: id,
          isTest: leadTest,
        }).catch(() => undefined);
      }
    }
    // Test submissions keep the [TEST] alert but never reach the CRM.
    const friday = leadTest ? { status: "skipped" as const, externalId: intakeExternalId(intake) } : await sendIntake(intake);
    log("lead", { kind, friday: friday.status });
    // Randy 9:41pm Nov 13: every request emails randy@scalehealth.ca + randy@silverbirchgrowth.com.
    const alert = await sendSalesAlert({
      via: alertSiteOf(req),
      event: "inquiry",
      title: `${kind.replace(/_/g, " ")}: ${resolvedCompany || email}`,
      rows: [
        ["Form", kind],
        ...(partnerTrack ? [["Track", partnerTrackName(partnerTrack)]] as Array<[string, string]> : []),
        ["Company", resolvedCompany ?? ""],
        ["Name", str(body.name, 120)],
        ["Email", email],
        ["Phone", resolvedPhone ?? ""],
        ["Website", resolvedWebsite ?? ""],
        ["Message", resolvedMessage ?? ""],
        ["Page", str(body.path, 200)],
        ...Object.entries(meta).map(([k, v]) => [k, String(v)] as [string, string]),
      ],
      replyTo: email,
      isTest: leadTest,
    });
    res.json({ ok: true, stored: friday.status, alert: alert.status, ...(storedLeadId ? { leadId: storedLeadId } : {}), ...(leadTest ? { alertId: alert.id ?? null } : {}) });
  });

  /**
   * Ad activation (Randy voice, Nov 21 2026 6:02 PM ET): asked when a partner is getting ads turned on, not at the
   * start of intake. Inventory estimate (ranges) + which ads can run on their hubs. One lead row per partner and role
   * (`activation:<hash>`, source activation): shown in /ads/admin (internal inventory roll-up, open-to-non-core filter)
   * and pushed to Friday with the existing lead push. Never changes public inventory figures; never turns an ad on.
   */
  router.post("/v1/activation", json, async (req: Request, res: Response) => {
    const synthetic = isSyntheticIntake(req);
    if (!synthetic && limited(req, 10)) {
      res.status(429).json({ error: "Too many requests. Try again shortly." });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (str(body.company_url, 200) || str(body.hp, 200)) {
      res.json({ ok: true, stored: "skipped" }); // honeypot: look successful, store nothing
      return;
    }
    const email = str(body.email, 320).toLowerCase();
    if (!EMAIL_RE.test(email)) {
      res.status(400).json({ error: "Add the work email you used for intake." });
      return;
    }
    const parsed = parseActivation(body);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    if (synthetic) {
      res.json({ ok: true, stored: "synthetic", alert: "synthetic", synthetic: true });
      return;
    }
    const v = parsed.v;
    const company = str(body.company, 160) || null;
    const leadTest = isTestLead({ email, name: str(body.name, 120), company: company ?? "", test: body.test });
    const id = `activation:${createHash("sha256").update(`${email}|${v.role}`).digest("hex").slice(0, 24)}`;
    const { need, size } = activationSummary(v);
    const lead = await upsertLeadSafe({
      id, source: "activation", sourceRef: id, email, company, need, size, pagePath: str(body.path, 200) || "/intake/activate", isTest: leadTest,
      meta: activationMeta(v),
    } as Parameters<typeof upsertLeadSafe>[0]);
    if (lead && !leadTest) queueFridayPush(lead.id);
    const open = ACT_OPENNESS.find((o) => o.key === v.openness)!;
    const alert = await sendSalesAlert({
      via: alertSiteOf(req),
      event: "inquiry",
      title: `Ad activation: ${company || email}${v.openness === "curated" ? "" : " (open to non-core ads)"}`,
      rows: [["Who", ACT_ROLES.find((r) => r.key === v.role)!.label], ["Company", company ?? ""], ["Email", email], ["Pages or hub screens", size.split(" · ")[0]!.replace("Pages/screens ", "")], ["Views and list", size.split(" · ").slice(1).join(" · ")], ["Ads allowed", open.label], ["Excluded", v.exclusions.join(", ") || "none"], ["Other ad data", v.other], ["Hub", v.hubSlug], ["Admin", "https://birchreserve.net/ads/admin#activation"]],
      replyTo: email,
      isTest: leadTest,
    });
    log("activation", { stored: Boolean(lead), alert: alert.status, openness: v.openness });
    if (!lead && alert.status !== "sent") {
      res.status(502).json({ error: "Couldn't save that. Email randy@scalehealth.ca and we'll add it for you." });
      return;
    }
    res.json({ ok: true, stored: lead ? "saved" : "alert_only", alert: alert.status, ...(leadTest && lead ? { leadId: lead.id } : {}) });
  });

  /**
   * GTM bot inquiry (Randy t416u, Nov 21 2026): SBG side, separate from Birch ad-buyer leads. Server-side validation,
   * honeypot, own rate limit. Tagged source=gtm_bot / business_line=SBG; alert goes to randy@silverbirchgrowth.com only.
   */
  router.post("/v1/gtm-bot-lead", json, async (req: Request, res: Response) => {
    if (limited(req, 6)) {
      res.status(429).json({ error: "Too many requests. Try again shortly." });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (str(body.company_url, 200) || str(body.hp, 200)) {
      res.json({ ok: true }); // honeypot: look successful, send nothing
      return;
    }
    const email = str(body.email, 320).toLowerCase();
    const name = str(body.name, 120);
    const company = str(body.company, 160);
    const fields = (body.fields ?? {}) as Record<string, unknown>;
    const sell = str(fields.what_they_sell, 500);
    const stage = str(fields.stage, 60);
    const pref = str(fields.bots_preference, 60);
    if (!name) { res.status(400).json({ error: "Add your name." }); return; }
    if (!company) { res.status(400).json({ error: "Add your company." }); return; }
    if (!EMAIL_RE.test(email)) { res.status(400).json({ error: "Add a work email." }); return; }
    if (!sell) { res.status(400).json({ error: "Tell us what you sell." }); return; }
    if (stage && !(GTM_BOT_STAGES as readonly string[]).includes(stage)) { res.status(400).json({ error: "Pick a stage from the list." }); return; }
    if (pref && !(GTM_BOT_PREFS as readonly string[]).includes(pref)) { res.status(400).json({ error: "Pick an option from the list." }); return; }
    const websiteRaw = str(body.website, 400);
    const website = websiteRaw ? normalizeUrl(websiteRaw) ?? undefined : undefined;
    if (websiteRaw && !website) { res.status(400).json({ error: "That website doesn't look right." }); return; }
    const leadTest = isTestLead({ email, name, company, test: body.test });
    const meta: Record<string, string> = { source: GTM_BOT_SOURCE, business_line: GTM_BOT_BUSINESS_LINE, what_they_sell: sell, ...(stage ? { stage } : {}), ...(pref ? { bots_preference: pref } : {}) };
    const intake = { kind: GTM_BOT_KIND, email, name, company, website, message: str(body.message, 2000) || undefined, path: "/gtm-bot", meta, utm: utmOf(body) };
    const friday = leadTest ? { status: "skipped" as const, externalId: intakeExternalId(intake) } : await sendIntake(intake);
    const alert = await sendSalesAlert({
      via: alertSiteOf(req),
      event: "inquiry",
      tag: "SBG GTM BOT",
      to: [...GTM_BOT_ALERT_TO],
      title: `GTM bot inquiry: ${company}`,
      rows: [["Business line", GTM_BOT_BUSINESS_LINE], ["Source", GTM_BOT_SOURCE], ["Company", company], ["Name", name], ["Email", email], ["Website", website], ["What they sell", sell], ["Stage", stage], ["Bots", pref], ["Message", str(body.message, 2000)], ["Reference", friday.externalId]],
      replyTo: email,
      isTest: leadTest,
    });
    log("gtm_bot_lead", { friday: friday.status, alert: alert.status, test: leadTest });
    res.json({ ok: true, id: friday.externalId, stored: friday.status, alert: alert.status });
  });

  /**
   * Request this category (Randy, Nov 13 2026 9:41 PM ET). Brand, category, email, notes.
   * Emails randy@scalehealth.ca + randy@silverbirchgrowth.com right away and pushes to Friday.
   * Succeeds when either the alert or Friday took it; otherwise asks the buyer to call or email.
   */
  /**
   * Call-back request (Randy, Nov 13 2026 9:52 PM ET): serious prospects and $10K+ / premium
   * inquiries from the site chat, Hear Randy voice agent or the phone agent. Emails
   * randy@scalehealth.ca + randy@silverbirchgrowth.com right away. Phone or email required.
   */
  router.post("/v1/callback-request", json, async (req: Request, res: Response) => {
    if (limited(req, 8)) {
      res.status(429).json({ ok: false, error: "Too many requests. Call (647) 931-6278." });
      return;
    }
    // Voice agent only, keyed (Randy 10:34 PM ET). Site chat alerts server-side, not via this route.
    if (!callbackKeyOk(req.headers[CALLBACK_KEY_HEADER])) {
      res.status(401).json({ ok: false, error: "Not authorized. Call (647) 931-6278." });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (str(body.company_website, 200)) {
      res.json({ ok: true });
      return;
    }
    const name = str(body.name, 120);
    const company = str(body.company, 160);
    const phone = str(body.phone, 40);
    const email = str(body.email, 320).toLowerCase();
    const bestTime = str(body.best_time ?? body.bestTime, 120);
    const interest = str(body.interest, 300);
    const budget = str(body.budget, 120);
    const notes = str(body.notes, 1500);
    const channel = str(body.channel, 40) || "site";
    const phoneOk = phone.replace(/\D/g, "").length >= 7;
    if (!phoneOk && !EMAIL_RE.test(email)) {
      res.status(400).json({ ok: false, error: "Need a phone number or an email for the call-back." });
      return;
    }
    const isTest = body.test === true || /\bTEST\b/.test(`${name} ${company} ${notes}`) || isTestIdentity({ email, name });
    const alert = await sendSalesAlert({
      via: alertSiteOf(req),
      event: "inquiry",
      title: `CALL-BACK: ${company || name || email || phone} (${channel})${budget ? ` · ${budget}` : ""}`,
      rows: [
        ["Name", name],
        ["Company", company],
        ["Phone", phone],
        ["Email", email],
        ["Best time", bestTime],
        ["Interest", interest],
        ["Budget", budget],
        ["Notes", notes],
        ["Channel", channel],
      ],
      replyTo: EMAIL_RE.test(email) ? email : undefined,
      isTest,
    });
    if (!isTest) {
      void sendIntake({ kind: "premium_inquiry", email: EMAIL_RE.test(email) ? email : undefined, name: name || undefined, company: company || undefined, phone: phone || undefined, message: [interest, budget, bestTime && `Best time: ${bestTime}`, notes].filter(Boolean).join(" | ") || undefined, path: `callback:${channel}`, meta: { channel } }).catch(() => undefined);
    }
    log("callback_request", { alert: alert.status, channel, test: isTest });
    if (alert.status !== "sent") {
      res.status(502).json({ ok: false, error: "Could not send. Please call (647) 931-6278." });
      return;
    }
    res.json({ ok: true, message: "Call-back request sent. The team will call back at the time given. Direct line: (647) 931-6278." });
  });

  router.post("/v1/category-request", json, async (req: Request, res: Response) => {
    if (limited(req, 8)) {
      res.status(429).json({ error: "Too many requests. Try again shortly, or call (647) 931-6278." });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (str(body.company_website, 200)) {
      // Honeypot: look successful, send nothing.
      res.json({ ok: true });
      return;
    }
    const brand = str(body.brand, 160);
    const email = str(body.email, 320).toLowerCase();
    const notes = str(body.notes, 1000);
    const rawCat = str(body.category, 80);
    const slugOf = (label: string) => label.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const label = MEDIA_KIT_CATEGORIES.find((c) => c === rawCat || slugOf(c) === rawCat || slugOf(c) === slugOf(rawCat))
      ?? (rawCat.toLowerCase() === "other" || rawCat.toLowerCase() === "not-sure" ? "Other / not sure" : null);
    if (!brand) {
      res.status(400).json({ error: "Add your brand name." });
      return;
    }
    if (!label) {
      res.status(400).json({ error: "Pick a category." });
      return;
    }
    if (!EMAIL_RE.test(email)) {
      res.status(400).json({ error: "Add a work email." });
      return;
    }
    const page = str(body.path, 200) || "/";
    const isTest = body.test === true || /\bTEST\b/.test(brand) || isTestIdentity({ email, name: brand });
    const [alert, friday] = await Promise.all([
      sendSalesAlert({
      via: alertSiteOf(req),
        event: "category_request",
        title: `Category request: ${brand} · ${label}`,
        rows: [
          ["Brand", brand],
          ["Category", label],
          ["Email", email],
          ["Notes", notes],
          ["Page", page],
          ["UTM", Object.values(utmOf(body)).filter(Boolean).join(" / ")],
        ],
        replyTo: email,
        isTest,
      }),
      isTest
        ? Promise.resolve({ status: "skipped" as const })
        : sendIntake({ kind: "category_request", email, company: brand, message: notes || undefined, path: page, meta: { category: label }, utm: utmOf(body) }),
    ]);
    log("category_request", { alert: alert.status, friday: friday.status, test: isTest });
    if (!isTest && (alert.status === "sent" || friday.status === "sent") && !/@(silverbirchgrowth\.com|scalehealth\.ca|birchreserve\.net|example\.(com|org))$/.test(email)) {
      void recordPulse("placement_question", label, { region: coarseRegion((h) => req.get(h)) });
    }
    if (alert.status !== "sent" && friday.status !== "sent") {
      res.status(502).json({ error: "We could not send that. Call (647) 931-6278 or email randy@scalehealth.ca." });
      return;
    }
    res.json({ ok: true, alert: alert.status, category: label });
  });


  const brandsAccessHeaders = (res: Response) => {
    res.set("Cache-Control", "no-store");
    res.set("Pragma", "no-cache");
    res.set("X-Robots-Tag", "noindex, nofollow");
  };

  const sendBrandsAccess = (res: Response, token: string) => {
    brandsAccessHeaders(res);
    res.json(buildBrandsAccessPayload(token));
  };

  router.post("/v1/advertise/brands-access", json, (req: Request, res: Response) => {
    if (limited(req, 8)) {
      brandsAccessHeaders(res);
      res.status(429).json({ error: "Too many tries in a minute. Try again shortly." });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const code = str(body.code, 80);
    if (!code) {
      brandsAccessHeaders(res);
      res.status(400).json({ error: "Enter the access code." });
      return;
    }
    if (!codeMatches(code)) {
      brandsAccessHeaders(res);
      res.status(401).json({ error: "That code didn't match." });
      return;
    }
    sendBrandsAccess(res, signBrandsAccessToken());
  });

  router.get("/v1/advertise/brands-access", (req: Request, res: Response) => {
    const header = String(req.headers.authorization ?? "");
    const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
    if (!verifyBrandsAccessToken(token)) {
      brandsAccessHeaders(res);
      res.status(401).json({ error: "Unlock this list with the access code." });
      return;
    }
    sendBrandsAccess(res, token);
  });

  return router;
}
