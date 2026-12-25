/**
 * Ad system service: serve → viewable impression → click → conversion, plus paid-order hooks and the Friday sync.
 * Every count shown anywhere comes from rows these functions write. Nothing is modelled or padded here.
 */
import type Stripe from "stripe";
import {
  AD_DEFAULTS, EXCLUSIVE_RATE_BPS, MICROS, PUBLICATION_CLICK_WINDOW_DAYS,
  adsServingEnabled, findSlot, isBotUa, isNonHubSlot, isPublicationCampaign, isPublicationSlotKey,
  type AdSlot,
} from "./config";
import { canSpend, eventCostMicros, landingUrl, pickAd, type Campaign } from "./engine";
import { hashRef, pixelId, randomId, sign, verify, visitorHash } from "./auth";
import * as store from "./store";
import { afterOrderCampaign } from "./promo";
import { isTestIdentity } from "../testTraffic";
import { buyStore } from "../buyFlow";
import { fitsPlacement, findFormat, matchFormat } from "./creativeSpec";

export type ServeInput = { slot: string; formats?: string[] | null; vid?: string | null; test?: boolean; ua?: string; dnt?: boolean; origin: string; now?: number };
export type ServeResult =
  | { fill: false; reason: string }
  | { fill: true; id: string; slot: string; campaign: string; brand: string; creative: ServedCreative; click: string; view: string; label: string; test: boolean };

export type ServedCreative = {
  src: string; width: number; height: number; alt: string;
  /** Additive fields (embed v2). Older embeds read only src/width/height/alt and render the original image. */
  kind: "image" | "video"; mime: string; format: string | null; ratio: string | null;
  sources: Array<{ src: string; type: string; width: number }>; poster: string | null; headline: string | null; cta: string | null; durationMs: number | null;
};

type ServeClaims = { c: string; r: string; s: string; t: number; v: string | null; i: string; q: number };

let cache: { at: number; rows: Awaited<ReturnType<typeof store.servableCandidates>> } | null = null;
const CACHE_MS = 10_000;
export function resetServeCacheForTests(): void {
  cache = null;
}
async function candidates(now: number) {
  if (cache && now - cache.at < CACHE_MS) return cache.rows;
  const rows = await store.servableCandidates(new Date(now));
  cache = { at: now, rows };
  return rows;
}

