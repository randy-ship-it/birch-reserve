/**
 * Permanent print QR redirect + 30-day publication attribution + non-hub publication slots
 * + isolated draft-gated request-only edition routes.
 * Runs fully offline against PGlite + MemoryLeadStore + an ephemeral Express HTTP server.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import express from "express";
import { PGlite } from "@electric-sql/pglite";
import { AD_DEFAULTS, PUBLICATION_CLICK_WINDOW_DAYS, findSlot } from "../src/lib/adserver/config";
import { eligibility } from "../src/lib/adserver/engine";
import * as store from "../src/lib/adserver/store";
import { recordConversion, recordQrScan, recordView, resetServeCacheForTests, serve } from "../src/lib/adserver/service";
import { pixelId } from "../src/lib/adserver/auth";
import { qrLinkPng, qrLinkSvg, qrRedirectUrl } from "../src/lib/adserver/qr";
import { FORMATS } from "../src/lib/adserver/creativeSpec";
import { dashboardPage } from "../src/lib/adserver/accountPage";
import { EDITION_SIGNUP_PURPOSE, normalizeCanadianPostalCode } from "../src/lib/editions";
import adserverRouter from "../src/routes/adserver";
import editionsRouter from "../src/routes/editions";
import { createOverhaulRouter } from "../src/routes/overhaul";
import { MemoryLeadStore, setLeadStoreForTests } from "../src/lib/leads";
import { PUBLIC_SITEMAP_PATHS } from "../src/lib/publicSeo";

const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const BOT_UA = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
const DAY = 864e5;
const HOUR = 3600_000;
const T0 = Date.UTC(2026, 11, 24, 15, 0, 0);

const VALID_FORMATS = new Set<string>(FORMATS.map((f) => f.key));

// 1200x628 minimal valid PNG header for approved creative tests (landscape format)
function fakePng(width: number, height: number): Buffer {
  const buf = Buffer.alloc(32);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write("IHDR", 12, "ascii");
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

async function freshDb(): Promise<PGlite> {
  const pg = new PGlite();
  store.setAdPoolForTests(pg as unknown as Parameters<typeof store.setAdPoolForTests>[0]);
  resetServeCacheForTests();
  await store.db();
  return pg;
}

async function withServer(fn: (baseUrl: string, leads: MemoryLeadStore) => Promise<void>): Promise<void> {
  const leads = new MemoryLeadStore();
  setLeadStoreForTests(leads);
  const app = express();
  app.use(createOverhaulRouter());
  app.use(adserverRouter);
  app.use(editionsRouter);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await fn(baseUrl, leads);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const VERIFIED_EXPERT_URLS = new Set([
  "https://globalnews.ca/news/3194081/sex-expert-dr-jess-guest-hosts-global-news-morning-dishes-out-words-of-wisdom/",
  "https://globalnews.ca/news/7693635/reignite-sex-life-relationships/",
  "https://www.sexwithdrjess.com/",
  "https://www.npr.org/transcripts/301825600",
  "https://www.youtube.com/watch?v=sa0RUmGTCYY",
  "https://www.ted.com/talks/esther_perel_the_secret_to_desire_in_a_long_term_relationship",
  "https://news.ubc.ca/2022/10/ubc-professors-new-workbook-offers-tools-for-a-better-sex-life/",
  "https://www.cbc.ca/news/canada/british-columbia/better-sex-through-mindfulness-workbook-1.6656893",
  "https://www.ontariosextherapy.ca/morag-yule",
  "https://www.youtube.com/watch?v=y2gR-awQmYU",
  "https://www.psychologytoday.com/us/blog/standard-deviations/201807/fantasy-island-research-probes-the-science-sexual-desire",
  "https://www.psychologytoday.com/ca/blog/all-about-sex/202504/most-americans-wish-they-had-more-sex",
]);

function assertMountedEditionHygiene(html: string, label: string): void {
  // Strip <style> and <script> before checking visible copy
  const visible = html.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, " ");

  // Zero prices, rate cards, checkout, /buy, or /v1/ads/c links
  assert.doesNotMatch(html, /\$/i, `${label}: must contain zero dollar signs`);
  assert.doesNotMatch(visible, /\b(?:190|490|133|344)\b/i, `${label}: must contain zero rate-card prices in visible copy`);
  assert.doesNotMatch(html, /rate card|starting at|checkout|add to cart|\/buy\b/i, `${label}: must contain zero checkout/rate-card copy`);
  assert.doesNotMatch(html, /\/v1\/ads\/c\b/i, `${label}: must contain zero /v1/ads/c links`);
  assert.doesNotMatch(html, /scale\s*health|scalehealth/i, `${label}: must contain zero Scale Health mentions`);

  // Zero em/en dashes, draft Page Notes UI, house-ad labels, or stale preview-edition / not-for-distribution copy
  assert.doesNotMatch(html, /—|–|&mdash;|&ndash;|page notes|pn-btn|page-notes/i, `${label}: must contain zero em/en dashes or Page Notes UI`);
  assert.doesNotMatch(html, /house[\s_-]*ad|house partner|our brand/i, `${label}: must contain zero "house ad", "house partner", or "Our brand"`);
  assert.doesNotMatch(html, /not for distribution|preview edition/i, `${label}: must contain zero "not for distribution" or "preview edition"`);
  assert.doesNotMatch(visible, /quiet\s*intel|hi there|four good addresses|winter citrus,\s*fennel|ai-generated/i, `${label}: must contain zero retired copy`);

  assert.doesNotMatch(visible, /\bexclusive\b/i, `${label}: must contain zero "exclusive"`);
  assert.doesNotMatch(visible, /\balign\b/i, `${label}: must contain zero "Align"`);
  assert.doesNotMatch(visible, /\bchi\b/i, `${label}: must contain zero "CHI"`);
  assert.doesNotMatch(visible, /\bclairvoyant\b|\bmedvibe\b/i, `${label}: must contain zero forbidden internal names`);
  assert.doesNotMatch(visible, /\bmullet\b/i, `${label}: must contain zero "Mullet"`);
  assert.doesNotMatch(visible, /\bgordon\b|\bullman\b|\brandy\b|\bfounder\b/i, `${label}: must contain zero banned personal names/titles`);
  assert.match(visible, /Published by\s+BirchReserve\.Net/, `${label}: must credit Published by BirchReserve.Net`);
  assert.match(html, /<meta name="description" content="[^"]{40,}">/, `${label}: must include a natural meta description`);
  assert.match(html, /<link rel="canonical" href="https:\/\/birchreserve\.net\/[^"]+">/, `${label}: must include canonical link`);
  assert.match(html, /<meta property="og:title" content="[^"]+">/, `${label}: must include og:title`);
  assert.match(html, /<meta property="og:description" content="[^"]+">/, `${label}: must include og:description`);
  assert.match(html, /<meta property="og:image" content="https:\/\/birchreserve\.net\/editions\/rosedale\/01\/assets\/img\/og-(?:edition|survey)\.png">/, `${label}: must include absolute og:image`);
  assert.match(html, /<meta property="og:url" content="https:\/\/birchreserve\.net\/[^"]+">/, `${label}: must include og:url`);
  assert.match(html, /<meta property="og:type" content="(?:website|article)">/, `${label}: must include og:type`);
  assert.match(html, /<meta name="twitter:card" content="summary_large_image">/, `${label}: must include twitter:card`);
  assert.match(html, /<meta name="twitter:title" content="[^"]+">/, `${label}: must include twitter:title`);
  assert.match(html, /<meta name="twitter:description" content="[^"]+">/, `${label}: must include twitter:description`);
  assert.match(html, /<meta name="twitter:image" content="https:\/\/birchreserve\.net\/editions\/rosedale\/01\/assets\/img\/og-(?:edition|survey)\.png">/, `${label}: must include twitter:image`);
  assert.ok(html.includes('<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">'), `${label}: must link /apple-touch-icon.png`);
  assert.ok(html.includes('<link rel="icon" href="/favicon.ico" sizes="any">'), `${label}: must link /favicon.ico`);
  assert.ok(
    html.includes('<span class="draft">Issue 01 · Digital edition</span>'),
    `${label}: footer pill must read Issue 01 · Digital edition`,
  );
  assert.ok(
    html.includes('<div class="wrap finq" aria-label="Work With Us">') &&
      html.includes('<div class="finq-k"><span class="dot em"></span>Work With Us</div>') &&
      html.includes('<a class="finq-sec" href="/editions/rosedale/request">Local partner request</a>'),
    `${label}: must include styled .finq Work With Us footer band`,
  );

  // Allowed links: /editions/*, #anchors, colophon Birch Reserve / agencies links, Calm Joints sponsored link, and explicit editorial local studio URLs (never /buy)
  const hrefs = [...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/gi)].map((m) => m[1]!);
  assert.ok(hrefs.includes("https://birchreserve.net"), `${label}: must include https://birchreserve.net footer link`);
  assert.ok(hrefs.includes("https://birchreserve.net/agencies"), `${label}: must keep agencies link intact`);
  assert.ok(hrefs.includes("/editions/rosedale/request"), `${label}: must link local partner requests to /editions/rosedale/request`);
  for (const href of hrefs) {
    assert.notEqual(href, "/", `${label}: must not link to relative root /`);
    assert.ok(
      href.startsWith("/editions/") ||
        href.startsWith("#") ||
        href === "/agencies" ||
        href === "https://birchreserve.net" ||
        href === "https://birchreserve.net/agencies" ||
        href === "https://calmjoints.org/?utm_source=thebirch&amp;utm_medium=edition&amp;utm_campaign=rosedale-01" ||
        href === "https://calmjoints.org/?utm_source=thebirch&amp;utm_medium=survey&amp;utm_campaign=rosedale-01" ||
        href === "https://stretchwell.ca" ||
        href === "https://www.imprintpilates.com" ||
        VERIFIED_EXPERT_URLS.has(href),
      `${label}: unexpected link "${href}"`,
    );
  }
}

function assertEditionIsolationAndHygiene(html: string, label: string): void {
  // Check raw HTML for links, prices, and /v1/ads/c
  assert.doesNotMatch(html, /\$|190|490|133|344/i, `${label}: must contain zero prices`);
  assert.doesNotMatch(html, /rate card|starting at|checkout|add to cart|\/buy\b/i, `${label}: must contain zero checkout/rate-card copy`);
  assert.doesNotMatch(html, /\/v1\/ads\/c\b/i, `${label}: must contain zero /v1/ads/c links`);

  // Strip <style> and <script> before checking visible copy for CSS keywords like align-items
  const visible = html.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, " ");

  // Strict public copy hygiene
  assert.doesNotMatch(visible, /\bexclusive\b/i, `${label}: must contain zero "exclusive"`);
  assert.doesNotMatch(visible, /\balign\b/i, `${label}: must contain zero "Align"`);
  assert.doesNotMatch(visible, /\bchi\b/i, `${label}: must contain zero "CHI"`);
  assert.doesNotMatch(visible, /mullet\s*realty/i, `${label}: must contain zero "Mullet Realty"`);
  assert.doesNotMatch(visible, /\brdgdh\b/i, `${label}: must contain zero "RDGDH"`);
  assert.doesNotMatch(visible, /\bsbg\b|silver\s*birch/i, `${label}: must contain zero SBG / Silver Birch`);
  assert.doesNotMatch(visible, /\bclairvoyant\b|\bmedvibe\b|\bfriday\b/i, `${label}: must contain zero forbidden internal names`);
  assert.doesNotMatch(visible, /\brandy\b/i, `${label}: must contain zero personal names`);

  // Every <a href="..."> must stay strictly inside /editions/* or page anchors (#...)
  const hrefs = [...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/gi)].map((m) => m[1]!);
  for (const href of hrefs) {
    assert.ok(
      href.startsWith("/editions/") || href.startsWith("#"),
      `${label}: link "${href}" escapes isolated edition routes`,
    );
  }
}

test("permanent print QR routes: active 302 with br_click + UTMs + query preservation, no TTL / minClickMs, bots uncounted, unknown/inactive 302 to reader edition", async () => {
  await freshDb();

  await store.upsertQrLink(
    {
      code: "lp-rosedale-01-sponsor-p11",
      destinationUrl: "https://sponsor.example.com/welcome?ref=print&tab=hours#top",
      utmCampaign: "lp_rosedale_01",
      kind: "sponsor",
      slotKey: "pub-rosedale-01.p11",
      locationLabel: "Rosedale p11 Friends of the Chapter",
      active: true,
    },
    "test-admin",
  );
  await store.upsertQrLink(
    {
      code: "lp-rosedale-01-retired",
      destinationUrl: "https://sponsor.example.com/old",
      utmCampaign: "lp_rosedale_01",
      kind: "reader",
      active: false,
    },
    "test-admin",
  );

  // 1) Active scan 45 days later (>1 hour TTL) with zero serve step (no minClickMs gate)
  const scanLater = await recordQrScan("lp-rosedale-01-sponsor-p11", UA, "https://birchreserve.net", T0 + 45 * DAY + 2 * HOUR);
  assert.equal(scanLater.counted, true);
  assert.ok(scanLater.clickId && scanLater.clickId.length >= 12);
  const u1 = new URL(scanLater.location);
  assert.equal(u1.origin, "https://sponsor.example.com");
  assert.equal(u1.pathname, "/welcome");
  assert.equal(u1.searchParams.get("ref"), "print");
  assert.equal(u1.searchParams.get("tab"), "hours");
  assert.equal(u1.searchParams.get("br_click"), scanLater.clickId);
  assert.equal(u1.searchParams.get("utm_source"), "local_paper");
  assert.equal(u1.searchParams.get("utm_medium"), "print_qr");
  assert.equal(u1.searchParams.get("utm_campaign"), "lp_rosedale_01");
  assert.equal(u1.hash, "#top");

  // 2) Bot-UA still redirects 302 to destination, but is NOT counted
  const botScan = await recordQrScan("lp-rosedale-01-sponsor-p11", BOT_UA, "https://birchreserve.net", T0 + 45 * DAY + 3 * HOUR);
  assert.equal(botScan.counted, false);
  assert.equal(botScan.reason, "filtered");
  const uBot = new URL(botScan.location);
  assert.equal(uBot.origin, "https://sponsor.example.com");
  assert.equal(uBot.searchParams.get("ref"), "print");
  assert.equal(uBot.searchParams.get("utm_source"), "local_paper");
  assert.equal(uBot.searchParams.get("utm_medium"), "print_qr");
  assert.equal(uBot.searchParams.get("br_click"), null);

  // 3) HTTP route check for both /v1/ads/qr/:code and /q/:code, plus unknown & inactive -> 302 (never 404)
  await withServer(async (baseUrl) => {
    const r1 = await fetch(`${baseUrl}/v1/ads/qr/lp-rosedale-01-sponsor-p11`, { redirect: "manual", headers: { "user-agent": UA } });
    assert.equal(r1.status, 302);
    const loc1 = new URL(r1.headers.get("location")!);
    assert.ok(loc1.searchParams.get("br_click"));
    assert.equal(loc1.searchParams.get("utm_source"), "local_paper");
    assert.equal(loc1.searchParams.get("utm_medium"), "print_qr");
    assert.equal(loc1.searchParams.get("ref"), "print");

    const r2 = await fetch(`${baseUrl}/q/lp-rosedale-01-sponsor-p11`, { redirect: "manual", headers: { "user-agent": UA } });
    assert.equal(r2.status, 302);
    const loc2 = new URL(r2.headers.get("location")!);
    assert.ok(loc2.searchParams.get("br_click"));
    assert.notEqual(loc2.searchParams.get("br_click"), loc1.searchParams.get("br_click"));

    const rBot = await fetch(`${baseUrl}/q/lp-rosedale-01-sponsor-p11`, { redirect: "manual", headers: { "user-agent": BOT_UA } });
    assert.equal(rBot.status, 302);

    const rUnknown = await fetch(`${baseUrl}/v1/ads/qr/does-not-exist-99`, { redirect: "manual", headers: { "user-agent": UA } });
    assert.equal(rUnknown.status, 302);
    assert.equal(new URL(rUnknown.headers.get("location")!).pathname, "/editions/rosedale/01");

    const rInactive = await fetch(`${baseUrl}/q/lp-rosedale-01-retired`, { redirect: "manual", headers: { "user-agent": UA } });
    assert.equal(rInactive.status, 302);
    assert.equal(new URL(rInactive.headers.get("location")!).pathname, "/editions/rosedale/01");
  });

  // Total counted scans: 1 direct + 1 /v1/ads/qr + 1 /q = 3 (bots, unknown, inactive excluded)
  const stats = await store.qrStatsByCode({ codes: ["lp-rosedale-01-sponsor-p11", "lp-rosedale-01-retired"] });
  assert.equal(stats.get("lp-rosedale-01-sponsor-p11")?.scans, 3);
  assert.equal(stats.get("lp-rosedale-01-retired"), undefined);
});

test("QR rendering helpers strictly encode /v1/ads/qr/:code or /q/:code and never /v1/ads/c", async () => {
  const longUrl = qrRedirectUrl("https://birchreserve.net", "lp-rosedale-01-reader-p12");
  const shortUrl = qrRedirectUrl("https://birchreserve.net", "lp-rosedale-01-reader-p12", { short: true });
  assert.equal(longUrl, "https://birchreserve.net/v1/ads/qr/lp-rosedale-01-reader-p12");
  assert.equal(shortUrl, "https://birchreserve.net/q/lp-rosedale-01-reader-p12");
  assert.doesNotMatch(longUrl, /\/v1\/ads\/c/);
  assert.doesNotMatch(shortUrl, /\/v1\/ads\/c/);

  const svg = await qrLinkSvg("https://birchreserve.net", "lp-rosedale-01-reader-p12");
  assert.ok(svg.startsWith("<svg"));
  assert.doesNotMatch(svg, /\/v1\/ads\/c/);
  const png = await qrLinkPng("https://birchreserve.net", "lp-rosedale-01-reader-p12", { short: true });
  assert.equal(png.subarray(0, 4).toString("hex"), "89504e47");
});

test("30-day attribution window for publication campaigns; non-publication keeps 7-day default", async () => {
  await freshDb();

  // Regular non-publication campaign keeps default 7-day window
  const regular = await store.createCampaign({
    accountEmail: "regular@brand.com",
    brand: "Regular Brand",
    budgetMicros: 500 * 1e6,
    hubs: ["sole"],
    actor: "test",
  });
  assert.equal(regular.campaign.clickWindowDays, AD_DEFAULTS.clickWindowDays);
  assert.equal(regular.campaign.clickWindowDays, 7);

  // Publication campaign automatically enforces clickWindowDays = 30
  const pub = await store.createCampaign({
    accountEmail: "sponsor@localbiz.com",
    brand: "Local Atelier",
    budgetMicros: 1500 * 1e6,
    hubs: ["pub-rosedale-01"],
    clickUrl: "https://localatelier.example.com/offer",
    actor: "test",
  });
  assert.equal(pub.campaign.clickWindowDays, PUBLICATION_CLICK_WINDOW_DAYS);
  assert.equal(pub.campaign.clickWindowDays, 30);

  // Trying to lower a publication campaign's clickWindowDays back to 7 stays clamped at 30
  await store.updateCampaign(pub.campaign.id, { clickWindowDays: 7 }, "test");
  const afterUpdate = await store.getCampaign(pub.campaign.id);
  assert.equal(afterUpdate?.clickWindowDays, 30);

  // Attach a permanent print QR link to the publication campaign
  await store.upsertQrLink(
    {
      code: "lp-rosedale-01-adv-p08-atelier",
      campaignId: pub.campaign.id,
      slotKey: "pub-rosedale-01.p08",
      destinationUrl: "https://localatelier.example.com/offer",
      utmCampaign: "lp_rosedale_01",
      kind: "sponsor",
      locationLabel: "Issue 01 · Page 08",
      active: true,
    },
    "test",
  );

  // Scan at T0
  const scan = await recordQrScan("lp-rosedale-01-adv-p08-atelier", UA, "https://birchreserve.net", T0);
  assert.equal(scan.counted, true);
  assert.ok(scan.clickId);

  // Conversion at Day 18 (>7 days, <=30 days) MUST be attributed
  const conv18 = await recordConversion({
    source: "pixel",
    pixel: pixelId("sponsor@localbiz.com"),
    clickId: scan.clickId,
    value: 250,
    currency: "usd",
    orderId: "ORD-DAY-18",
    now: T0 + 18 * DAY,
  });
  assert.equal(conv18.attributed, true);
  assert.equal(conv18.via, "click");

  // Conversion at Day 31 (>30 days) MUST NOT be attributed
  const conv31 = await recordConversion({
    source: "pixel",
    pixel: pixelId("sponsor@localbiz.com"),
    clickId: scan.clickId,
    value: 100,
    currency: "usd",
    orderId: "ORD-DAY-31",
    now: T0 + 31 * DAY,
  });
  assert.equal(conv31.attributed, false);

  // Verify non-publication click still cuts off after 7 days
  await store.insertEvent({
    kind: "click",
    campaignId: regular.campaign.id,
    slotKey: "sole.landing",
    dedupeKey: "c:regularClick1234",
    clickId: "regularClick1234",
    isTest: false,
    at: new Date(T0),
  });
  const regConv10 = await recordConversion({
    source: "pixel",
    pixel: pixelId("regular@brand.com"),
    clickId: "regularClick1234",
    value: 50,
    currency: "usd",
    orderId: "REG-DAY-10",
    now: T0 + 10 * DAY,
  });
  assert.equal(regConv10.attributed, false);

  // Verify per-code stats & /account dashboard rendering include QR scans and conversions
  const qrStats = await store.qrStatsByCode({ codes: ["lp-rosedale-01-adv-p08-atelier"] });
  assert.equal(qrStats.get("lp-rosedale-01-adv-p08-atelier")?.scans, 1);
  assert.equal(qrStats.get("lp-rosedale-01-adv-p08-atelier")?.convs, 1);

  const link = (await store.getQrLink("lp-rosedale-01-adv-p08-atelier"))!;
  const html = dashboardPage({
    email: "sponsor@localbiz.com",
    campaigns: [
      {
        c: afterUpdate!,
        t: { serves: 0, views: 0, clicks: 0, convs: 1, convValueMicros: 250 * 1e6, spendMicros: 0 },
        days: [],
        bySlot: [],
        creatives: [],
        qrLinks: [{ link, stats: qrStats.get(link.code)! }],
      },
    ],
    alerts: { categories: [], optedIn: false },
    pixel: pixelId("sponsor@localbiz.com"),
    postback: "pb_test",
    origin: "https://birchreserve.net",
  });
  assert.match(html, /Print QR codes/);
  assert.match(html, /lp-rosedale-01-adv-p08-atelier/);
  assert.match(html, /30-day attribution window/);
  assert.match(html, /30 days for print QR and publication campaigns/);
});

test("publication slot kind: explicit opt-in only, never auto-filled, zero hub royalty, real Scale hubs stay OFF by default", async () => {
  await freshDb();

  const pubSlot = findSlot("pub-rosedale-01.p08");
  assert.ok(pubSlot);
  assert.equal(pubSlot.kind, "publication");
  assert.equal(pubSlot.hub, "pub-rosedale-01");
  assert.equal(pubSlot.partner, "");
  assert.equal(pubSlot.live, true);

  // Campaign with hubs: [] (all hubs) MUST NOT be eligible for publication slot
  const hubCamp = await store.createCampaign({
    accountEmail: "hubbuyer@brand.com",
    brand: "Hub Buyer",
    budgetMicros: 500 * 1e6,
    primaryPlacement: "dashboard",
    hubs: [],
    allowSubstitute: true,
    clickUrl: "https://hubbuyer.example.com",
    actor: "test",
  });
  await store.updateCampaign(
    hubCamp.campaign.id,
    { status: "active", flightStart: new Date(T0 - DAY), flightEnd: new Date(T0 + 30 * DAY) },
    "test",
  );
  await store.addCreative({
    campaignId: hubCamp.campaign.id,
    mime: "image/png",
    width: 1200,
    height: 628,
    data: fakePng(1200, 628),
    alt: "Hub Buyer banner",
    uploadedBy: "test",
    status: "approved",
    kind: "image",
    format: "landscape",
  });

  const activeHubCamp = (await store.getCampaign(hubCamp.campaign.id))!;
  assert.equal(eligibility(activeHubCamp, pubSlot), null);

  // Serve on pub-rosedale-01.p08 must NOT fill with hubCamp
  resetServeCacheForTests();
  const sEmpty = await serve({ slot: "pub-rosedale-01.p08", ua: UA, origin: "https://birchreserve.net", now: T0 });
  assert.equal(sEmpty.fill, false);

  // Real Scale hub remains blocked by default-OFF hubServingEnabled
  const sHubBlocked = await serve({ slot: "sole.dashboard", ua: UA, origin: "https://birchreserve.net", now: T0 });
  assert.equal(sHubBlocked.fill, false);
  assert.equal(sHubBlocked.reason, "hub_not_enabled");

  // Campaign explicitly opted into pub-rosedale-01.p08 DOES fill, and bills with zero hub royalty
  const pubCamp = await store.createCampaign({
    accountEmail: "pubbuyer@brand.com",
    brand: "Publication Partner",
    budgetMicros: 500 * 1e6,
    primaryPlacement: "dashboard",
    hubs: ["pub-rosedale-01.p08"],
    clickUrl: "https://pubbuyer.example.com",
    actor: "test",
  });
  await store.updateCampaign(
    pubCamp.campaign.id,
    { status: "active", flightStart: new Date(T0 - DAY), flightEnd: new Date(T0 + 30 * DAY) },
    "test",
  );
  await store.addCreative({
    campaignId: pubCamp.campaign.id,
    mime: "image/png",
    width: 1200,
    height: 628,
    data: fakePng(1200, 628),
    alt: "Publication Partner banner",
    uploadedBy: "test",
    status: "approved",
    kind: "image",
    format: "landscape",
  });

  resetServeCacheForTests();
  const sFilled = await serve({ slot: "pub-rosedale-01.p08", formats: ["landscape", "card"], ua: UA, origin: "https://birchreserve.net", now: T0 });
  assert.equal(sFilled.fill, true);
  assert.equal(sFilled.brand, "Publication Partner");

  // Record a viewable impression and confirm zero hub royalty statements are generated
  const viewToken = new URL(sFilled.view).searchParams.get("t");
  const vRes = await recordView(viewToken, UA, T0 + 2000);
  assert.equal(vRes.counted, true);
  assert.equal(vRes.billed, true);
  const stmts = await store.statements(13);
  assert.equal(stmts.lines.length, 0);
  const roys = await store.royalties(13);
  assert.equal(roys.length, 0);
});

test("isolated draft-gated edition routes: preview gate, noindex, sitemap exclusion, zero prices/forbidden terms, request form captures QR code + consent", async () => {
  await freshDb();

  // Confirm /editions is excluded from the public sitemap
  assert.equal(PUBLIC_SITEMAP_PATHS.some((p) => p.startsWith("/editions")), false);

  await store.upsertQrLink(
    {
      code: "lp-rosedale-01-sponsor-p11",
      destinationUrl: "/editions/rosedale/request",
      utmCampaign: "lp_rosedale_01",
      kind: "sponsor",
      locationLabel: "Friends of the Chapter p11",
      active: true,
    },
    "test",
  );

  const prevToken = process.env.EDITIONS_PREVIEW_TOKEN;
  const prevPublic = process.env.EDITIONS_PUBLIC_ENABLED;
  const prevAlerts = process.env.SALES_ALERTS_DISABLED;
  const prevFriday = process.env.FRIDAY_PUSH_DISABLED;
  process.env.EDITIONS_PREVIEW_TOKEN = "draft-qa-secret-token";
  delete process.env.EDITIONS_PUBLIC_ENABLED;
  process.env.SALES_ALERTS_DISABLED = "true";
  process.env.FRIDAY_PUSH_DISABLED = "true";

  try {
    await withServer(async (baseUrl, leads) => {
      // 1) Without preview token: 404 + X-Robots-Tag: noindex, nofollow + isolated HTML
      const rGateReq = await fetch(`${baseUrl}/editions/rosedale/request`);
      assert.equal(rGateReq.status, 404);
      assert.match(rGateReq.headers.get("x-robots-tag") ?? "", /noindex/i);
      assertEditionIsolationAndHygiene(await rGateReq.text(), "404 /request");

      const rGateRead = await fetch(`${baseUrl}/editions/rosedale/01`);
      assert.equal(rGateRead.status, 404);
      assert.match(rGateRead.headers.get("x-robots-tag") ?? "", /noindex/i);

      // Wrong token: still 404
      const rBadTok = await fetch(`${baseUrl}/editions/rosedale/01?preview=wrong-token`);
      assert.equal(rBadTok.status, 404);

      // 2) Valid ?preview= token opens page, sets br_ed_preview cookie, sends noindex
      const rReq = await fetch(`${baseUrl}/editions/rosedale/request?preview=draft-qa-secret-token&qr=lp-rosedale-01-sponsor-p11&br_click=testClick123456`);
      assert.equal(rReq.status, 200);
      assert.match(rReq.headers.get("x-robots-tag") ?? "", /noindex/i);
      const setCookie = rReq.headers.get("set-cookie") ?? "";
      assert.match(setCookie, /br_ed_preview=draft-qa-secret-token/);
      const reqHtml = await rReq.text();
      assertEditionIsolationAndHygiene(reqHtml, "GET /editions/rosedale/request");
      assert.match(reqHtml, /Friends of the Chapter/);
      assert.match(reqHtml, /Committed inventory, by request/);
      assert.match(reqHtml, /name="qr_code" value="lp-rosedale-01-sponsor-p11"/);
      assert.match(reqHtml, /name="br_click" value="testClick123456"/);
      assert.match(reqHtml, /name="consent"/);

      // 3) Cookie grants access to mounted Rosedale 01 edition (v3.1) and parameterized fallback editions
      const rRead = await fetch(`${baseUrl}/editions/rosedale/01`, { headers: { cookie: "br_ed_preview=draft-qa-secret-token" } });
      assert.equal(rRead.status, 200);
      assert.match(rRead.headers.get("x-robots-tag") ?? "", /noindex/i);
      const readHtml = await rRead.text();
      assertMountedEditionHygiene(readHtml, "GET /editions/rosedale/01");
      assert.match(readHtml, /The Birch,\s*<\/span><span class="l2">Rosedale/);
      assert.match(readHtml, /action="\/editions\/rosedale\/01\/signup"/);
      assert.match(readHtml, /Get the monthly publication and occasional updates on what is happening in your neighbourhood\./);
      assert.match(readHtml, /Unsubscribe any time\./);
      // Unchecked-by-default CASL consent checkbox & zero auth/password inputs
      assert.match(readHtml, /<input type="checkbox" name="consent" value="true" required>/);
      assert.doesNotMatch(readHtml, /type="password"/i);

      // Parameterized slug falls back to reusable reader edition wired with /ads/embed.js
      const rOther = await fetch(`${baseUrl}/editions/summerhill-north/02`, { headers: { "x-editions-preview": "draft-qa-secret-token" } });
      assert.equal(rOther.status, 200);
      const otherHtml = await rOther.text();
      assertEditionIsolationAndHygiene(otherHtml, "GET /editions/summerhill-north/02");
      assert.match(otherHtml, /Summerhill North Digital Edition/);
      assert.match(otherHtml, /src="\/ads\/embed\.js"/);
      assert.match(otherHtml, /data-br-slot="pub-summerhill-north-02\.p08"/);
      assert.match(otherHtml, /data-br-slot="pub-summerhill-north-02\.p09"/);
      assert.match(otherHtml, /Paid placement/);
      assert.match(otherHtml, /House brand/);
      assert.match(otherHtml, /Get the monthly publication and occasional updates on what is happening in your neighbourhood\./);

      // Verify every data-br-format token on the parameterized reader page is a valid FORMATS key
      for (const m of otherHtml.matchAll(/data-br-format="([^"]+)"/g)) {
        for (const key of m[1]!.split(",")) {
          assert.ok(VALID_FORMATS.has(key.trim()), `Unknown FORMATS key on edition page: ${key}`);
        }
      }

      // 4) Thanks page has noindex and passes isolation + hygiene
      const rThanks = await fetch(`${baseUrl}/editions/rosedale/01/thanks?kind=request`);
      assert.equal(rThanks.status, 200);
      assert.match(rThanks.headers.get("x-robots-tag") ?? "", /noindex/i);
      assertEditionIsolationAndHygiene(await rThanks.text(), "GET /editions/rosedale/01/thanks");

      // 5) Scan QR first so br_click exists, then submit request form to POST /v1/leads
      const qrResp = await fetch(`${baseUrl}/v1/ads/qr/lp-rosedale-01-sponsor-p11`, { redirect: "manual", headers: { "user-agent": UA } });
      assert.equal(qrResp.status, 302);
      const dest = new URL(qrResp.headers.get("location")!);
      const clickId = dest.searchParams.get("br_click")!;
      assert.ok(clickId);
      assert.equal(dest.searchParams.get("qr"), "lp-rosedale-01-sponsor-p11");

      // Missing consent -> 400
      const rNoConsent = await fetch(`${baseUrl}/v1/leads`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "local_paper_request",
          company: "North Bakery",
          name: "Jordan Lee",
          email: "jordan@northbakery.example.com",
          fields: { category: "Dining & hospitality", preferred_format: "both", consent: "", qr_code: "lp-rosedale-01-sponsor-p11", br_click: clickId },
        }),
      });
      assert.equal(rNoConsent.status, 400);

      // Valid submission -> 200, stored in leads with source=local_paper_request + QR code + consent + attributed qr_request
      const rOk = await fetch(`${baseUrl}/v1/leads`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "local_paper_request",
          company: "North Bakery",
          name: "Jordan Lee",
          email: "jordan@northbakery.example.com",
          message: "Interested in the spring issue.",
          path: "/editions/rosedale/request",
          fields: {
            category: "Dining & hospitality",
            preferred_format: "both",
            consent: "true",
            qr_code: "lp-rosedale-01-sponsor-p11",
            br_click: clickId,
            pub_slug: "rosedale",
            pub_issue: "01",
          },
          utm: { utm_source: "local_paper", utm_medium: "print_qr", utm_campaign: "lp_rosedale_01" },
        }),
      });
      assert.equal(rOk.status, 200);
      const okJson = (await rOk.json()) as { ok: boolean; leadId?: string };
      assert.equal(okJson.ok, true);
      assert.ok(okJson.leadId);

      const storedLeads = await leads.listBySource("local_paper_request", 20);
      assert.equal(storedLeads.length, 1);
      assert.equal(storedLeads[0]!.company, "North Bakery");
      assert.equal(storedLeads[0]!.meta.qr, "lp-rosedale-01-sponsor-p11");
      assert.equal(storedLeads[0]!.meta.br_click, clickId);
      assert.equal(storedLeads[0]!.meta.preferred_format, "both");
      assert.ok(storedLeads[0]!.meta.consent_at);

      // QR stats now reflect 1 scan + 1 attributed request
      const qStats = await store.qrStatsByCode({ codes: ["lp-rosedale-01-sponsor-p11"] });
      assert.equal(qStats.get("lp-rosedale-01-sponsor-p11")?.scans, 1);
      assert.equal(qStats.get("lp-rosedale-01-sponsor-p11")?.requests, 1);

      // 6) Reader signup form POST /editions/:pubSlug/:issue/signup (urlencoded) -> 303 to thanks + stores in Postgres & leads
      const rSignup = await fetch(`${baseUrl}/editions/rosedale/01/signup`, {
        method: "POST",
        redirect: "manual",
        headers: { "content-type": "application/x-www-form-urlencoded", cookie: "br_ed_preview=draft-qa-secret-token" },
        body: new URLSearchParams({
          first_name: "Claire",
          email: "Reader@Example.com",
          postal_code: "m4w1a8",
          consent: "true",
          qr_code: "lp-rosedale-01-sponsor-p11",
        }).toString(),
      });
      assert.equal(rSignup.status, 303);
      assert.equal(rSignup.headers.get("location"), "/editions/rosedale/01/thanks?kind=reader");
      const readerLeads = await leads.listBySource("email_capture", 20);
      assert.equal(readerLeads.length, 1);
      assert.equal(readerLeads[0]!.email, "reader@example.com");
      assert.equal(readerLeads[0]!.meta.qr, "lp-rosedale-01-sponsor-p11");
      assert.equal(readerLeads[0]!.meta.fsa, "M4W");
      assert.equal(readerLeads[0]!.meta.postal_code, "M4W 1A8");
    });
  } finally {
    if (prevToken === undefined) delete process.env.EDITIONS_PREVIEW_TOKEN;
    else process.env.EDITIONS_PREVIEW_TOKEN = prevToken;
    if (prevPublic === undefined) delete process.env.EDITIONS_PUBLIC_ENABLED;
    else process.env.EDITIONS_PUBLIC_ENABLED = prevPublic;
    if (prevAlerts === undefined) delete process.env.SALES_ALERTS_DISABLED;
    else process.env.SALES_ALERTS_DISABLED = prevAlerts;
    if (prevFriday === undefined) delete process.env.FRIDAY_PUSH_DISABLED;
    else process.env.FRIDAY_PUSH_DISABLED = prevFriday;
  }
});

test("mounted Rosedale 01 bundle: 48 active files, gated 404/noindex, 200 with preview token, OG cards, zero banned terms or traversal", async () => {
  await freshDb();

  const bundleDir = path.resolve(process.cwd(), "src/editions/rosedale/01");
  const walk = (dir: string, rel = ""): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((ent) => {
      const next = rel ? `${rel}/${ent.name}` : ent.name;
      return ent.isDirectory() ? walk(path.join(dir, ent.name), next) : [next];
    });
  const allFiles = walk(bundleDir).sort();
  assert.equal(allFiles.length, 48, "mounted Rosedale 01 bundle must contain 48 active files");
  assert.equal(allFiles.includes("robots.txt"), false);
  assert.equal(allFiles.includes("vercel.json"), false);
  assert.equal(allFiles.includes("assets/img/trusted-stretchwell-rosedale.jpg"), false);
  assert.equal(allFiles.includes("assets/img/trusted-imprint-pilates.jpg"), false);
  assert.equal(allFiles.includes("assets/img/og-edition.png"), true);
  assert.equal(allFiles.includes("assets/img/og-survey.png"), true);
  assert.equal(allFiles.includes("assets/img/calm-joints-wordmark.png"), true);
  assert.equal(allFiles.includes("assets/img/rosedale-drumsnab-house.jpg"), true);

  const htmlPages = [
    "",
    "index.html",
    "one-rosedale.html",
    "the-split-after-nine.html",
    "48-hours-north.html",
    "move-and-recover.html",
    "the-table.html",
    "the-exchange-data-nuts.html",
    "birch-reserve-home.html",
    "survey.html",
  ];

  const prevToken = process.env.EDITIONS_PREVIEW_TOKEN;
  const prevPublic = process.env.EDITIONS_PUBLIC_ENABLED;
  process.env.EDITIONS_PREVIEW_TOKEN = "rosedale-v31-token";
  delete process.env.EDITIONS_PUBLIC_ENABLED;

  try {
    await withServer(async (baseUrl) => {
      // 1) Gate closed -> 404 + noindex on every page, asset, and /live
      for (const rel of ["", "one-rosedale.html", "birch-reserve-home.html", "styles.css", "site.js", "assets/img/cover.jpg", "assets/fonts/BodH-500.ttf", "live"]) {
        const url = rel ? `${baseUrl}/editions/rosedale/01/${rel}` : `${baseUrl}/editions/rosedale/01`;
        const r = await fetch(url);
        assert.equal(r.status, 404, `unauthenticated ${url} must return 404`);
        assert.match(r.headers.get("x-robots-tag") ?? "", /noindex/i);
        assert.match(r.headers.get("cache-control") ?? "", /no-store/i);
      }

      // 2) Valid token -> all 9 HTML pages serve 200, have unique titles/descriptions, and pass strict copy/link hygiene
      const hdrs = { "x-editions-preview": "rosedale-v31-token" };
      const uniqueTitles = new Set<string>();
      const uniqueDescriptions = new Set<string>();
      for (const page of htmlPages) {
        const url = page ? `${baseUrl}/editions/rosedale/01/${page}` : `${baseUrl}/editions/rosedale/01`;
        const r = await fetch(url, { headers: hdrs });
        assert.equal(r.status, 200, `${url} must return 200 with preview token`);
        assert.match(r.headers.get("content-type") ?? "", /text\/html/i);
        assert.match(r.headers.get("x-robots-tag") ?? "", /noindex/i);
        const pageHtml = await r.text();
        assertMountedEditionHygiene(pageHtml, url);
        if (page !== "") {
          const title = pageHtml.match(/<title>([^<]+)<\/title>/i)?.[1] ?? "";
          const desc = pageHtml.match(/<meta name="description" content="([^"]+)">/i)?.[1] ?? "";
          uniqueTitles.add(title);
          uniqueDescriptions.add(desc);
        }
      }
      assert.equal(uniqueTitles.size, 9, "all 9 edition HTML pages must have unique titles");
      assert.equal(uniqueDescriptions.size, 9, "all 9 edition HTML pages must have unique meta descriptions");

      // Both 1200x630 PNG OG images serve 200 image/png with exact 1200x630 IHDR dimensions
      for (const imgName of ["og-edition.png", "og-survey.png"]) {
        const rImg = await fetch(`${baseUrl}/editions/rosedale/01/assets/img/${imgName}`, { headers: hdrs });
        assert.equal(rImg.status, 200, `${imgName} must return 200`);
        assert.match(rImg.headers.get("content-type") ?? "", /image\/png/i);
        const buf = Buffer.from(await rImg.arrayBuffer());
        assert.equal(buf.readUInt32BE(16), 1200, `${imgName} width must be 1200`);
        assert.equal(buf.readUInt32BE(20), 630, `${imgName} height must be 630`);
      }

      // Stale / draft-leak fixes verified on live rendered pages
      const rReqClean = await fetch(`${baseUrl}/editions/rosedale/request`, { headers: hdrs });
      const reqCleanHtml = await rReqClean.text();
      assert.doesNotMatch(reqCleanHtml, /Working Edition|Working draft edition/i, "request page must not contain draft-leak copy");
      assert.ok(reqCleanHtml.includes('/apple-touch-icon.png'));
      assert.ok(reqCleanHtml.includes('/favicon.ico'));

      const rPolls = await fetch(`${baseUrl}/editions/rosedale/01/the-split-after-nine.html`, { headers: hdrs });
      const pollsHtml = await rPolls.text();
      assert.doesNotMatch(pollsHtml, /Survey opens with the printed issue/i);
      assert.ok(pollsHtml.includes('data-toggle-target="after-nine-drawer"'), "Ask After Nine must be interactive");

      const rTable = await fetch(`${baseUrl}/editions/rosedale/01/the-table.html`, { headers: hdrs });
      const tableHtml = await rTable.text();
      assert.doesNotMatch(tableHtml, /interior not shown/i);
      assert.ok(tableHtml.includes('data-bt-vote="A"'), "Blind Table vote buttons must be interactive");
      assert.ok(tableHtml.includes('data-share-btn="true"'), "Table page must include native share controls");

      const rMove = await fetch(`${baseUrl}/editions/rosedale/01/move-and-recover.html`, { headers: hdrs });
      const moveHtml = await rMove.text();
      assert.doesNotMatch(moveHtml, /Where to <i>move &amp; recover<\/i>|Three studios to move, three clinics to recover\.|class="fitgrid"|Nuala Pilates|Rosedale Wellness Centre/i, "move-and-recover.html must omit the removed 6-box wireframe section");
      assert.ok(moveHtml.includes('id="trusted-nearby"'), "move-and-recover.html must keep Trusted Nearby section");
      assert.ok(moveHtml.includes('href="https://stretchwell.ca"'), "move-and-recover.html must keep StretchWell Rosedale link");
      assert.ok(moveHtml.includes('href="https://www.imprintpilates.com"'), "move-and-recover.html must keep Imprint Pilates link");
      assert.ok(moveHtml.includes('id="one-walk"'), "move-and-recover.html must keep One Walk Up Yonge section");

      const rCoverCheck = await fetch(`${baseUrl}/editions/rosedale/01`, { headers: hdrs });
      const coverCheckHtml = await rCoverCheck.text();
      const coverBodyOnly = coverCheckHtml.replace(/<head[\s\S]*?<\/head>/i, "");
      assert.ok(coverBodyOnly.includes("birchreserve.net/thebirch/rosedale"), "cover must display clean short URL");
      assert.doesNotMatch(coverBodyOnly, /birchreserve\.net\/editions\/rosedale\/01/, "cover must not display long /editions/rosedale/01 URL");

      // Lightweight anonymous reader interactions endpoint (/interact): Blind Table vote, Ask After Nine, Nominations
      const rVote = await fetch(`${baseUrl}/editions/rosedale/01/interact`, {
        method: "POST",
        headers: { ...hdrs, "content-type": "application/json" },
        body: JSON.stringify({ kind: "blind_table_vote", choice: "B", is_test: true }),
      });
      assert.equal(rVote.status, 201);
      const voteJson = (await rVote.json()) as { ok: boolean; choice: string };
      assert.equal(voteJson.ok, true);
      assert.equal(voteJson.choice, "B");

      const rAsk = await fetch(`${baseUrl}/editions/rosedale/01/interact`, {
        method: "POST",
        headers: { ...hdrs, "content-type": "application/json" },
        body: JSON.stringify({ kind: "after_nine", message: "Is it rude to leave a dinner party at 9:30?", postal_prefix: "M4W", is_test: true }),
      });
      assert.equal(rAsk.status, 201);

      const rNom = await fetch(`${baseUrl}/editions/rosedale/01/interact`, {
        method: "POST",
        headers: { ...hdrs, "content-type": "application/json" },
        body: JSON.stringify({ kind: "nomination", topic: "private_chefs", message: "Chef Elena, Summerhill", postal_prefix: "M4T", is_test: true }),
      });
      assert.equal(rNom.status, 201);

      const rBadVote = await fetch(`${baseUrl}/editions/rosedale/01/interact`, {
        method: "POST",
        headers: { ...hdrs, "content-type": "application/json" },
        body: JSON.stringify({ kind: "blind_table_vote", choice: "Z" }),
      });
      assert.equal(rBadVote.status, 400);

      // Verify /favicon.ico and /apple-touch-icon.png exist in clinichub-media/public
      const publicDir = path.resolve(process.cwd(), "../clinichub-media/public");
      assert.equal(fs.existsSync(path.join(publicDir, "favicon.ico")), true, "favicon.ico must exist in public/");
      assert.equal(fs.existsSync(path.join(publicDir, "apple-touch-icon.png")), true, "apple-touch-icon.png must exist in public/");

      // 3) CSS, JS, images, and fonts all serve cleanly with correct MIME types
      const rCss = await fetch(`${baseUrl}/editions/rosedale/01/styles.css`, { headers: hdrs });
      assert.equal(rCss.status, 200);
      assert.match(rCss.headers.get("content-type") ?? "", /text\/css/i);
      const cssText = await rCss.text();
      assert.match(cssText, /BodH-500\.ttf/);
      assert.match(cssText, /\.finq\{/);
      assert.doesNotMatch(cssText, /\.pn-btn|\.pn\b|page notes/i, "styles.css must not contain Page Notes styles");
      assert.doesNotMatch(cssText, /\.fitgrid\b|\.fit\b/i, "styles.css must not contain removed .fitgrid/.fit wireframe styles");
      assert.doesNotMatch(cssText, /house[\s_-]*ad|house partner|not for distribution/i, "styles.css must not contain house ad or not-for-distribution text");

      const rJs = await fetch(`${baseUrl}/editions/rosedale/01/site.js`, { headers: hdrs });
      assert.equal(rJs.status, 200);
      assert.match(rJs.headers.get("content-type") ?? "", /javascript/i);
      const jsText = await rJs.text();
      assert.doesNotMatch(jsText, /scale\s*health|scalehealth|\/v1\/ads\/c|—|–|page notes|pn-btn|birch-notes|page-notes|house[\s_-]*ad|house partner|not for distribution/i);

      // Verify Sponsored disclosure + calmjoints.org UTM link + calm-joints-card.jpg on all 4 Calm Joints placements
      const calmHref = 'href="https://calmjoints.org/?utm_source=thebirch&amp;utm_medium=edition&amp;utm_campaign=rosedale-01"';
      for (const [page, expectedLabel] of [
        ["index.html", '<span class="adlabel"><span class="dot em"></span>Sponsored</span>'],
        ["48-hours-north.html", '<span class="adlabel"><span class="dot bl"></span>Sponsored</span>'],
        ["move-and-recover.html", '<span class="adlabel">Sponsored</span>'],
        ["birch-reserve-home.html", '<div class="adlabel"><span class="dot em"></span>Sponsored · Page 09</div>'],
      ] as const) {
        const r = await fetch(`${baseUrl}/editions/rosedale/01/${page}`, { headers: hdrs });
        const body = await r.text();
        assert.ok(body.includes(calmHref), `${page}: must wrap Calm Joints card in UTM link`);
        assert.ok(body.includes("/editions/rosedale/01/assets/img/calm-joints-card.jpg"), `${page}: must use calm-joints-card.jpg`);
        assert.ok(body.includes(expectedLabel), `${page}: must use Sponsored disclosure label`);
      }

      // Verify balanced 4x2 explore grid on index.html (8 .xc cards, zero .xc.wide, no duplicate Directory heading)
      const rCover = await fetch(`${baseUrl}/editions/rosedale/01`, { headers: hdrs });
      const coverHtml = await rCover.text();
      assert.equal((coverHtml.match(/class="xc\b/g) ?? []).length, 8, "index.html must render 8 explore cards");
      assert.doesNotMatch(coverHtml, /class="xc\s+wide"/, "card #8 must not have wide class so desktop grid is 4x2");
      assert.equal((coverHtml.match(/<h3>Directory<\/h3>/g) ?? []).length, 1, "index.html must not duplicate Directory card");
      assert.match(coverHtml, /<span class="cat ink">Birch Key<\/span>/);
      assert.match(coverHtml, /<div class="col">Reader Club &amp; Back Cover<\/div><h3>The Birch Key<\/h3>/);
      assert.match(coverHtml, /<span>Open The Birch Key<\/span>/);

      const rImg = await fetch(`${baseUrl}/editions/rosedale/01/assets/img/cover.jpg`, { headers: hdrs });
      assert.equal(rImg.status, 200);
      assert.match(rImg.headers.get("content-type") ?? "", /image\/jpeg/i);
      assert.ok((await rImg.arrayBuffer()).byteLength > 10_000);

      const rFont = await fetch(`${baseUrl}/editions/rosedale/01/assets/fonts/BodH-500.ttf`, { headers: hdrs });
      assert.equal(rFont.status, 200);
      assert.match(rFont.headers.get("content-type") ?? "", /font\/ttf/i);
      assert.ok((await rFont.arrayBuffer()).byteLength > 10_000);

      // 4) Path traversal rejected even with valid token
      const rTrav = await fetch(`${baseUrl}/editions/rosedale/01/..%2F..%2Fpackage.json`, { headers: hdrs });
      assert.equal(rTrav.status, 404);
    });
  } finally {
    if (prevToken === undefined) delete process.env.EDITIONS_PREVIEW_TOKEN;
    else process.env.EDITIONS_PREVIEW_TOKEN = prevToken;
    if (prevPublic === undefined) delete process.env.EDITIONS_PUBLIC_ENABLED;
    else process.env.EDITIONS_PUBLIC_ENABLED = prevPublic;
  }
});

test("reusable Postgres-backed reader signup + FSA normalization + CASL consent + zero emails + zero-PII /live endpoint", async () => {
  await freshDb();

  // Postal normalization unit checks
  assert.deepEqual(normalizeCanadianPostalCode("m4w1a8"), { postalCode: "M4W 1A8", fsa: "M4W" });
  assert.deepEqual(normalizeCanadianPostalCode("  M4T-2B3 "), { postalCode: "M4T 2B3", fsa: "M4T" });
  assert.deepEqual(normalizeCanadianPostalCode("M4W 1A8"), { postalCode: "M4W 1A8", fsa: "M4W" });
  assert.equal(normalizeCanadianPostalCode(""), null);
  assert.equal(normalizeCanadianPostalCode("12345"), null);
  assert.equal(normalizeCanadianPostalCode("M4W"), null);
  assert.equal(normalizeCanadianPostalCode("D4W 1A8"), null);
  assert.equal(
    EDITION_SIGNUP_PURPOSE,
    "Get the monthly publication and occasional updates on what is happening in your neighbourhood.",
  );

  const prevToken = process.env.EDITIONS_PREVIEW_TOKEN;
  const prevPublic = process.env.EDITIONS_PUBLIC_ENABLED;
  const prevResend = process.env.RESEND_API_KEY;
  process.env.EDITIONS_PREVIEW_TOKEN = "signup-live-token";
  delete process.env.EDITIONS_PUBLIC_ENABLED;
  process.env.RESEND_API_KEY = "re_test_must_not_be_called";

  // Verify zero outbound email API calls occur during reader signup
  const origFetch = globalThis.fetch;
  const outboundCalls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (!url.startsWith("http://127.0.0.1:")) outboundCalls.push(url);
    return origFetch(input, init);
  }) as typeof fetch;

  try {
    await withServer(async (baseUrl) => {
      const hdrs = {
        "content-type": "application/json",
        accept: "application/json",
        "x-editions-preview": "signup-live-token",
      };

      // 1) /live starts at real 0 counts (never fabricated)
      const rLive0 = await fetch(`${baseUrl}/editions/rosedale/01/live`, { headers: { "x-editions-preview": "signup-live-token" } });
      assert.equal(rLive0.status, 200);
      assert.match(rLive0.headers.get("x-robots-tag") ?? "", /noindex/i);
      const live0 = (await rLive0.json()) as { ok: boolean; subscribers: { total: number; issueTotal: number; byFsa: unknown[] } };
      assert.equal(live0.ok, true);
      assert.equal(live0.subscribers.total, 0);
      assert.equal(live0.subscribers.issueTotal, 0);
      assert.deepEqual(live0.subscribers.byFsa, []);

      // 2) Validation rejections: unchecked CASL consent, bad postal, missing first name
      const rNoConsent = await fetch(`${baseUrl}/editions/rosedale/01/signup`, {
        method: "POST",
        headers: hdrs,
        body: JSON.stringify({ first_name: "Claire", email: "claire@rosedale.example.com", postal_code: "M4W 1A8", consent: false }),
      });
      assert.equal(rNoConsent.status, 400);

      const rBadPostal = await fetch(`${baseUrl}/editions/rosedale/01/signup`, {
        method: "POST",
        headers: hdrs,
        body: JSON.stringify({ first_name: "Claire", email: "claire@rosedale.example.com", postal_code: "90210", consent: true }),
      });
      assert.equal(rBadPostal.status, 400);

      const rNoFirst = await fetch(`${baseUrl}/editions/rosedale/01/signup`, {
        method: "POST",
        headers: hdrs,
        body: JSON.stringify({ first_name: "   ", email: "claire@rosedale.example.com", postal_code: "M4W 1A8", consent: true }),
      });
      assert.equal(rNoFirst.status, 400);

      // 3) Visit edition with ?qr= to verify QR cookie carries into subsequent signup
      const rVisit = await fetch(`${baseUrl}/editions/rosedale/01?preview=signup-live-token&qr=lp-rosedale-01-reader-p12`);
      assert.equal(rVisit.status, 200);
      const cookies = rVisit.headers.getSetCookie ? rVisit.headers.getSetCookie() : [rVisit.headers.get("set-cookie") ?? ""];
      const cookieHeader = cookies.map((c) => c.split(";")[0]).filter(Boolean).join("; ");
      assert.match(cookieHeader, /br_ed_qr=lp-rosedale-01-reader-p12/);

      // 4) Valid signups across M4W & M4T + one QA test signup (must be excluded from /live)
      const rSub1 = await fetch(`${baseUrl}/editions/rosedale/01/signup`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json", cookie: cookieHeader },
        body: JSON.stringify({ first_name: "  Claire ", email: "Claire@Rosedale.Example.com", postal_code: "m4w1a8", consent: true }),
      });
      assert.equal(rSub1.status, 200);
      assert.deepEqual(await rSub1.json(), { ok: true, pubSlug: "rosedale", issue: "01", fsa: "M4W" });

      const rSub2 = await fetch(`${baseUrl}/editions/rosedale/01/signup`, {
        method: "POST",
        headers: hdrs,
        body: JSON.stringify({ first_name: "Devon", email: "devon@rosedale.example.com", postal_code: "M4W 2C1", consent: true }),
      });
      assert.equal(rSub2.status, 200);

      const rSub3 = await fetch(`${baseUrl}/editions/rosedale/01/signup`, {
        method: "POST",
        headers: hdrs,
        body: JSON.stringify({ first_name: "Sora", email: "sora@summerhill.example.com", postal_code: "m4t-1g2", consent: true }),
      });
      assert.equal(rSub3.status, 200);

      const rSubQa = await fetch(`${baseUrl}/editions/rosedale/01/signup`, {
        method: "POST",
        headers: hdrs,
        body: JSON.stringify({ first_name: "QA Test", email: "qa+probe@example.com", postal_code: "M4W 1A8", consent: true }),
      });
      assert.equal(rSubQa.status, 200);

      // Verify Postgres rows persisted accurately with normalized postal + FSA + source_qr from cookie + consent_at
      const rows = await store.listEditionSubscribers({ pubSlug: "rosedale", includeTest: false });
      assert.equal(rows.length, 3);
      const claire = rows.find((r) => r.email === "claire@rosedale.example.com");
      assert.ok(claire);
      assert.equal(claire.firstName, "Claire");
      assert.equal(claire.postalCode, "M4W 1A8");
      assert.equal(claire.fsa, "M4W");
      assert.equal(claire.sourceQr, "lp-rosedale-01-reader-p12");
      assert.ok(claire.consentAt instanceof Date && !Number.isNaN(claire.consentAt.getTime()));

      // Reusable across future editions
      const rFuture = await fetch(`${baseUrl}/editions/forest-hill/01/signup`, {
        method: "POST",
        headers: hdrs,
        body: JSON.stringify({ first_name: "Maya", email: "maya@foresthill.example.com", postal_code: "M5P 2A1", consent: true }),
      });
      assert.equal(rFuture.status, 200);
      assert.deepEqual(await rFuture.json(), { ok: true, pubSlug: "forest-hill", issue: "01", fsa: "M5P" });

      // 5) /live returns exact real counts (3, excluding QA row) and ZERO PII
      const rLive1 = await fetch(`${baseUrl}/editions/rosedale/01/live`, { headers: { "x-editions-preview": "signup-live-token" } });
      assert.equal(rLive1.status, 200);
      const liveText = await rLive1.text();
      assert.doesNotMatch(liveText, /claire|devon|sora|example\.com|1A8|2C1|1G2/i, "/live must return zero PII");
      const live1 = JSON.parse(liveText) as { ok: boolean; subscribers: { total: number; issueTotal: number; byFsa: Array<{ fsa: string; count: number }> } };
      assert.equal(live1.ok, true);
      assert.equal(live1.subscribers.total, 3);
      assert.equal(live1.subscribers.issueTotal, 3);
      assert.deepEqual(live1.subscribers.byFsa, [
        { fsa: "M4W", count: 2 },
        { fsa: "M4T", count: 1 },
      ]);

      // 6) Zero outbound emails were sent
      assert.equal(outboundCalls.length, 0, `Reader signup must not send emails; saw outbound calls: ${outboundCalls.join(", ")}`);
    });
  } finally {
    globalThis.fetch = origFetch;
    if (prevToken === undefined) delete process.env.EDITIONS_PREVIEW_TOKEN;
    else process.env.EDITIONS_PREVIEW_TOKEN = prevToken;
    if (prevPublic === undefined) delete process.env.EDITIONS_PUBLIC_ENABLED;
    else process.env.EDITIONS_PUBLIC_ENABLED = prevPublic;
    if (prevResend === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevResend;
  }
});

test("birchreserve.net hub home page teases The Birch circular with request-only CTA and zero banned terms", () => {
  const rolloutPath = path.resolve(process.cwd(), "../clinichub-media/src/components/br/neighbourhood-rollout.tsx");
  const homePath = path.resolve(process.cwd(), "../clinichub-media/src/pages/br/home.tsx");
  const rolloutSrc = fs.readFileSync(rolloutPath, "utf8");
  const homeSrc = fs.readFileSync(homePath, "utf8");

  const expectedCopy =
    "Reserve committed space in The Birch, our print and digital local wellness circular. First issue opens in Rosedale and Moore Park (M4W & M4T) in early 2027, expanding across the GTA's top neighbourhoods.";
  assert.ok(rolloutSrc.includes('data-testid="home-neighbourhood-rollout"'), "rollout section must keep home-neighbourhood-rollout testid");
  assert.ok(rolloutSrc.includes('id="home-rollout-label"'), "rollout eyebrow must keep home-rollout-label id");
  assert.ok(rolloutSrc.includes("The Birch · Local wellness circular"), "rollout eyebrow must match approved copy");
  assert.ok(rolloutSrc.includes(expectedCopy), "rollout component must contain exact approved The Birch copy");
  assert.ok(
    rolloutSrc.includes("Print page, companion digital edition, and tracked QR reporting. By request only."),
    "rollout component must contain exact approved supporting line",
  );
  assert.ok(homeSrc.includes("<NeighbourhoodRollout"), "home page must render <NeighbourhoodRollout />");

  // Single request-only CTA linking to /editions/rosedale/request with rel="nofollow" (never Issue 01 preview)
  const hrefs = [...rolloutSrc.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(hrefs, ["/editions/rosedale/request"], "rollout block must contain only the request-only CTA href");
  assert.ok(rolloutSrc.includes('rel="nofollow"'), "rollout CTA must include rel=nofollow");
  assert.ok(rolloutSrc.includes('data-testid="home-rollout-cta"'), "rollout CTA must include home-rollout-cta testid");
  assert.ok(rolloutSrc.includes("Request a place"), "rollout CTA must read Request a place");
  assert.doesNotMatch(rolloutSrc, /\/editions\/rosedale\/01|\/thebirch/i, "rollout block must not link directly to Issue 01 preview");

  assert.doesNotMatch(
    rolloutSrc,
    /scale\s*health|scalehealth|\bexclusive\b|\balign\b|\bchi\b|clairvoyant|mullet\s*realty|\bgordon\b|\bullman\b|\brandy\b|\bgilling\b|\bfounder\b|affluent|well-heeled|\$190|\$490|\$1,?900|\$10k|rate\s*card|checkout|—|–/i,
    "rollout block must contain zero banned terms, hype, pricing, or em/en dashes",
  );
});

test("clean lowercase URL aliases (/thebirch and /thebirch/rosedale): gated 404/noindex when off, 302 to /editions/rosedale/01 preserving preview + qr params", async () => {
  await freshDb();

  // Neither alias is ever in the public sitemap
  assert.equal(
    PUBLIC_SITEMAP_PATHS.some((p) => p.includes("/thebirch")),
    false,
    "PUBLIC_SITEMAP_PATHS must not include /thebirch aliases",
  );

  // Verify vercel-build routes /thebirch(?:/.*)? to the API function so it stays gated
  const vercelBuildSrc = fs.readFileSync(path.resolve(process.cwd(), "../../scripts/vercel-build.mjs"), "utf8");
  assert.match(vercelBuildSrc, /"\/thebirch\(\?:\/\.\*\)\?"/, "scripts/vercel-build.mjs must route /thebirch/* to API function");

  const prevToken = process.env.EDITIONS_PREVIEW_TOKEN;
  const prevPublic = process.env.EDITIONS_PUBLIC_ENABLED;
  process.env.EDITIONS_PREVIEW_TOKEN = "alias-gate-token";
  delete process.env.EDITIONS_PUBLIC_ENABLED;

  try {
    await withServer(async (baseUrl) => {
      // 1) Gate closed -> 404 + noindex + no-store for unauthenticated & wrong-token requests
      for (const p of ["/thebirch", "/thebirch/", "/thebirch/rosedale", "/thebirch/rosedale/"]) {
        const rUnauth = await fetch(`${baseUrl}${p}`, { redirect: "manual" });
        assert.equal(rUnauth.status, 404, `unauthenticated ${p} must return 404`);
        assert.match(rUnauth.headers.get("x-robots-tag") ?? "", /noindex/i);
        assert.match(rUnauth.headers.get("cache-control") ?? "", /no-store/i);

        const rBad = await fetch(`${baseUrl}${p}?preview=wrong-token`, { redirect: "manual" });
        assert.equal(rBad.status, 404, `wrong-token ${p} must return 404`);
        assert.match(rBad.headers.get("x-robots-tag") ?? "", /noindex/i);
      }

      // 2) Valid ?preview= + ?qr= + UTMs -> 302 to /editions/rosedale/01 preserving query params + setting cookies
      for (const p of ["/thebirch", "/thebirch/rosedale"]) {
        const rQuery = await fetch(
          `${baseUrl}${p}?preview=alias-gate-token&qr=lp-rosedale-01-cover&utm_source=print`,
          { redirect: "manual" },
        );
        assert.equal(rQuery.status, 302, `${p} with valid ?preview= must redirect 302`);
        assert.match(rQuery.headers.get("x-robots-tag") ?? "", /noindex/i);
        assert.match(rQuery.headers.get("cache-control") ?? "", /no-store/i);
        assert.equal(
          rQuery.headers.get("location"),
          "/editions/rosedale/01?preview=alias-gate-token&qr=lp-rosedale-01-cover&utm_source=print",
        );
        const setCookies = rQuery.headers.getSetCookie ? rQuery.headers.getSetCookie() : [rQuery.headers.get("set-cookie") ?? ""];
        assert.ok(setCookies.some((c) => c.includes("br_ed_preview=alias-gate-token") && c.includes("Path=/")));
        assert.ok(setCookies.some((c) => c.includes("br_ed_qr=lp-rosedale-01-cover")));
      }

      // 3) Valid br_ed_preview cookie + ?qr= -> 302 preserving ?qr= cleanly (without leaking token into URL)
      for (const p of ["/thebirch", "/thebirch/rosedale"]) {
        const rCookie = await fetch(`${baseUrl}${p}?qr=lp-rosedale-01-p04`, {
          redirect: "manual",
          headers: { cookie: "br_ed_preview=alias-gate-token" },
        });
        assert.equal(rCookie.status, 302, `${p} with valid cookie must redirect 302`);
        assert.match(rCookie.headers.get("x-robots-tag") ?? "", /noindex/i);
        assert.equal(rCookie.headers.get("location"), "/editions/rosedale/01?qr=lp-rosedale-01-p04");
      }

      // 4) Following the redirect with cookie lands cleanly on canonical /editions/rosedale/01 (200)
      const rFollow = await fetch(`${baseUrl}/thebirch/rosedale`, {
        headers: { cookie: "br_ed_preview=alias-gate-token" },
      });
      assert.equal(rFollow.status, 200);
      assert.match(rFollow.url, /\/editions\/rosedale\/01$/);
      assert.match(rFollow.headers.get("x-robots-tag") ?? "", /noindex/i);
      assert.match(await rFollow.text(), /The Birch,\s*<\/span><span class="l2">Rosedale/);
    });
  } finally {
    if (prevToken === undefined) delete process.env.EDITIONS_PREVIEW_TOKEN;
    else process.env.EDITIONS_PREVIEW_TOKEN = prevToken;
    if (prevPublic === undefined) delete process.env.EDITIONS_PUBLIC_ENABLED;
    else process.env.EDITIONS_PUBLIC_ENABLED = prevPublic;
  }
});