export async function serve(input: ServeInput): Promise<ServeResult> {
  const now = input.now ?? Date.now();
  if (!adsServingEnabled()) return { fill: false, reason: "paused" };
  await store.db(); // loads hubs onboarded on contract into the slot list
  const slot = findSlot(input.slot);
  if (!slot) return { fill: false, reason: "unknown_slot" };
  if (!slot.live) return { fill: false, reason: "slot_not_live" };
  if (isBotUa(input.ua)) return { fill: false, reason: "filtered" };
  // Hub guard (Randy Nov 21 2026 3:42/3:43 PM): no ads on a hub unless Randy or Jon enabled that hub (default OFF).
  // Non-hub slots (marketing and explicit opt-in publication slots) bypass the hub switch; QA test hubs carry test campaigns only.
  if (!isNonHubSlot(slot) && !slot.test && !(await store.hubServingEnabled(slot.hub))) return { fill: false, reason: "hub_not_enabled" };
  const vidHash = !input.dnt && input.vid ? visitorHash(input.vid, now) : null;
  const rows = await candidates(now);
  const ids = rows.map((r) => r.campaign.id);
  const views = vidHash ? await store.viewsTodayFor(vidHash, ids) : new Map<string, number>();
  // Hub drop-in: a slot that declares its formats (data-br-format) only takes creatives made for them.
  const only = input.formats?.length ? new Set(input.formats) : null;
  const scoped = only ? rows.map((r) => ({ ...r, creativeIds: r.creativeIds.filter((_, k) => only.has(r.creativeFormats?.[k] ?? "")) })) : rows;
  const picked = pickAd(slot, scoped.map((r) => ({ ...r, viewsToday: views.get(r.campaign.id) ?? 0 })), now, { test: Boolean(input.test) });
  if (!picked) return { fill: false, reason: "no_eligible_campaign" };
  // Prefer an approved creative made for this placement's shape; otherwise the picked one (the embed renders any shape uncropped).
  const approved = await store.listCreatives({ campaignId: picked.campaign.id, status: "approved" });
  const fitting = approved.filter((c) => c.format && (only ? only.has(c.format) : fitsPlacement(c.format, slot.placement)));
  const creative = fitting.length ? fitting[Math.floor(Math.random() * fitting.length)]! : approved.find((c) => c.id === picked.creativeId);
  if (!creative) return { fill: false, reason: "no_creative" };
  const variants = await store.listVariants([creative.id]);
  const i = randomId(12);
  const token = sign("s", { c: picked.campaign.id, r: creative.id, s: slot.key, t: now, v: vidHash, i, q: picked.campaign.isTest ? 1 : 0 } satisfies ServeClaims, AD_DEFAULTS.tokenTtlMs, now);
  await store.insertEvent({ kind: "serve", campaignId: picked.campaign.id, creativeId: creative.id, slotKey: slot.key, eligibility: picked.eligibility, isTest: picked.campaign.isTest, at: new Date(now) });
  const o = input.origin.replace(/\/+$/, "");
  return {
    fill: true,
    id: i,
    slot: slot.key,
    campaign: picked.campaign.id.slice(0, 8),
    brand: picked.campaign.brand,
    creative: {
      src: `${o}/v1/ads/cr/${creative.id}`, width: creative.width, height: creative.height, alt: creative.alt || `${picked.campaign.brand} (sponsored)`,
      kind: creative.kind ?? "image", mime: creative.mime, format: creative.format ?? null, ratio: findFormat(creative.format)?.ratio ?? null,
      sources: variants.filter((v) => v.role !== "poster").map((v) => ({ src: `${o}/v1/ads/crv/${v.id}`, type: v.mime, width: v.width })),
      poster: (() => { const p = variants.find((v) => v.role === "poster"); return p ? `${o}/v1/ads/crv/${p.id}` : null; })(),
      headline: creative.headline ?? null, cta: creative.cta ?? null, durationMs: creative.durationMs ?? null,
    },
    click: `${o}/v1/ads/c?t=${encodeURIComponent(token)}`,
    view: `${o}/v1/ads/v?t=${encodeURIComponent(token)}`,
    label: "Sponsored",
    test: picked.campaign.isTest,
  };
}

export type BeaconResult = { counted: boolean; billed: boolean; reason?: string };

/** Viewable impression beacon (50% in view for 1s, measured by the embed). Counted once per served ad. */
export async function recordView(token: unknown, ua: string | undefined, now = Date.now()): Promise<BeaconResult> {
  const t = verify<ServeClaims>("s", token, now);
  if (!t) return { counted: false, billed: false, reason: "bad_token" };
  if (isBotUa(ua)) return { counted: false, billed: false, reason: "filtered" };
  if (now - t.t < 900) return { counted: false, billed: false, reason: "too_fast" }; // cannot be 1s in view yet
  const c = await store.getCampaign(t.c);
  const slot = findSlot(t.s);
  if (!c || !slot) return { counted: false, billed: false, reason: "unknown" };
  const id = await store.insertEvent({ kind: "view", campaignId: c.id, creativeId: t.r, slotKey: slot.key, vidHash: t.v, dedupeKey: `v:${t.i}`, isTest: c.isTest, at: new Date(now) });
  if (id === null) return { counted: false, billed: false, reason: "duplicate" };
  return { counted: true, billed: await bill(id, c, slot, "view", now) };
}

async function bill(eventId: number, c: Campaign, slot: AdSlot, kind: "view" | "click", now: number): Promise<boolean> {
  const cost = eventCostMicros(c, slot, kind);
  if (cost <= 0 || !canSpend(c, cost, now)) return false;
  const ok = await store.chargeEvent(eventId, c, slot.key, cost, new Date(now));
  if (ok) cache = null;
  return ok;
}

/** Click redirect. Counts a click once per served ad, bills CPC campaigns, returns the tagged landing URL. */
export async function recordClick(token: unknown, ua: string | undefined, now = Date.now()): Promise<{ location: string } & BeaconResult> {
  const t = verify<ServeClaims>("s", token, now - 0) ?? verify<ServeClaims>("s", token, now - 23 * 3600_000);
  if (!t) return { location: "https://birchreserve.net/", counted: false, billed: false, reason: "bad_token" };
  const c = await store.getCampaign(t.c);
  const slot = findSlot(t.s);
  if (!c || !slot) return { location: "https://birchreserve.net/", counted: false, billed: false, reason: "unknown" };
  const clickId = t.i;
  const location = landingUrl(c.clickUrl || slot.hubUrl, { campaignId: c.id, slot, clickId, brand: c.brand });
  const fresh = now - t.t <= AD_DEFAULTS.tokenTtlMs;
  if (!fresh) return { location, counted: false, billed: false, reason: "expired" };
  if (isBotUa(ua)) return { location, counted: false, billed: false, reason: "filtered" };
  if (now - t.t < AD_DEFAULTS.minClickMs) return { location, counted: false, billed: false, reason: "too_fast" };
  const id = await store.insertEvent({ kind: "click", campaignId: c.id, creativeId: t.r, slotKey: slot.key, vidHash: t.v, dedupeKey: `c:${t.i}`, clickId, isTest: c.isTest, at: new Date(now) });
  if (id === null) return { location, counted: false, billed: false, reason: "duplicate" };
  return { location, counted: true, billed: await bill(id, c, slot, "click", now) };
}

export type QrScanResult = {
  location: string;
  counted: boolean;
  clickId?: string;
  reason?: "unknown_or_inactive" | "filtered" | "bad_destination";
};

/** Fallback reader edition URL when a print QR code is unknown or inactive (never 404). */
export function fallbackReaderEditionUrl(origin: string): string {
  const configured = (process.env.EDITIONS_FALLBACK_URL ?? "").trim();
  const base = origin.replace(/\/+$/, "");
  if (configured) {
    try {
      const u = new URL(configured, `${base}/`);
      if (u.protocol === "https:" || u.protocol === "http:") return u.toString();
    } catch { /* fall through to default edition path */ }
  }
  const slug = (process.env.EDITIONS_DEFAULT_SLUG ?? "rosedale").trim().toLowerCase().replace(/[^a-z0-9-]/g, "") || "rosedale";
  const issue = (process.env.EDITIONS_DEFAULT_ISSUE ?? "01").trim().toLowerCase().replace(/[^a-z0-9-]/g, "") || "01";
  return `${base}/editions/${encodeURIComponent(slug)}/${encodeURIComponent(issue)}`;
}

/**
 * Append print QR attribution parameters to a destination URL while preserving any existing query
 * parameters and fragment. Accepts absolute http(s) URLs or site-relative paths.
 */
export function buildQrDestinationUrl(
  destinationUrl: string,
  opts: { origin: string; clickId?: string | null; utmCampaign: string; qrCode?: string | null },
): string | null {
  try {
    const base = opts.origin.replace(/\/+$/, "") || "https://birchreserve.net";
    const u = new URL(destinationUrl, `${base}/`);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (opts.clickId) u.searchParams.set("br_click", opts.clickId);
    if (!u.searchParams.has("utm_source")) u.searchParams.set("utm_source", "local_paper");
    if (!u.searchParams.has("utm_medium")) u.searchParams.set("utm_medium", "print_qr");
    if (opts.utmCampaign && !u.searchParams.has("utm_campaign")) u.searchParams.set("utm_campaign", opts.utmCampaign);
    // Preserve code for internal edition / thebirch pages so forms and analytics can read ?qr= when not already present.
    const isBirchOrigin =
      u.origin === new URL(`${base}/`).origin ||
      u.hostname === "birchreserve.net" ||
      u.hostname === "www.birchreserve.net";
    if (
      opts.qrCode &&
      isBirchOrigin &&
      (u.pathname.startsWith("/editions/") || u.pathname.startsWith("/thebirch")) &&
      !u.searchParams.has("qr")
    ) {
      u.searchParams.set("qr", opts.qrCode);
    }
    return u.toString();
  } catch {
    return null;
  }
}

export type PublicationEventInput = {
  slot: string;
  kind: "view" | "click";
  nonce: string;
  brand?: string | null;
  vid?: string | null;
  dnt?: boolean;
  test?: boolean;
  ua?: string;
  now?: number;
};

/**
 * Record a digital viewable impression or outbound click on an opt-in editorial publication slot
 * (e.g. `pub-rosedale-01.p06`). Strictly restricted to `pub-*` slot keys — never touches Scale hubs.
 * Distinct from print QR scans (`kind = 'qr_scan'`, `qr_code IS NOT NULL`) via `kind IN ('view','click')`,
 * `qr_code = NULL`, and `attributed_via = 'pub_digital'`. Never bills automatically.
 */
export async function recordPublicationEvent(input: PublicationEventInput): Promise<BeaconResult> {
  const now = input.now ?? Date.now();
  if (!adsServingEnabled()) return { counted: false, billed: false, reason: "paused" };
  if (!isPublicationSlotKey(input.slot)) return { counted: false, billed: false, reason: "invalid_slot" };
  if (input.kind !== "view" && input.kind !== "click") return { counted: false, billed: false, reason: "invalid_kind" };
  if (!/^[A-Za-z0-9_-]{8,48}$/.test(input.nonce)) return { counted: false, billed: false, reason: "invalid_nonce" };
  if (isBotUa(input.ua)) return { counted: false, billed: false, reason: "filtered" };
  const vidHash = !input.dnt && input.vid ? visitorHash(input.vid, now) : null;
  const campaignId = await store.findCampaignIdForSlot(input.slot);
  const dedupeKey = `pub${input.kind === "view" ? "v" : "c"}:${input.slot}:${input.nonce}`;
  const id = await store.insertEvent({
    kind: input.kind,
    campaignId,
    slotKey: input.slot,
    vidHash,
    dedupeKey,
    clickId: input.kind === "click" ? input.nonce : null,
    qrCode: null,
    attributedVia: "pub_digital",
    isTest: Boolean(input.test),
    at: new Date(now),
  });
  if (id === null) return { counted: false, billed: false, reason: "duplicate" };
  return { counted: true, billed: false };
}

/**
 * Permanent print QR redirect.
 * - Never expires (no 1-hour token TTL) and has no 400ms minClickMs gate.
 * - Bots still receive a 302 redirect, without writing an ad_events row.
 * - Unknown or inactive codes 302 to the reader edition (never 404).
 */
export async function recordQrScan(code: string, ua: string | undefined, origin: string, now = Date.now()): Promise<QrScanResult> {
  const link = await store.getQrLink(code);
  if (!link || !link.active) {
    return { location: fallbackReaderEditionUrl(origin), counted: false, reason: "unknown_or_inactive" };
  }
  const bot = isBotUa(ua);
  const clickId = bot ? null : randomId(16);
  const location = buildQrDestinationUrl(link.destinationUrl, {
    origin,
    clickId,
    utmCampaign: link.utmCampaign,
    qrCode: link.code,
  });
  if (!location) {
    return { location: fallbackReaderEditionUrl(origin), counted: false, reason: "bad_destination" };
  }
  if (bot || !clickId) {
    return { location, counted: false, reason: "filtered" };
  }
  const campaign = link.campaignId ? await store.getCampaign(link.campaignId) : null;
  await store.insertEvent({
    kind: "qr_scan",
    campaignId: campaign?.id ?? link.campaignId,
    creativeId: link.creativeId,
    slotKey: link.slotKey,
    dedupeKey: `qr:${clickId}`,
    clickId,
    qrCode: link.code,
    attributedVia: link.kind,
    isTest: link.isTest || Boolean(campaign?.isTest),
    at: new Date(now),
  });
  return { location, counted: true, clickId };
}

/** Attribute a submitted local-paper request / edition signup back to its QR code and/or br_click scan. */
export async function recordQrRequestAttribution(input: {
  qrCode?: string | null;
  clickId?: string | null;
  dedupeRef?: string | null;
  isTest?: boolean;
  now?: number;
}): Promise<{ recorded: boolean; qrCode?: string | null; campaignId?: string | null }> {
  const now = input.now ?? Date.now();
  const rawClick = (input.clickId ?? "").trim();
  const rawCode = (input.qrCode ?? "").trim().toLowerCase();
  if (!rawClick && !rawCode) return { recorded: false };

  let scan = rawClick ? await store.findQrScanByClickId(rawClick) : null;
  // Enforce the 30-day publication attribution window on br_click lookups.
  if (scan && now - scan.at.getTime() > PUBLICATION_CLICK_WINDOW_DAYS * 864e5) scan = null;

  const code = scan?.qrCode ?? (rawCode || null);
  const link = code ? await store.getQrLink(code) : null;
  if (!scan && !link) return { recorded: false };

  const campaignId = scan?.campaignId ?? link?.campaignId ?? null;
  const slotKey = scan?.slotKey ?? link?.slotKey ?? null;
  const creativeId = link?.creativeId ?? null;
  const dedupeKey = input.dedupeRef
    ? `qreq:${code ?? "none"}:${hashRef(input.dedupeRef)}`
    : `qreq:${code ?? "none"}:${rawClick || randomId(10)}:${Math.floor(now / 60_000)}`;

  const id = await store.insertEvent({
    kind: "qr_request",
    campaignId,
    creativeId,
    slotKey,
    dedupeKey,
    clickId: scan ? rawClick : null,
    qrCode: code,
    attributedVia: scan ? "qr_click" : "qr_code",
    isTest: Boolean(input.isTest || scan?.isTest || link?.isTest),
    at: new Date(now),
  });
  return { recorded: id !== null, qrCode: code, campaignId };
}

export type ConversionInput = {
  source: "pixel" | "postback";
  pixel?: string | null; // pixel tag id (pixel source)
  accountEmail?: string | null; // resolved from the postback key (postback source)
  clickId?: string | null;
  viewIds?: string[];
  value?: number | null; // major units
  currency?: string | null;
  orderId?: string | null;
  now?: number;
};

/** Attribute a conversion to the last click or print QR scan (click window) or, on same-origin hub carts, the last viewable impression (view window). */
export async function recordConversion(input: ConversionInput): Promise<{ attributed: boolean; via?: "click" | "view"; duplicate?: boolean; reason?: string }> {
  const now = input.now ?? Date.now();
  const owns = (c: Campaign) => (input.source === "pixel" ? input.pixel === pixelId(c.accountEmail) : input.accountEmail === c.accountEmail);
  let hit: { campaign: Campaign; via: "click" | "view"; slotKey: string | null; qrCode: string | null; clickId: string | null } | null = null;
  if (input.clickId) {
    const click = await store.findClick(input.clickId);
    if (click) {
      const c = await store.getCampaign(click.campaignId);
      if (c && owns(c)) {
        const isPub = click.kind === "qr_scan" || isPublicationCampaign(c) || isPublicationSlotKey(click.slotKey);
        const windowDays = isPub ? Math.max(c.clickWindowDays, PUBLICATION_CLICK_WINDOW_DAYS) : c.clickWindowDays;
        if (now - click.at.getTime() <= windowDays * 864e5) {
          hit = { campaign: c, via: "click", slotKey: click.slotKey, qrCode: click.qrCode, clickId: input.clickId };
        }
      }
    }
  }
  if (!hit && input.viewIds?.length) {
    const keys = input.viewIds.filter((v) => /^[A-Za-z0-9_-]{10,40}$/.test(v)).slice(0, 20).map((v) => `v:${v}`);
    for (const v of await store.findViews(keys)) {
      const c = await store.getCampaign(v.campaignId);
      if (c && owns(c) && now - v.at.getTime() <= c.viewWindowDays * 864e5) {
        hit = { campaign: c, via: "view", slotKey: v.slotKey, qrCode: null, clickId: null };
        break;
      }
    }
  }
  if (!hit) return { attributed: false, reason: "no_matching_click_or_view" };
  const value = typeof input.value === "number" && Number.isFinite(input.value) && input.value >= 0 && input.value < 1e7 ? Math.round(input.value * MICROS) : null;
  const order = input.orderId ? hashRef(String(input.orderId).slice(0, 200)) : null;
  const dedupe = order ? `conv:${hit.campaign.id}:${order}` : `conv:${hit.campaign.id}:${input.clickId ?? input.viewIds?.[0]}:${Math.floor(now / 60_000)}`;
  const id = await store.insertEvent({
    kind: "conv", campaignId: hit.campaign.id, slotKey: hit.slotKey, dedupeKey: dedupe, clickId: hit.clickId, qrCode: hit.qrCode, valueMicros: value,
    currency: input.currency && /^[a-z]{3}$/i.test(input.currency) ? input.currency.toLowerCase() : null, attributedVia: hit.via, isTest: hit.campaign.isTest, at: new Date(now),
  });
  return id === null ? { attributed: true, via: hit.via, duplicate: true } : { attributed: true, via: hit.via };
}

/* --------------------------------------------------------------------------------------------- paid orders → draft campaigns */
const clean = (v: unknown, n = 160) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, n);

/**
 * A paid Stripe checkout opens a DRAFT campaign holding the media credit. Nothing serves until an admin approves a
 * creative, sets the flight and activates it (insertion order before flight). Idempotent per Checkout Session.
 * Never throws, so the Stripe webhook always gets its 2xx.
 */
export async function draftCampaignFromCheckoutSafe(session: Stripe.Checkout.Session, opts: { isTest?: boolean } = {}): Promise<"created" | "exists" | "ignored" | "error"> {
  try {
    if (session.payment_status !== "paid") return "ignored";
    const email = (session.customer_details?.email || session.customer_email || "").trim().toLowerCase();
    if (!email) return "ignored";
    const md = session.metadata ?? {};
    const currency = session.currency === "cad" ? "cad" : "usd";
    const isTest = opts.isTest ?? (!session.livemode || isTestIdentity({ email, name: md.brand ?? null }));
    let budgetCents = session.amount_total ?? 0;
    let orderKind = "paid checkout";
    let exclusive = false;
    let mult = 10_000;
    let notes: string | null = null;
    if (md.kind === "sponsorship_credit") {
      budgetCents = Number(md.credit_cents) || budgetCents;
      orderKind = `sponsor pack ${md.tier ?? ""}`.trim();
    } else if (md.kind === "exclusive_reserve") {
      orderKind = "starter placement";
      exclusive = true;
      mult = EXCLUSIVE_RATE_BPS;
      notes = "Reserve deposit. The full package budget is set when the insertion order is signed.";
    } else if (md.sku === "hold-190" || md.offer === "hold-190") {
      orderKind = "7-day look ($190)";
    } else if (md.sku === "reserve-490" || md.offer === "reserve-490" || md.reservationId) {
      orderKind = `reserve ${md.sku ?? "490"}`;
    }
    if (budgetCents <= 0) return "ignored";
    const r = await store.createCampaign({
      accountEmail: email, brand: clean(md.brand || session.customer_details?.name || email.split("@")[1] || "Brand"), category: clean(md.category, 80) || null,
      orderRef: session.id, orderKind, currency, budgetMicros: budgetCents * 10_000, exclusive, rateMultiplierBps: mult, isTest, notes, actor: "stripe-webhook",
      // Scale-mirror checkouts carry sold_by=scale (promoContext.ts): Scale Health direct. Admin can still change "Sold by" per campaign.
      seller: md.sold_by === "scale" ? "scale" : "birch",
    });
    if (r.created && md.reservationId && (md.sku === "hold-190" || md.sku === "reserve-490" || md.sku === "reserve-899")) {
      try {
        await linkBuyOrder(r.campaign, session, md.sku);
      } catch (err) {
        await store.audit("stripe-webhook", "buy.link_error", session.id, err instanceof Error ? err.message : String(err));
      }
    }
    try {
      await afterOrderCampaign(session, { id: r.campaign.id, currency: r.campaign.currency, brand: r.campaign.brand, orderKind: r.campaign.orderKind }, isTest);
    } catch (err) {
      await store.audit("stripe-webhook", "promo.error", session.id, err instanceof Error ? err.message : String(err));
    }
    return r.created ? "created" : "exists";
  } catch {
    return "error";
  }
}

/** /buy format → ad placement (the member's home screen is the logged-in dashboard). */
export const BUY_FORMAT_PLACEMENT: Record<string, Campaign["primaryPlacement"]> = {
  member_hub: "dashboard", recovery_plan: "dashboard", scheduled_service: "services", post_checkout: "post_purchase",
};

/**
 * Paid /buy checkout → the buyer's /buy order (same email + plan, latest one created before the session):
 * brand = the company they typed, placement = their chosen format, and the ad they uploaded goes to the
 * approval queue as PENDING (same source key as the admin "Send to approval queue", so never doubled).
 * Nothing is approved or activated here.
 */
export async function linkBuyOrder(c: Campaign, session: Stripe.Checkout.Session, sku: string): Promise<string | null> {
  const before = (session.created ?? Math.floor(Date.now() / 1000)) * 1000 + 60_000;
  const order = (await buyStore().listOrders(200))
    .filter((o) => o.email.toLowerCase() === c.accountEmail && o.plan === sku && new Date(o.createdAt).getTime() <= before)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];
  if (!order) return null;
  const placement = BUY_FORMAT_PLACEMENT[order.format];
  await store.updateCampaign(c.id, { ...(order.company ? { brand: order.company.slice(0, 160) } : {}), ...(placement ? { primaryPlacement: placement } : {}), ...(!c.clickUrl && /^https:\/\//.test(order.website ?? "") ? { clickUrl: order.website.slice(0, 500) } : {}) }, "stripe-webhook");
  if (order.creativeId && !(await store.listCreatives({ campaignId: c.id })).some((x) => x.sourceRef === `buy:${order.id}`)) {
    const cr = await buyStore().getCreative(order.creativeId);
    if (cr) await store.addCreative({ campaignId: c.id, mime: cr.mime, width: cr.width, height: cr.height, data: cr.data, alt: `${order.company || c.brand} ad`, uploadedBy: `${c.accountEmail} (from /buy)`, status: "pending", sourceRef: `buy:${order.id}`, kind: "image", format: matchFormat("image", cr.width, cr.height)?.key ?? null });
  }
  await store.audit("stripe-webhook", "buy.linked", c.id, `order ${order.id} · ${order.format} · creative ${order.creativeId ?? "none"}`);
  return order.id;
}

export { pixelId };
