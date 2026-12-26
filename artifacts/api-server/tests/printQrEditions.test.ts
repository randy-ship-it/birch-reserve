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
import vm from "node:vm";
import express from "express";
import { PGlite } from "@electric-sql/pglite";
import { AD_DEFAULTS, PUBLICATION_CLICK_WINDOW_DAYS, findSlot } from "../src/lib/adserver/config";
import { eligibility } from "../src/lib/adserver/engine";
import * as store from "../src/lib/adserver/store";
import { recordConversion, recordPublicationEvent, recordQrScan, recordView, resetServeCacheForTests, serve } from "../src/lib/adserver/service";
import { pixelId } from "../src/lib/adserver/auth";
import { qrLinkPng, qrLinkSvg, qrRedirectUrl } from "../src/lib/adserver/qr";
import { setAdsFridayFetchForTests, syncToFriday } from "../src/lib/adserver/friday";
import { insertSurveyResponse } from "../src/lib/editionSurvey";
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

const VERIFIED_ESCAPES_URLS = new Set([
  "https://www.comohotels.com/turks-and-caicos/como-parrot-cay",
  "https://www.aman.com/resorts/amanyara",
  "https://www.faena.com/miami-beach",
  "https://www.fourseasons.com/surfside/",
  "https://palmheights.com/",
  "https://www.ritzcarlton.com/en/hotels/gcmrz-the-ritz-carlton-grand-cayman/overview/",
  "https://www.ritzcarlton.com/en/hotels/lirrz-nekajui-a-ritz-carlton-reserve/overview/",
  "https://auberge.com/altagracia/",
  "https://www.lesereno.com/",
  "https://travel.gc.ca/",
]);

function assertMountedEditionHygiene(html: string, label: string): void {
  // Strip <style> and <script> before checking visible copy
  const visible = html.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, " ");
  const isEscapesEditorial = label.includes("48-hours-north.html");
  const isGarageEditorial = label.includes("three-car-garage.html");

  // Zero ad rate-card prices, checkout, /buy, or /v1/ads/c links (Escapes & Garage editorials carry verified travel fares / MSRP & auction benchmarks)
  if (!isEscapesEditorial && !isGarageEditorial) {
    assert.doesNotMatch(html, /\$/i, `${label}: must contain zero dollar signs`);
    assert.doesNotMatch(visible, /\b(?:190|490|133|344)\b/i, `${label}: must contain zero rate-card prices in visible copy`);
  } else {
    assert.doesNotMatch(visible, /\b(?:190|490|133)\b/i, `${label}: must contain zero ad rate-card prices in visible copy`);
    assert.doesNotMatch(html, /palmheightsgrandcayman/i, `${label}: must never link unofficial palmheightsgrandcayman domain`);
  }
  assert.doesNotMatch(visible, /\bPages?\s+\d{2}\b/i, `${label}: must contain zero stale hardcoded print page badges`);
  assert.doesNotMatch(visible, /The Alpine\s*&\s*Escape Issue/i, `${label}: must not contain stale Alpine & Escape eyebrow`);
  assert.doesNotMatch(visible, /Rosedale won['’]t say/i, `${label}: must never display "Rosedale won't say"`);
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
      html.includes('<a class="finq-sec" href="/thebirch/media-kit">Media kit</a>') &&
      html.includes('<a class="finq-sec" href="/editions/rosedale/request">Local partner request</a>'),
    `${label}: must include styled .finq Work With Us footer band with Media kit and Local partner request links`,
  );

  // Allowed links: /editions/*, /thebirch/media-kit, /v1/ads/qr/*, #anchors, colophon Birch Reserve / agencies links, Calm Joints sponsored link, and explicit editorial local studio URLs (never /buy, /v1/ads/c, or /ads/admin/)
  assert.doesNotMatch(html, /\/ads\/admin\//i, `${label}: must never reference admin-authenticated /ads/admin/ URLs`);
  assert.doesNotMatch(html, /<svg\b[^>]*\bclass="qr"/i, `${label}: must not contain placeholder <svg class="qr"> markup`);
  assert.ok(html.includes('<script async src="/ads/px.js"></script>'), `${label}: must load /ads/px.js`);
  const hrefs = [...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/gi)].map((m) => m[1]!);
  assert.ok(hrefs.includes("https://birchreserve.net"), `${label}: must include https://birchreserve.net footer link`);
  assert.ok(hrefs.includes("https://birchreserve.net/agencies"), `${label}: must keep agencies link intact`);
  assert.ok(hrefs.includes("/thebirch/media-kit"), `${label}: must link to /thebirch/media-kit`);
  assert.ok(hrefs.includes("/editions/rosedale/request"), `${label}: must link local partner requests to /editions/rosedale/request`);
  for (const href of hrefs) {
    assert.notEqual(href, "/", `${label}: must not link to relative root /`);
    assert.ok(
      href.startsWith("/editions/") ||
        href === "/thebirch/media-kit" ||
        href.startsWith("/v1/ads/qr/birch-rs01-") ||
        href.startsWith("#") ||
        href === "/agencies" ||
        href === "https://birchreserve.net" ||
        href === "https://birchreserve.net/agencies" ||
        href === "https://calmjoints.org/?utm_source=thebirch&amp;utm_medium=edition&amp;utm_campaign=rosedale-01" ||
        href === "https://calmjoints.org/?utm_source=thebirch&amp;utm_medium=survey&amp;utm_campaign=rosedale-01" ||
        href === "https://stretchwell.ca" ||
        href === "https://www.imprintpilates.com" ||
        VERIFIED_EXPERT_URLS.has(href) ||
        (isEscapesEditorial && VERIFIED_ESCAPES_URLS.has(href)),
      `${label}: unexpected link "${href}"`,
    );
  }
}

function assertEditionIsolationAndHygiene(
  html: string,
  label: string,
  opts: { allowTrackBInquiryRate?: boolean } = {},
): void {
  // Check raw HTML for links, prices, em/en dashes, and /v1/ads/c
  assert.doesNotMatch(html, /\$190|\$490|\$133|\$344|\$1,?900|\b(?:190|490|133|344)\b/i, `${label}: must contain zero rate-card prices`);
  assert.doesNotMatch(html, /rate card|starting at|checkout|add to cart|\/buy\b|\bUSD\b/i, `${label}: must contain zero checkout/rate-card/USD pricing copy`);
  assert.doesNotMatch(html, /\/v1\/ads\/c\b/i, `${label}: must contain zero /v1/ads/c links`);
  assert.doesNotMatch(html, /—|–|&mdash;|&ndash;/i, `${label}: must contain zero em/en dashes`);

  // Strip <style> and <script> before checking visible copy for CSS keywords like align-items
  const visible = html.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, " ");

  if (opts.allowTrackBInquiryRate) {
    // Only Track B Local Specialist Contributor pricing ($0 upfront / $50 CAD per validated inquiry) may appear on /request
    const dollars = [...visible.matchAll(/\$[0-9][0-9.,]*/g)].map((m) => m[0]);
    for (const d of dollars) {
      assert.ok(d === "$0" || d === "$50", `${label}: unexpected dollar figure "${d}" on request-only page`);
    }
  } else {
    assert.doesNotMatch(html, /\$/i, `${label}: must contain zero prices`);
    assert.doesNotMatch(html, /\bCAD\b/i, `${label}: must contain zero CAD pricing copy`);
  }

  // Strict public copy hygiene
  assert.doesNotMatch(visible, /\bexclusive\b/i, `${label}: must contain zero "exclusive"`);
  assert.doesNotMatch(visible, /\balign\b/i, `${label}: must contain zero "Align"`);
  assert.doesNotMatch(visible, /\bchi\b/i, `${label}: must contain zero "CHI"`);
  assert.doesNotMatch(visible, /scale\s*health|scalehealth/i, `${label}: must contain zero Scale Health mentions`);
  assert.doesNotMatch(visible, /mullet\s*realty|\bmullet\b/i, `${label}: must contain zero "Mullet Realty"`);
  assert.doesNotMatch(visible, /\brdgdh\b/i, `${label}: must contain zero "RDGDH"`);
  assert.doesNotMatch(visible, /\bsbg\b|silver\s*birch/i, `${label}: must contain zero SBG / Silver Birch`);
  assert.doesNotMatch(visible, /\bclairvoyant\b|\bmedvibe\b|\bfriday\b/i, `${label}: must contain zero forbidden internal names`);
  assert.doesNotMatch(visible, /\bgordon\b|\bullman\b|\brandy\b|\bgilling\b|\bfounder\b/i, `${label}: must contain zero personal names or Founder title`);

  // Every <a href="..."> must stay strictly inside /editions/*, /thebirch/media-kit, or page anchors (#...)
  const hrefs = [...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/gi)].map((m) => m[1]!);
  for (const href of hrefs) {
    assert.ok(
      href.startsWith("/editions/") || href === "/thebirch/media-kit" || href.startsWith("#"),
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
      // 1) /editions/rosedale/request and /editions/rosedale/01 are open without login/token (still noindex, nofollow)
      const rOpenReq = await fetch(`${baseUrl}/editions/rosedale/request`);
      assert.equal(rOpenReq.status, 200);
      assert.match(rOpenReq.headers.get("x-robots-tag") ?? "", /noindex,\s*nofollow/i);
      assertEditionIsolationAndHygiene(await rOpenReq.text(), "open GET /request", { allowTrackBInquiryRate: true });

      const rOpenRead = await fetch(`${baseUrl}/editions/rosedale/01`);
      assert.equal(rOpenRead.status, 200);
      assert.match(rOpenRead.headers.get("x-robots-tag") ?? "", /noindex,\s*nofollow/i);

      // Unknown/invalid edition, issue, and asset paths still return 404
      for (const badPath of ["/editions/Rosedale!/01", "/editions/rosedale/bad!issue", "/editions/rosedale/01/does-not-exist.html", "/editions/unknown-pub/01/missing.css"]) {
        const rNotFound = await fetch(`${baseUrl}${badPath}`);
        assert.equal(rNotFound.status, 404, `${badPath} must return 404`);
        assert.match(rNotFound.headers.get("x-robots-tag") ?? "", /noindex,\s*nofollow/i);
      }

      // 2) Valid ?preview= token on /request still sets br_ed_preview cookie opportunistically, sends noindex
      const rReq = await fetch(`${baseUrl}/editions/rosedale/request?preview=draft-qa-secret-token&qr=lp-rosedale-01-sponsor-p11&br_click=testClick123456`);
      assert.equal(rReq.status, 200);
      assert.match(rReq.headers.get("x-robots-tag") ?? "", /noindex,\s*nofollow/i);
      const setCookie = rReq.headers.get("set-cookie") ?? "";
      assert.match(setCookie, /br_ed_preview=draft-qa-secret-token/);
      const reqHtml = await rReq.text();
      assertEditionIsolationAndHygiene(reqHtml, "GET /editions/rosedale/request", { allowTrackBInquiryRate: true });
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

test("mounted Rosedale 01 bundle: 64 active files, open 200/noindex with zero login wall, Three-Car Garage, share strip, OG cards, 404 on unknown/traversal", async () => {
  await freshDb();

  const bundleDir = path.resolve(process.cwd(), "src/editions/rosedale/01");
  const walk = (dir: string, rel = ""): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((ent) => {
      const next = rel ? `${rel}/${ent.name}` : ent.name;
      return ent.isDirectory() ? walk(path.join(dir, ent.name), next) : [next];
    });
  const allFiles = walk(bundleDir).sort();
  assert.equal(allFiles.length, 64, "mounted Rosedale 01 bundle must contain 64 active files (48 + 7 permanent QR SVGs + 4 escape photos + three-car-garage.html + 4 garage photos)");
  for (const img of [
    "escape-parrot-cay.jpg",
    "escape-faena-miami.jpg",
    "escape-palm-heights.jpg",
    "escape-nekajui.jpg",
    "garage-model-3.jpg",
    "garage-911-gt3.jpg",
    "garage-964-targa.jpg",
    "garage-model-x.jpg",
  ]) {
    assert.equal(allFiles.includes(`assets/img/${img}`), true, `missing editorial photo assets/img/${img}`);
  }
  for (const code of [
    "birch-rs01-cj-escapes",
    "birch-rs01-cj-home",
    "birch-rs01-club-back",
    "birch-rs01-survey",
    "birch-rs01-blind-table",
    "birch-rs01-partner-obc",
    "birch-rs01-cover-digital",
  ]) {
    assert.equal(allFiles.includes(`assets/qr/${code}.svg`), true, `missing static QR asset assets/qr/${code}.svg`);
  }
  assert.equal(allFiles.includes("robots.txt"), false);
  assert.equal(allFiles.includes("vercel.json"), false);
  assert.equal(allFiles.includes("the-exchange-data-nuts.html"), false);
  assert.equal(allFiles.includes("the-exchange.html"), true);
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
    "the-exchange.html",
    "three-car-garage.html",
    "birch-reserve-home.html",
    "survey.html",
  ];

  const prevToken = process.env.EDITIONS_PREVIEW_TOKEN;
  const prevPublic = process.env.EDITIONS_PUBLIC_ENABLED;
  process.env.EDITIONS_PREVIEW_TOKEN = "rosedale-v31-token";
  delete process.env.EDITIONS_PUBLIC_ENABLED;

  try {
    await withServer(async (baseUrl) => {
      // 1) Open with zero login or preview token -> 200 + X-Robots-Tag: noindex, nofollow on pages, assets, and /live
      for (const rel of ["", "one-rosedale.html", "birch-reserve-home.html", "survey.html", "styles.css", "site.js", "assets/img/bark.jpg", "assets/img/og-survey.png", "assets/fonts/BodH-500.ttf", "live"]) {
        const url = rel ? `${baseUrl}/editions/rosedale/01/${rel}` : `${baseUrl}/editions/rosedale/01`;
        const r = await fetch(url);
        assert.equal(r.status, 200, `open unauthenticated ${url} must return 200`);
        assert.match(r.headers.get("x-robots-tag") ?? "", /noindex,\s*nofollow/i);
      }

      // 1b) Contributor social-share & recruitment strip in site.js and styles.css (plus hard guardrails)
      const rSiteJs = await fetch(`${baseUrl}/editions/rosedale/01/site.js`);
      assert.equal(rSiteJs.status, 200);
      assert.match(rSiteJs.headers.get("x-robots-tag") ?? "", /noindex,\s*nofollow/i);
      const siteJs = await rSiteJs.text();
      assert.doesNotThrow(() => new vm.Script(siteJs), "site.js must parse cleanly as JavaScript");
      for (const token of [
        "SHARE THIS FEATURE",
        "Copy Link",
        "Copied",
        "Share on X",
        "Share on LinkedIn",
        "Local specialist or owner?",
        "Write for The Birch",
        "/thebirch/rosedale/request?track=specialist_contributor",
        "one-rosedale",
        "48-hours-north",
        "move-and-recover",
        "the-table",
        "the-split-after-nine",
        "the-exchange",
        "three-car-garage",
      ]) {
        assert.ok(siteJs.includes(token), `site.js must include ${token}`);
      }
      assert.equal(siteJs.includes("the-exchange-data-nuts"), false, "site.js must not reference removed the-exchange-data-nuts slug");
      assert.equal(siteJs.includes("/_vercel/insights/script.js"), false, "site.js must not inject /_vercel/insights/script.js");

      const rStylesCss = await fetch(`${baseUrl}/editions/rosedale/01/styles.css`);
      assert.equal(rStylesCss.status, 200);
      assert.match(rStylesCss.headers.get("x-robots-tag") ?? "", /noindex,\s*nofollow/i);
      const stylesCss = await rStylesCss.text();
      for (const cssToken of [
        ".article-share-wrap",
        ".article-share-strip",
        ".article-share-eyebrow",
        ".article-share-btn",
        ".article-share-btn.is-copied",
        ".article-share-cta",
        "min-height:44px",
      ]) {
        assert.ok(stylesCss.includes(cssToken), `styles.css must style ${cssToken}`);
      }
      for (const [label, text] of [["site.js", siteJs], ["styles.css", stylesCss]] as const) {
        assert.doesNotMatch(text, /\b(Scale Health|CHI|SBG|RDGDH|Mullet Realty|Friday|Randy|Gordon|Founder)\b/i, `${label} must not contain banned names`);
        assert.doesNotMatch(text, /(?<![a-z-])Align(?![a-z-])/, `${label} must not mention Align`);
        assert.doesNotMatch(text, /\b(exclusive|mock|Quiet Intel|Hi there)\b/i, `${label} must not contain forbidden copy`);
        assert.doesNotMatch(text, /[—–]/, `${label} must not contain em or en dashes`);
      }

      // 2) All 9 HTML pages serve 200 without auth, have unique titles/descriptions, and pass strict copy/link hygiene
      const hdrs = { "x-editions-preview": "rosedale-v31-token" };
      const uniqueTitles = new Set<string>();
      const uniqueDescriptions = new Set<string>();
      for (const page of htmlPages) {
        const url = page ? `${baseUrl}/editions/rosedale/01/${page}` : `${baseUrl}/editions/rosedale/01`;
        const r = await fetch(url);
        assert.equal(r.status, 200, `${url} must return 200 without preview token`);
        assert.match(r.headers.get("content-type") ?? "", /text\/html/i);
        assert.match(r.headers.get("x-robots-tag") ?? "", /noindex,\s*nofollow/i);
        const pageHtml = await r.text();
        assertMountedEditionHygiene(pageHtml, url);
        assert.doesNotMatch(
          pageHtml,
          /the-exchange-data-nuts|data-nuts|Data Nuts|Personalized Health|Longevity Dashboard|resting heart rate|Lab checklist|Health Data/i,
          `${url}: must not contain removed Longevity Dashboard or Data Nuts copy/links`,
        );
        if (page !== "") {
          const title = pageHtml.match(/<title>([^<]+)<\/title>/i)?.[1] ?? "";
          const desc = pageHtml.match(/<meta name="description" content="([^"]+)">/i)?.[1] ?? "";
          uniqueTitles.add(title);
          uniqueDescriptions.add(desc);
        }
      }
      assert.equal(uniqueTitles.size, 10, "all 10 edition HTML pages must have unique titles");
      assert.equal(uniqueDescriptions.size, 10, "all 10 edition HTML pages must have unique meta descriptions");

      // Removed Longevity Dashboard / Data Nuts slug returns 404; renamed Real Estate / Exchange page links next to Three-Car Garage
      const rOldExchange = await fetch(`${baseUrl}/editions/rosedale/01/the-exchange-data-nuts.html`);
      assert.equal(rOldExchange.status, 404, "removed the-exchange-data-nuts.html must return 404");
      const rExchange = await fetch(`${baseUrl}/editions/rosedale/01/the-exchange.html`);
      assert.equal(rExchange.status, 200, "the-exchange.html must return 200");
      const exchangeHtml = await rExchange.text();
      assert.ok(exchangeHtml.includes('id="birch-index"'), "the-exchange.html must keep The Birch Index section");
      assert.ok(exchangeHtml.includes('id="buysell"'), "the-exchange.html must keep Buy / Sell section");
      assert.ok(exchangeHtml.includes('id="off-market"'), "the-exchange.html must keep Off-Market section");
      assert.ok(exchangeHtml.includes('href="/editions/rosedale/01/the-table.html"'), "the-exchange.html pager must link previous to Food & Drink");
      assert.ok(exchangeHtml.includes('href="/editions/rosedale/01/three-car-garage.html"'), "the-exchange.html pager must link next to Three-Car Garage");

      // Three-Car Garage feature page: verified specs, 964 Targa SVG annual point-benchmark chart, 4 local CC photos, pager chain
      const rGarage = await fetch(`${baseUrl}/editions/rosedale/01/three-car-garage.html`);
      assert.equal(rGarage.status, 200, "three-car-garage.html must return 200 without auth");
      assert.match(rGarage.headers.get("x-robots-tag") ?? "", /noindex,\s*nofollow/i);
      const garageHtml = await rGarage.text();
      for (const token of [
        "The Three-Car Garage",
        "Tesla Model 3 Performance",
        "3.1 s",
        "505 km",
        "262 km/h",
        "CAD $74,990",
        "Night Reality View",
        "FSD v15",
        "Grok",
        "Porsche 911 GT3",
        "503 hp",
        "9,000 rpm",
        "CAD $245,300",
        "Vintage 964 Targa",
        "USD $112,000",
        "USD $85,000",
        "USD $139,000",
        "annual point benchmarks",
        "Tesla Model X",
        "Falcon Wing",
        "/editions/rosedale/01/assets/img/garage-model-3.jpg",
        "/editions/rosedale/01/assets/img/garage-911-gt3.jpg",
        "/editions/rosedale/01/assets/img/garage-964-targa.jpg",
        "/editions/rosedale/01/assets/img/garage-model-x.jpg",
        'href="/editions/rosedale/01/the-exchange.html"',
        'href="/editions/rosedale/01/birch-reserve-home.html"',
      ]) {
        assert.ok(garageHtml.includes(token), `three-car-garage.html missing "${token}"`);
      }
      assert.match(garageHtml, /<svg\b[^>]*aria-label="Annual point benchmarks for Vintage 964 Targa/, "three-car-garage.html must render inline SVG chart for 964 Targa");
      for (const gImg of ["garage-model-3.jpg", "garage-911-gt3.jpg", "garage-964-targa.jpg", "garage-model-x.jpg"]) {
        const rGImg = await fetch(`${baseUrl}/editions/rosedale/01/assets/img/${gImg}`);
        assert.equal(rGImg.status, 200, `${gImg} must return 200`);
        assert.match(rGImg.headers.get("content-type") ?? "", /image\/jpeg/i);
        assert.ok((await rGImg.arrayBuffer()).byteLength > 80_000, `${gImg} must serve full JPEG payload`);
      }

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

      // Upgraded Escapes page (48-hours-north.html URL preserved) with 4 nonstop YYZ stays, verified credits, fare table, and preserved Calm Joints + QR
      const rEscapes = await fetch(`${baseUrl}/editions/rosedale/01/48-hours-north.html`, { headers: hdrs });
      const escapesHtml = await rEscapes.text();
      assert.doesNotMatch(escapesHtml, /Vett|Scandinave|Blue Mountain|Horseshoe Valley|Nordic Spa|48 Hours North|Weekend Trips North/i, "48-hours-north.html must not contain retired Ontario spa copy");
      for (const expected of [
        "/editions/rosedale/01/assets/img/escape-parrot-cay.jpg",
        "/editions/rosedale/01/assets/img/escape-faena-miami.jpg",
        "/editions/rosedale/01/assets/img/escape-palm-heights.jpg",
        "/editions/rosedale/01/assets/img/escape-nekajui.jpg",
        "Courtesy of COMO Hotels and Resorts",
        "Courtesy of Faena Miami Beach",
        "Courtesy of Palm Heights",
        "Courtesy of Nekajui, a Ritz-Carlton Reserve",
        "https://www.comohotels.com/turks-and-caicos/como-parrot-cay",
        "https://www.faena.com/miami-beach",
        "https://palmheights.com/",
        "https://www.ritzcarlton.com/en/hotels/lirrz-nekajui-a-ritz-carlton-reserve/overview/",
        "https://www.lesereno.com/",
        "YYZ-PLS",
        "YYZ-MIA",
        "YYZ-GCM",
        "YYZ-LIR",
        "YYZ-SJO",
        'href="/v1/ads/qr/birch-rs01-cj-escapes"',
        'src="/editions/rosedale/01/assets/qr/birch-rs01-cj-escapes.svg"',
      ]) {
        assert.ok(escapesHtml.includes(expected), `48-hours-north.html missing "${expected}"`);
      }
      for (const escImg of [
        "escape-parrot-cay.jpg",
        "escape-faena-miami.jpg",
        "escape-palm-heights.jpg",
        "escape-nekajui.jpg",
      ]) {
        const rEscImg = await fetch(`${baseUrl}/editions/rosedale/01/assets/img/${escImg}`, { headers: hdrs });
        assert.equal(rEscImg.status, 200, `${escImg} must return 200`);
        assert.match(rEscImg.headers.get("content-type") ?? "", /image\/jpeg/i);
        assert.ok((await rEscImg.arrayBuffer()).byteLength > 100_000, `${escImg} must serve full JPEG payload`);
      }

      const rCoverCheck = await fetch(`${baseUrl}/editions/rosedale/01`, { headers: hdrs });
      const coverCheckHtml = await rCoverCheck.text();
      assert.doesNotMatch(coverCheckHtml, /48 Hours North|48 Hours in the Birches|Weekend Trips North|Escapes North|Vett|Scandinave|Blue Mountain/i, "index.html must not contain stale Ontario spa teasers");
      assert.ok(coverCheckHtml.includes("The Winter Escape Issue · Cover story"), "index.html must display The Winter Escape Issue · Cover story eyebrow");
      assert.ok(coverCheckHtml.includes("Four Nonstop Escapes"), "index.html must tease Four Nonstop Escapes");
      assert.ok(coverCheckHtml.includes('href="/editions/rosedale/01/three-car-garage.html"'), "index.html must link Three-Car Garage");
      assert.ok(coverCheckHtml.includes("/editions/rosedale/01/assets/img/escape-parrot-cay.jpg"), "index.html must feature escape-parrot-cay.jpg");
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
      assert.doesNotMatch(cssText, /\.dn\b|\.tilebar\b|\.labcard\b|\.labs\b|\.tiles\b/i, "styles.css must not contain removed Longevity Dashboard styles");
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
        ["birch-reserve-home.html", '<div class="adlabel"><span class="dot em"></span>Sponsored</div>'],
      ] as const) {
        const r = await fetch(`${baseUrl}/editions/rosedale/01/${page}`, { headers: hdrs });
        const body = await r.text();
        assert.ok(body.includes(calmHref), `${page}: must wrap Calm Joints card in UTM link`);
        assert.ok(body.includes("/editions/rosedale/01/assets/img/calm-joints-card.jpg"), `${page}: must use calm-joints-card.jpg`);
        assert.ok(body.includes(expectedLabel), `${page}: must use Sponsored disclosure label`);
      }

      // Verify balanced 3x3 explore grid on index.html (9 .xc cards including Three-Car Garage, zero .xc.wide, no duplicate Directory heading)
      const rCover = await fetch(`${baseUrl}/editions/rosedale/01`, { headers: hdrs });
      const coverHtml = await rCover.text();
      assert.equal((coverHtml.match(/class="xc\b/g) ?? []).length, 9, "index.html must render 9 explore cards");
      assert.doesNotMatch(coverHtml, /class="xc\s+wide"/, "cards must not have wide class so desktop grid is 3x3");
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

      // 4) Path traversal and unknown assets/issues return 404
      const rTrav = await fetch(`${baseUrl}/editions/rosedale/01/..%2F..%2Fpackage.json`);
      assert.equal(rTrav.status, 404);
      const rMissingAsset = await fetch(`${baseUrl}/editions/rosedale/01/assets/img/does-not-exist.jpg`);
      assert.equal(rMissingAsset.status, 404);
      const rBadIssue = await fetch(`${baseUrl}/editions/rosedale/issue-999/one-rosedale.html`);
      assert.equal(rBadIssue.status, 404);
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

test("birchreserve.net discovery: top nav, footer, homepage card, and /agencies banner link cleanly to The Birch with zero banned terms", () => {
  const rolloutPath = path.resolve(process.cwd(), "../clinichub-media/src/components/br/neighbourhood-rollout.tsx");
  const homePath = path.resolve(process.cwd(), "../clinichub-media/src/pages/br/home.tsx");
  const layoutPath = path.resolve(process.cwd(), "../clinichub-media/src/components/layout.tsx");
  const agenciesPath = path.resolve(process.cwd(), "../clinichub-media/src/pages/br/agencies.tsx");
  const rolloutSrc = fs.readFileSync(rolloutPath, "utf8");
  const homeSrc = fs.readFileSync(homePath, "utf8");
  const layoutSrc = fs.readFileSync(layoutPath, "utf8");
  const agenciesSrc = fs.readFileSync(agenciesPath, "utf8");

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

  // Three clear discovery CTAs on homepage card: Preview Issue 01, View Media Kit, Request a Place
  const hrefs = [...rolloutSrc.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(
    hrefs,
    ["/thebirch/rosedale", "/thebirch/media-kit", "/thebirch/rosedale/request"],
    "rollout card must expose Preview Issue 01, View Media Kit, and Request a Place links",
  );
  assert.ok(rolloutSrc.includes("Preview Issue 01"), "rollout card must label Preview Issue 01");
  assert.ok(rolloutSrc.includes("View Media Kit"), "rollout card must label View Media Kit");
  assert.ok(rolloutSrc.includes("Request a Place"), "rollout card must label Request a Place");
  assert.ok(rolloutSrc.includes('data-testid="home-rollout-preview"'), "rollout card must include home-rollout-preview testid");
  assert.ok(rolloutSrc.includes('data-testid="home-rollout-media-kit"'), "rollout card must include home-rollout-media-kit testid");
  assert.ok(rolloutSrc.includes('data-testid="home-rollout-cta"'), "rollout card must include home-rollout-cta testid");
  for (const hex of ["#FAF9F6", "#0F172A", "#00B863", "#0091DA", "#94A3B8", "#64748B"]) {
    assert.ok(rolloutSrc.includes(hex), `rollout card must use palette token ${hex}`);
  }
  assert.doesNotMatch(
    rolloutSrc,
    /scale\s*health|scalehealth|\bexclusive\b|\balign\b|\bchi\b|clairvoyant|mullet\s*realty|\bgordon\b|\bullman\b|\brandy\b|\bgilling\b|\bfounder\b|affluent|well-heeled|\$190|\$490|\$1,?900|\$10k|rate\s*card|checkout|house[\s_-]*ad|house\s*partner|our\s*brand|\/v1\/ads\/c|—|–/i,
    "rollout block must contain zero banned terms, hype, pricing, or em/en dashes",
  );

  // Top nav + footer discovery links in layout.tsx
  assert.match(layoutSrc, /href:\s*'\/thebirch\/rosedale',\s*label:\s*'The Birch'/);
  assert.match(layoutSrc, /label:\s*'The Birch',\s*items:/);
  assert.match(layoutSrc, /href:\s*'\/thebirch\/rosedale',\s*label:\s*'The Birch, Rosedale'/);
  assert.match(layoutSrc, /href:\s*'\/thebirch\/media-kit',\s*label:\s*'Media Kit'/);
  assert.match(layoutSrc, /href:\s*'\/thebirch\/rosedale\/request',\s*label:\s*'Partner & Advertiser Inquiries'/);

  // /agencies top banner points The Birch sponsors to request-only pages while preserving existing ad-network flows
  assert.ok(agenciesSrc.includes('data-testid="agencies-the-birch-banner"'), "/agencies must include The Birch top banner");
  assert.ok(agenciesSrc.includes('href="/thebirch/media-kit"'), "/agencies banner must link to /thebirch/media-kit");
  assert.ok(agenciesSrc.includes('href="/thebirch/rosedale/request"'), "/agencies banner must link to /thebirch/rosedale/request");
});

test("hosted Media Kit (/thebirch/media-kit, /thebirch/rosedale/media-kit redirect, & /thebirch/rosedale/routes wrapper): public no-login, noindex, GPS route & drop proof embed, coverage map, demographics, flatplan, pilot disclosure, zero ad pricing or banned terms", async () => {
  await freshDb();

  assert.equal(
    PUBLIC_SITEMAP_PATHS.some((p) => p.includes("/thebirch")),
    false,
    "PUBLIC_SITEMAP_PATHS must not include /thebirch/media-kit or /thebirch/rosedale/routes",
  );

  const prevToken = process.env.EDITIONS_PREVIEW_TOKEN;
  const prevPublic = process.env.EDITIONS_PUBLIC_ENABLED;
  const prevIndex = process.env.EDITIONS_INDEX_ENABLED;
  process.env.EDITIONS_PREVIEW_TOKEN = "media-kit-gate-token";
  delete process.env.EDITIONS_PUBLIC_ENABLED;
  delete process.env.EDITIONS_INDEX_ENABLED;

  const BANNED_VISIBLE_RE =
    /scale\s*health|scalehealth|\balign\b|\bchi\b|\bsbg\b|silver\s*birch|\brdgdh\b|mullet\s*realty|\bmullet\b|\bclairvoyant\b|\bmedvibe\b|\bfriday\b|fridayapp\.org|\brandy\b|\bgordon\b|\bfounder\b|\bexclusive\b|\bmock\b|quiet\s*intel|house[\s_-]*ad|house\s*partner|our\s*brand|hi\s*there/i;

  try {
    await withServer(async (baseUrl) => {
      // 1) ZERO login / preview-token wall on /thebirch/media-kit & /thebirch/rosedale/routes (both with & without trailing slash)
      for (const p of ["/thebirch/media-kit", "/thebirch/media-kit/", "/thebirch/rosedale/routes", "/thebirch/rosedale/routes/"]) {
        const rOpen = await fetch(`${baseUrl}${p}`, { redirect: "manual" });
        assert.equal(rOpen.status, 200, `unauthenticated ${p} must return 200 with zero login wall`);
        assert.match(rOpen.headers.get("content-type") ?? "", /text\/html/i);
        assert.equal(rOpen.headers.get("x-robots-tag"), "noindex, nofollow", `${p} must send X-Robots-Tag: noindex, nofollow`);
      }

      // 2) /thebirch/rosedale/media-kit (and trailing slash) -> 302 to /thebirch/media-kit without auth/token preserving params
      for (const p of ["/thebirch/rosedale/media-kit", "/thebirch/rosedale/media-kit/"]) {
        const rRedir = await fetch(
          `${baseUrl}${p}?utm_source=birch&utm_medium=nav`,
          { redirect: "manual" },
        );
        assert.equal(rRedir.status, 302, `${p} must redirect 302 without auth`);
        assert.equal(rRedir.headers.get("x-robots-tag"), "noindex, nofollow");
        assert.equal(
          rRedir.headers.get("location"),
          "/thebirch/media-kit?utm_source=birch&utm_medium=nav",
        );
      }

      // 3) GET /thebirch/media-kit without auth/token -> 200 + noindex + full content, GPS route & drop proof, & strict hygiene
      const rKit = await fetch(`${baseUrl}/thebirch/media-kit`);
      assert.equal(rKit.status, 200);
      assert.match(rKit.headers.get("content-type") ?? "", /text\/html/i);
      assert.equal(rKit.headers.get("x-robots-tag"), "noindex, nofollow");
      const html = await rKit.text();
      const visible = html.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, " ");

      // Required content checks (GPS-Tracked Route & Drop Proof + Media Kit PDF Page 04)
      for (const expected of [
        '<meta name="robots" content="noindex,nofollow">',
        "Issue 01 · February 2027 · M4W &amp; M4T",
        // GPS-Tracked Route & Drop Proof section
        "GPS-TRACKED ROUTE &amp; DROP PROOF",
        "Our team drops them and we track it.",
        "Delivered by our own team, not left to chance. Every drop is GPS-tracked with block-level route proof, verified door counts, and QR scans by street so advertisers see where every copy lands.",
        "~1,881",
        "Core Rosedale ground doors, verified",
        "5,000",
        "Residential doors, Rosedale and Moore Park",
        "+1,000",
        "Business-strip copies on curated strips",
        "6,000",
        "Copies in total, Issue 01 pilot drop",
        '<iframe src="https://fridayapp.org/share/birch-rosedale/routes" title="The Birch, Rosedale GPS Route and Drop Proof Map" style="width:100%;height:780px;border:0;border-radius:12px;display:block;background:#0F172A" loading="lazy"></iframe>',
        'href="/thebirch/rosedale/routes"',
        "Open full-screen route map",
        "472 doors walked (11.5 km)",
        "3.4% door QR scan rate",
        "26 total QR scans (16 door, 10 web)",
        "Field verification from a separate Toronto door-drop pilot using the same GPS logging and QR tracking stack. Not Issue 01 Rosedale results.",
        // Existing Media Kit core sections
        "1,000",
        "70/30 20-page flatplan",
        "Tier 01",
        "Tier 02",
        "Tier 03",
        "Tier 04",
        "/v1/ads/qr/:code",
        "/ads/embed.js",
        "/ads/px.js",
        "br_click",
        "30-day",
        // Page 04 headline KPIs (TRREB MLS detached home sale price + 2021 Census) + full 2021 Census comparison table (M4W | M4T | Rosedale-Moore Park)
        "Who lives here, and who trades here",
        "$4.3M",
        "average detached home sale price, Rosedale-Moore Park",
        "TRREB MLS, C09, 12 months Dec 2025 to Nov 2026, 85 detached sales; median $3.55M; Nov 2026 avg $4.43M.",
        "Average dwelling value (all owner-occupied)",
        "Why the 2021 Census dwelling value ($2.66M) is lower:",
        "all owner-occupied dwellings in Rosedale-Moore Park, including 6,365 apartments and condos (which average roughly $800K to $890K and pull the blended number down). The Birch distributes to ground-level freehold doors.",
        "TRREB MLS® System / Market Watch (District C09, Rosedale-Moore Park, Dec 2025 to Nov 2026; 85 detached sales, compiled via Valery/WOWA/TRREB C09 reports)",
        "$292K",
        "$290K",
        "$334K",
        "$104K",
        "$114K",
        "$122K",
        "56.0%",
        "49.2%",
        "57.6%",
        "44.0%",
        "50.7%",
        "42.4%",
        "$2.55M",
        "$2.27M",
        "$2.66M",
        "2,005",
        "1,720",
        "3,490",
        "6,070",
        "3,375",
        "6,365",
        "15,296",
        "10,332",
        "20,080",
        "25,628",
        "8,071",
        "5,099",
        "9,879",
        "44.8",
        "46.8",
        "50.0",
        "68.3%",
        "66.3%",
        "66.9%",
        "1.9",
        "2.0",
        "Statistics Canada, 2021 Census of Population, FSA profiles for M4W and M4T",
        "City of Toronto Neighbourhood Profiles 2021, Rosedale-Moore Park (98)",
        // Page 04 verified OpenStreetMap mapped venues (25 December 2026, deduplicated)
        "Approximate local businesses, M4W and M4T",
        "167",
        "78",
        "Restaurants, cafes and bakeries",
        "21",
        "Dental, optometry and medical",
        "20",
        "Boutiques, home and design",
        "16",
        "Salons, spas and beauty",
        "Grocery and specialty food",
        "10",
        "Fitness, pilates and studios",
        "6",
        "Veterinary and pet",
        "OpenStreetMap via Overpass API, 25 December 2026, deduplicated",
        // Page 04 real-boundary map legend items
        "Rosedale-Moore Park (City neighbourhood 98)",
        "Business strips",
        "Cemetery",
        "M4W",
        "M4T",
        'href="/thebirch/rosedale/request"',
        'href="/thebirch/rosedale"',
        'href="/"',
      ]) {
        assert.ok(html.includes(expected), `/thebirch/media-kit missing expected content: ${expected}`);
      }
      for (const hex of ["#00B863", "#0091DA", "#FAF9F6", "#0F172A", "#94A3B8", "#64748B"]) {
        assert.ok(html.includes(hex), `/thebirch/media-kit must include palette token ${hex}`);
      }
      assert.match(
        html,
        /<svg class="mk-map-svg"[^>]*viewBox="0 0 560 470"/,
        "/thebirch/media-kit must render real-boundary Statistics Canada / City of Toronto vector SVG map",
      );
      assert.doesNotMatch(html, /font-family="KPx|font-family="KFr/, "/thebirch/media-kit map SVG must not use broken PDF font aliases");
      assert.doesNotMatch(
        html,
        /300\+\s*approximate|180 to 240|40 to 60|60 to 90/i,
        "/thebirch/media-kit must not include rough unverified corridor estimates",
      );

      // Headline KPI strip must show $4.3M detached average (not $2.66M blended all-dwellings Census value)
      const kpiStripMatch = html.match(/<div class="mk-kpi-strip"[\s\S]*?<\/div>\s*<p class="mk-kpi-note">/);
      assert.ok(kpiStripMatch, "/thebirch/media-kit must render .mk-kpi-strip followed by .mk-kpi-note");
      assert.ok(kpiStripMatch[0].includes("$4.3M"), "headline KPI strip must show $4.3M detached average");
      assert.equal(kpiStripMatch[0].includes("$2.66M"), false, "headline KPI strip must not show $2.66M all-dwellings value");

      // Strict hygiene: ONLY verified TRREB MLS C09 detached + 2021 Census + condo context dollar figures allowed; zero ad pricing or rate cards
      const dollarMatches = [...visible.matchAll(/\$[0-9][0-9.,A-Za-z]*/g)].map((m) => m[0].replace(/[.,]+$/, ""));
      assert.deepEqual(
        dollarMatches,
        [
          "$334K",
          "$4.3M",
          "$3.55M",
          "$4.43M",
          "$292K",
          "$290K",
          "$334K",
          "$104K",
          "$114K",
          "$122K",
          "$2.55M",
          "$2.27M",
          "$2.66M",
          "$2.66M",
          "$800K",
          "$890K",
        ],
        `/thebirch/media-kit must contain only verified TRREB MLS C09 detached and 2021 Census $ figures, found: ${dollarMatches.join(", ")}`,
      );
      assert.doesNotMatch(html, /\$190|\$490|\$133|\$344|\$1,?900|\$10k|test pilot|rate card|starting at|add to cart|\/buy\b/i, "/thebirch/media-kit must contain zero ad pricing or checkout copy");
      assert.doesNotMatch(html, /\/v1\/ads\/c\b/i, "/thebirch/media-kit must contain zero /v1/ads/c links");
      assert.doesNotMatch(html, /—|–|&mdash;|&ndash;/i, "/thebirch/media-kit must contain zero em/en dashes");
      assert.doesNotMatch(visible, BANNED_VISIBLE_RE, "/thebirch/media-kit visible copy must contain zero banned terms");

      // 4) GET /thebirch/rosedale/routes without auth/token -> 200 + noindex + slim top bar + full-viewport iframe + strict hygiene
      const rRoutes = await fetch(`${baseUrl}/thebirch/rosedale/routes`);
      assert.equal(rRoutes.status, 200);
      assert.match(rRoutes.headers.get("content-type") ?? "", /text\/html/i);
      assert.equal(rRoutes.headers.get("x-robots-tag"), "noindex, nofollow");
      const routesHtml = await rRoutes.text();
      const routesVisible = routesHtml
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<[^>]+>/g, " ");

      for (const expected of [
        '<meta name="robots" content="noindex,nofollow">',
        'href="/thebirch/media-kit"',
        "Birch Reserve",
        "The Birch,",
        "Rosedale",
        'src="https://fridayapp.org/share/birch-rosedale/routes"',
        "calc(100dvh - 56px)",
      ]) {
        assert.ok(routesHtml.includes(expected), `/thebirch/rosedale/routes missing expected content: ${expected}`);
      }
      for (const hex of ["#00B863", "#0091DA", "#FAF9F6", "#0F172A", "#94A3B8", "#64748B"]) {
        assert.ok(routesHtml.includes(hex), `/thebirch/rosedale/routes must include palette token ${hex}`);
      }
      assert.doesNotMatch(routesHtml, /—|–|&mdash;|&ndash;/i, "/thebirch/rosedale/routes must contain zero em/en dashes");
      assert.doesNotMatch(routesVisible, BANNED_VISIBLE_RE, "/thebirch/rosedale/routes visible copy must contain zero banned terms");

      // 5) Even when EDITIONS_PREVIEW_TOKEN is completely unset, both routes stay 200 + noindex, nofollow
      delete process.env.EDITIONS_PREVIEW_TOKEN;
      for (const p of ["/thebirch/media-kit", "/thebirch/rosedale/routes"]) {
        const rNoTok = await fetch(`${baseUrl}${p}`);
        assert.equal(rNoTok.status, 200, `${p} must return 200 even when EDITIONS_PREVIEW_TOKEN is unset`);
        assert.equal(rNoTok.headers.get("x-robots-tag"), "noindex, nofollow");
      }

      // 6) Even when EDITIONS_PUBLIC_ENABLED=true & EDITIONS_INDEX_ENABLED=true, both routes stay noindex, nofollow
      process.env.EDITIONS_PUBLIC_ENABLED = "true";
      process.env.EDITIONS_INDEX_ENABLED = "true";
      for (const p of ["/thebirch/media-kit", "/thebirch/rosedale/routes"]) {
        const rPub = await fetch(`${baseUrl}${p}`);
        assert.equal(rPub.status, 200);
        assert.equal(rPub.headers.get("x-robots-tag"), "noindex, nofollow", `${p} must always send noindex, nofollow`);
      }

      // 7) Bidirectional navigation check: /editions/rosedale/request links back to /thebirch/media-kit
      const rReq = await fetch(`${baseUrl}/editions/rosedale/request`);
      assert.equal(rReq.status, 200);
      const reqHtml = await rReq.text();
      assert.ok(reqHtml.includes('href="/thebirch/media-kit"'), "/editions/rosedale/request must link to /thebirch/media-kit");
    });
  } finally {
    if (prevToken === undefined) delete process.env.EDITIONS_PREVIEW_TOKEN;
    else process.env.EDITIONS_PREVIEW_TOKEN = prevToken;
    if (prevPublic === undefined) delete process.env.EDITIONS_PUBLIC_ENABLED;
    else process.env.EDITIONS_PUBLIC_ENABLED = prevPublic;
    if (prevIndex === undefined) delete process.env.EDITIONS_INDEX_ENABLED;
    else process.env.EDITIONS_INDEX_ENABLED = prevIndex;
  }
});

test("clean lowercase URL aliases (/thebirch, /thebirch/rosedale, /thebirch/rosedale/survey, /thebirch/rosedale/request open no-login): noindex + 302 preserving query + UTM params", async () => {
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
      // 1) Issue & survey aliases are open with ZERO login/preview token and ALWAYS send noindex, nofollow
      for (const p of ["/thebirch", "/thebirch/", "/thebirch/rosedale", "/thebirch/rosedale/"]) {
        const rOpen = await fetch(`${baseUrl}${p}`, { redirect: "manual" });
        assert.equal(rOpen.status, 302, `open ${p} must redirect 302 without login or preview token`);
        assert.match(rOpen.headers.get("x-robots-tag") ?? "", /noindex,\s*nofollow/i);
        assert.equal(rOpen.headers.get("location"), "/editions/rosedale/01");

        const rFollowed = await fetch(`${baseUrl}${p}`);
        assert.equal(rFollowed.status, 200, `open ${p} followed must return 200 without auth`);
        assert.match(rFollowed.headers.get("x-robots-tag") ?? "", /noindex,\s*nofollow/i);
      }

      for (const p of ["/thebirch/rosedale/survey", "/thebirch/rosedale/survey/"]) {
        const rOpenSurvey = await fetch(`${baseUrl}${p}`, { redirect: "manual" });
        assert.equal(rOpenSurvey.status, 302, `open ${p} must redirect 302 without login or preview token`);
        assert.match(rOpenSurvey.headers.get("x-robots-tag") ?? "", /noindex,\s*nofollow/i);
        assert.equal(rOpenSurvey.headers.get("location"), "/editions/rosedale/01/survey.html");

        const rFollowedSurvey = await fetch(`${baseUrl}${p}`);
        assert.equal(rFollowedSurvey.status, 200, `open ${p} followed must return 200 without auth`);
        assert.match(rFollowedSurvey.headers.get("x-robots-tag") ?? "", /noindex,\s*nofollow/i);
      }

      // 1b) /thebirch/rosedale/request (and trailing slash) is open with ZERO login/preview token and ALWAYS sends noindex, nofollow
      for (const p of ["/thebirch/rosedale/request", "/thebirch/rosedale/request/"]) {
        const rOpenAlias = await fetch(`${baseUrl}${p}?qr=birch-rs01-partner-obc&utm_source=thebirch`, { redirect: "manual" });
        assert.equal(rOpenAlias.status, 302, `open ${p} must redirect 302 without login or preview token`);
        assert.match(rOpenAlias.headers.get("x-robots-tag") ?? "", /noindex,\s*nofollow/i);
        assert.equal(
          rOpenAlias.headers.get("location"),
          "/editions/rosedale/request?qr=birch-rs01-partner-obc&utm_source=thebirch",
        );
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

      // 2b) /thebirch/rosedale/request (and trailing slash) -> 302 to /editions/rosedale/request preserving query + UTM params
      for (const p of ["/thebirch/rosedale/request", "/thebirch/rosedale/request/"]) {
        const rReqAlias = await fetch(
          `${baseUrl}${p}?preview=alias-gate-token&qr=birch-rs01-partner-obc&br_click=obcClick123456&utm_source=thebirch&utm_medium=print_qr&utm_campaign=rosedale-01&utm_content=p20-partner-obc`,
          { redirect: "manual" },
        );
        assert.equal(rReqAlias.status, 302, `${p} with valid ?preview= must redirect 302`);
        assert.match(rReqAlias.headers.get("x-robots-tag") ?? "", /noindex,\s*nofollow/i);
        assert.equal(
          rReqAlias.headers.get("location"),
          "/editions/rosedale/request?preview=alias-gate-token&qr=birch-rs01-partner-obc&br_click=obcClick123456&utm_source=thebirch&utm_medium=print_qr&utm_campaign=rosedale-01&utm_content=p20-partner-obc",
        );
        const setCookies = rReqAlias.headers.getSetCookie ? rReqAlias.headers.getSetCookie() : [rReqAlias.headers.get("set-cookie") ?? ""];
        assert.ok(setCookies.some((c) => c.includes("br_ed_preview=alias-gate-token") && c.includes("Path=/")));
        assert.ok(setCookies.some((c) => c.includes("br_ed_qr=birch-rs01-partner-obc")));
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

      const rReqNoAuth = await fetch(
        `${baseUrl}/thebirch/rosedale/request?qr=birch-rs01-partner-obc&utm_source=thebirch&utm_medium=print_qr&utm_campaign=rosedale-01&utm_content=p20-partner-obc`,
        { redirect: "manual" },
      );
      assert.equal(rReqNoAuth.status, 302);
      assert.match(rReqNoAuth.headers.get("x-robots-tag") ?? "", /noindex,\s*nofollow/i);
      assert.equal(
        rReqNoAuth.headers.get("location"),
        "/editions/rosedale/request?qr=birch-rs01-partner-obc&utm_source=thebirch&utm_medium=print_qr&utm_campaign=rosedale-01&utm_content=p20-partner-obc",
      );

      // 4) Following the redirect with cookie lands cleanly on canonical /editions/rosedale/01 (200)
      const rFollow = await fetch(`${baseUrl}/thebirch/rosedale`, {
        headers: { cookie: "br_ed_preview=alias-gate-token" },
      });
      assert.equal(rFollow.status, 200);
      assert.match(rFollow.url, /\/editions\/rosedale\/01$/);
      assert.match(rFollow.headers.get("x-robots-tag") ?? "", /noindex/i);
      assert.match(await rFollow.text(), /The Birch,\s*<\/span><span class="l2">Rosedale/);

      // 4b) Following /thebirch/rosedale/request WITHOUT any cookie or token lands cleanly on /editions/rosedale/request (200) with attribution + full hygiene
      const rFollowReq = await fetch(
        `${baseUrl}/thebirch/rosedale/request?qr=birch-rs01-partner-obc&br_click=obcFollow12345&utm_source=thebirch&utm_medium=print_qr&utm_campaign=rosedale-01&utm_content=p20-partner-obc`,
      );
      assert.equal(rFollowReq.status, 200);
      assert.match(rFollowReq.url, /\/editions\/rosedale\/request\?/);
      assert.match(rFollowReq.headers.get("x-robots-tag") ?? "", /noindex,\s*nofollow/i);
      const reqPageHtml = await rFollowReq.text();
      assertEditionIsolationAndHygiene(reqPageHtml, "GET /thebirch/rosedale/request -> /editions/rosedale/request", { allowTrackBInquiryRate: true });
      assert.match(reqPageHtml, /name="qr_code" value="birch-rs01-partner-obc"/);
      assert.match(reqPageHtml, /name="br_click" value="obcFollow12345"/);
      assert.match(reqPageHtml, /name="utm_source" value="thebirch"/);
      assert.match(reqPageHtml, /name="utm_medium" value="print_qr"/);
      assert.match(reqPageHtml, /name="utm_campaign" value="rosedale-01"/);
      assert.match(reqPageHtml, /kind:\s*"local_paper_request"/);
      assert.match(reqPageHtml, /fetch\("\/v1\/leads"/);
    });
  } finally {
    if (prevToken === undefined) delete process.env.EDITIONS_PREVIEW_TOKEN;
    else process.env.EDITIONS_PREVIEW_TOKEN = prevToken;
    if (prevPublic === undefined) delete process.env.EDITIONS_PUBLIC_ENABLED;
    else process.env.EDITIONS_PUBLIC_ENABLED = prevPublic;
  }
});

/** Independent ISO 18004 byte-mode QR decoder from an SVG <path d="M<x> <y>h1v1h-1z"/> matrix. */
function decodeByteModeQrSvg(svg: string): string {
  const vb = /viewBox="0 0 (\d+) (\d+)"/.exec(svg);
  assert.ok(vb, "SVG must have integer viewBox");
  const total = Number(vb[1]);
  assert.equal(total, Number(vb[2]), "QR viewBox must be square");
  const quiet = 4;
  const n = total - quiet * 2;
  assert.ok(n >= 21 && (n - 17) % 4 === 0, `unexpected QR dimension ${n}`);
  const ver = (n - 17) / 4;
  const pathMatch = /<path\b[^>]*\bd="([^"]+)"/.exec(svg);
  assert.ok(pathMatch, "QR SVG must contain module <path>");
  const dark: boolean[][] = Array.from({ length: n }, () => Array(n).fill(false));
  for (const m of pathMatch[1]!.matchAll(/M(\d+)\s+(\d+)h1v1h-1z/g)) {
    const x = Number(m[1]) - quiet;
    const y = Number(m[2]) - quiet;
    assert.ok(x >= 0 && x < n && y >= 0 && y < n, `module (${x},${y}) outside quiet zone`);
    dark[y]![x] = true;
  }

  // Read 15-bit format info around top-left finder, XOR with 101010000010010 (0x5412)
  const fmtCoords: Array<[number, number]> = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  let rawFmt = 0;
  for (const [r, c] of fmtCoords) rawFmt = (rawFmt << 1) | (dark[r]![c] ? 1 : 0);
  const fmt = rawFmt ^ 0x5412;
  const maskId = (fmt >> 10) & 0x7;

  // Mark function-pattern cells (finders + separators + timing + alignment + format + version)
  const fn: boolean[][] = Array.from({ length: n }, () => Array(n).fill(false));
  const markRect = (r0: number, c0: number, h: number, w: number) => {
    for (let r = Math.max(0, r0); r < Math.min(n, r0 + h); r++) {
      for (let c = Math.max(0, c0); c < Math.min(n, c0 + w); c++) fn[r]![c] = true;
    }
  };
  markRect(0, 0, 9, 9); // top-left finder + separator + format
  markRect(0, n - 8, 9, 8); // top-right finder + separator + format
  markRect(n - 8, 0, 8, 9); // bottom-left finder + separator + format + dark module
  for (let i = 0; i < n; i++) { fn[6]![i] = true; fn[i]![6] = true; } // timing patterns
  const ALIGN_POS: Record<number, number[]> = {
    2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34],
    7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50],
  };
  const centers = ALIGN_POS[ver] ?? [];
  for (const r of centers) {
    for (const c of centers) {
      if ((r === 6 && c === 6) || (r === 6 && c === n - 7) || (r === n - 7 && c === 6)) continue;
      markRect(r - 2, c - 2, 5, 5);
    }
  }
  if (ver >= 7) {
    markRect(0, n - 11, 6, 3);
    markRect(n - 11, 0, 3, 6);
  }

  const maskBit = (r: number, c: number): boolean => {
    switch (maskId) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: throw new Error(`bad mask ${maskId}`);
    }
  };

  // Traverse data bits in standard 2-column zigzag from bottom-right
  const bits: number[] = [];
  let upward = true;
  for (let col = n - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1;
    for (let step = 0; step < n; step++) {
      const r = upward ? n - 1 - step : step;
      for (const c of [col, col - 1]) {
        if (!fn[r]![c]) bits.push((dark[r]![c] !== maskBit(r, c)) ? 1 : 0);
      }
    }
    upward = !upward;
  }

  // Read raw interleaved codewords from the 2-column zigzag bitstream
  const rawBytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    let b = 0;
    for (let k = 0; k < 8; k++) b = (b << 1) | bits[i + k]!;
    rawBytes.push(b);
  }

  // De-interleave ISO 18004 RS data blocks for ECC-H (format bits 14..13 === 0b10 for H)
  const eccBits = (fmt >> 13) & 0x3;
  assert.equal(eccBits, 0b10, `expected ECC level H (10), got ${eccBits.toString(2)}`);
  const H_DATA_BLOCKS: Record<number, number[]> = {
    1: [9],
    2: [16],
    3: [13, 13],
    4: [9, 9, 9, 9],
    5: [11, 11, 12, 12],
    6: [15, 15, 15, 15],
    7: [13, 13, 13, 13, 14],
    8: [14, 14, 14, 14, 15, 15],
    9: [12, 12, 12, 12, 13, 13, 13, 13],
    10: [15, 15, 15, 15, 15, 15, 16, 16],
  };
  const blockLens = H_DATA_BLOCKS[ver];
  assert.ok(blockLens, `unsupported QR version ${ver}`);
  const blocks: number[][] = blockLens.map(() => []);
  const maxLen = Math.max(...blockLens);
  let idx = 0;
  for (let c = 0; c < maxLen; c++) {
    for (let b = 0; b < blockLens.length; b++) {
      if (c < blockLens[b]!) blocks[b]!.push(rawBytes[idx++]!);
    }
  }
  const dataBits: number[] = [];
  for (const byte of blocks.flat()) {
    for (let k = 7; k >= 0; k--) dataBits.push((byte >> k) & 1);
  }

  let cursor = 0;
  const readBits = (k: number) => {
    let v = 0;
    for (let i = 0; i < k; i++) v = (v << 1) | (dataBits[cursor++] ?? 0);
    return v;
  };
  const mode = readBits(4);
  assert.equal(mode, 0b0100, "expected ISO 18004 byte mode (0100)");
  const charCountBits = ver <= 9 ? 8 : 16;
  const len = readBits(charCountBits);
  const bytes = Buffer.alloc(len);
  for (let i = 0; i < len; i++) bytes[i] = readBits(8);
  return bytes.toString("utf8");
}

test("Issue 01 seeded permanent QR codes (all 7), real scannable SVG decoding, and zero placeholder SVGs", async () => {
  await freshDb();

  const expectedSeeds = [
    {
      code: "birch-rs01-cj-escapes",
      slotKey: "pub-rosedale-01.p06",
      kind: "sponsor",
      host: "calmjoints.org",
      pathname: "/",
      utmContent: "p06-escapes",
      locationLabel: "The Birch Rosedale 01 · Page 06 Escapes (Calm Joints)",
      internalQrParam: false,
    },
    {
      code: "birch-rs01-cj-home",
      slotKey: "pub-rosedale-01.p09",
      kind: "sponsor",
      host: "calmjoints.org",
      pathname: "/",
      utmContent: "p09-home",
      locationLabel: "The Birch Rosedale 01 · Page 09 Directory (Calm Joints)",
      internalQrParam: false,
    },
    {
      code: "birch-rs01-club-back",
      slotKey: "pub-rosedale-01.p12",
      kind: "reader",
      host: "birchreserve.net",
      pathname: "/thebirch/rosedale",
      utmContent: "p12-back",
      locationLabel: "The Birch Rosedale 01 · Page 12 Back Cover (The Birch Club)",
      internalQrParam: true,
    },
    {
      code: "birch-rs01-survey",
      slotKey: "pub-rosedale-01.p04",
      kind: "survey",
      host: "birchreserve.net",
      pathname: "/thebirch/rosedale/survey",
      utmContent: "p04-survey",
      locationLabel: "The Birch Rosedale 01 · Page 04 The Rosedale Survey",
      internalQrParam: true,
    },
    {
      code: "birch-rs01-blind-table",
      slotKey: "pub-rosedale-01.p10",
      kind: "reader",
      host: "birchreserve.net",
      pathname: "/editions/rosedale/01/the-table.html",
      utmContent: "p10-blind-table",
      locationLabel: "The Birch Rosedale 01 · Page 10 Blind Table Ballot",
      internalQrParam: true,
    },
    {
      code: "birch-rs01-partner-obc",
      slotKey: "pub-rosedale-01.p20",
      kind: "sponsor",
      host: "birchreserve.net",
      pathname: "/editions/rosedale/request",
      utmContent: "p20-partner-obc",
      locationLabel: "The Birch Rosedale 01 · Page 20 Back Cover (Business Inquiries)",
      internalQrParam: true,
    },
    {
      code: "birch-rs01-cover-digital",
      slotKey: "pub-rosedale-01.p01",
      kind: "reader",
      host: "birchreserve.net",
      pathname: "/thebirch/rosedale",
      utmContent: "p01-cover",
      locationLabel: "The Birch Rosedale 01 · Page 01 Cover (Digital Edition)",
      internalQrParam: true,
    },
  ] as const;

  // 1) Verify every static SVG asset on disk decodes independently to https://birchreserve.net/v1/ads/qr/:code
  const qrDir = path.resolve(process.cwd(), "src/editions/rosedale/01/assets/qr");
  for (const s of expectedSeeds) {
    const svgPath = path.join(qrDir, `${s.code}.svg`);
    assert.equal(fs.existsSync(svgPath), true, `missing SVG ${svgPath}`);
    const svg = fs.readFileSync(svgPath, "utf8");
    assert.match(svg, /^<svg\b[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.ok(svg.includes('fill="#FFFFFF"'), `${s.code}.svg must have white quiet zone`);
    assert.ok(svg.includes('fill="#0F172A"'), `${s.code}.svg must use #0F172A ink`);
    const decoded = decodeByteModeQrSvg(svg);
    assert.equal(decoded, `https://birchreserve.net/v1/ads/qr/${s.code}`, `${s.code}.svg decoded URL mismatch`);
    assert.doesNotMatch(decoded, /\/v1\/ads\/c/);
  }

  // 2) Verify all 7 seeded codes resolve via /v1/ads/qr/:code and /q/:code with preserved UTMs + br_click, bot filtering, no TTL
  await withServer(async (baseUrl, leads) => {
    let partnerObcClickId = "";
    for (const s of expectedSeeds) {
      const link = await store.getQrLink(s.code);
      assert.ok(link, `seeded QR ${s.code} must exist automatically on boot`);
      assert.equal(link.active, true);
      assert.equal(link.isTest, false);
      assert.equal(link.slotKey, s.slotKey);
      assert.equal(link.kind, s.kind);
      assert.equal(link.locationLabel, s.locationLabel);

      const r1 = await fetch(`${baseUrl}/v1/ads/qr/${s.code}`, { redirect: "manual", headers: { "user-agent": UA } });
      assert.equal(r1.status, 302, `/v1/ads/qr/${s.code} must 302`);
      const loc1 = new URL(r1.headers.get("location")!);
      assert.equal(loc1.hostname, s.host);
      assert.equal(loc1.pathname, s.pathname);
      assert.equal(loc1.searchParams.get("utm_source"), "thebirch");
      assert.equal(loc1.searchParams.get("utm_medium"), "print_qr");
      assert.equal(loc1.searchParams.get("utm_campaign"), "rosedale-01");
      assert.equal(loc1.searchParams.get("utm_content"), s.utmContent);
      const clickId = loc1.searchParams.get("br_click") ?? "";
      assert.ok(clickId.length >= 12, `${s.code} must append br_click`);
      if (s.code === "birch-rs01-partner-obc") partnerObcClickId = clickId;
      if (s.internalQrParam) {
        assert.equal(loc1.searchParams.get("qr"), s.code, `${s.code} internal redirect must preserve ?qr=`);
      }

      const rShort = await fetch(`${baseUrl}/q/${s.code}`, { redirect: "manual", headers: { "user-agent": UA } });
      assert.equal(rShort.status, 302, `/q/${s.code} must 302`);

      const rBot = await fetch(`${baseUrl}/v1/ads/qr/${s.code}`, { redirect: "manual", headers: { "user-agent": BOT_UA } });
      assert.equal(rBot.status, 302);
      assert.equal(new URL(rBot.headers.get("location")!).searchParams.get("br_click"), null);
    }

    // End-to-end partner OBC request attribution: POST /v1/leads preserves birch-rs01-partner-obc + br_click
    const rLead = await fetch(`${baseUrl}/v1/leads`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        kind: "local_paper_request",
        company: "Rosedale Apothecary",
        name: "Nadia Chen",
        email: "nadia@rosedaleapothecary.example.com",
        path: "/editions/rosedale/request",
        fields: {
          category: "Health & wellness",
          preferred_format: "both",
          consent: "true",
          qr_code: "birch-rs01-partner-obc",
          br_click: partnerObcClickId,
          pub_slug: "rosedale",
          pub_issue: "01",
        },
        utm: { utm_source: "thebirch", utm_medium: "print_qr", utm_campaign: "rosedale-01" },
      }),
    });
    assert.equal(rLead.status, 200);
    const stored = await leads.listBySource("local_paper_request", 10);
    assert.equal(stored.length, 1);
    assert.equal(stored[0]!.meta.qr, "birch-rs01-partner-obc");
    assert.equal(stored[0]!.meta.br_click, partnerObcClickId);

    // Unknown code still falls back 302 to reader edition (never 404)
    const rUnk = await fetch(`${baseUrl}/v1/ads/qr/birch-rs01-does-not-exist`, { redirect: "manual", headers: { "user-agent": UA } });
    assert.equal(rUnk.status, 302);
    assert.equal(new URL(rUnk.headers.get("location")!).pathname, "/editions/rosedale/01");
  });

  // 2 real scans per code (/v1/ads/qr + /q), bot excluded; plus 1 attributed partner-obc request
  const stats = await store.qrStatsByCode({ codes: expectedSeeds.map((x) => x.code) });
  for (const s of expectedSeeds) {
    assert.equal(stats.get(s.code)?.scans, 2, `${s.code} must record exactly 2 human scans`);
  }
  assert.equal(stats.get("birch-rs01-partner-obc")?.requests, 1, "birch-rs01-partner-obc must record 1 attributed request");

  // /live summary counts all 7 seeded active QR codes & their 14 scans
  const live = await store.getEditionLiveSummary("rosedale", "01");
  assert.equal(live.qr.activeCodes, 7);
  assert.equal(live.qr.totalScans, 14);
});

test("Issue 01 digital ad counter (/v1/ads/pub/event) separates digital impressions/clicks from print QR scans and stays opt-in", async () => {
  await freshDb();

  // 1) All 5 Calm Joints Issue 01 pages load /ads/embed.js + /ads/px.js + data-br-slot + data-br-pub-track
  const bundleDir = path.resolve(process.cwd(), "src/editions/rosedale/01");
  for (const [file, slot] of [
    ["index.html", "pub-rosedale-01.p01"],
    ["48-hours-north.html", "pub-rosedale-01.p06"],
    ["move-and-recover.html", "pub-rosedale-01.p07"],
    ["birch-reserve-home.html", "pub-rosedale-01.p09"],
    ["survey.html", "pub-rosedale-01.p04-survey"],
  ] as const) {
    const html = fs.readFileSync(path.join(bundleDir, file), "utf8");
    assert.ok(html.includes('<script async src="/ads/px.js"></script>'), `${file}: missing /ads/px.js`);
    assert.ok(html.includes('<script async src="/ads/embed.js"></script>'), `${file}: missing /ads/embed.js`);
    assert.ok(html.includes(`data-br-slot="${slot}"`), `${file}: missing data-br-slot="${slot}"`);
    assert.ok(html.includes('data-br-pub-track="calm_joints"'), `${file}: missing data-br-pub-track`);
    assert.ok(html.includes('data-br-pub-click="calm_joints"'), `${file}: missing data-br-pub-click`);
  }

  // 2) Reject non-publication slots (never touches real Scale hubs or marketing slots)
  const badHub = await recordPublicationEvent({ slot: "fit.dashboard", kind: "view", nonce: "nonce12345678", ua: UA });
  assert.equal(badHub.counted, false);
  assert.equal(badHub.reason, "invalid_slot");
  const badMkt = await recordPublicationEvent({ slot: "mkt-birch.media_kit", kind: "click", nonce: "nonce12345678", ua: UA });
  assert.equal(badMkt.counted, false);
  assert.equal(badMkt.reason, "invalid_slot");

  // 3) Bot filtered and dedupe enforced; digital views/clicks never inflate print QR scan counts
  const botView = await recordPublicationEvent({ slot: "pub-rosedale-01.p06", kind: "view", nonce: "botnonce12345", ua: BOT_UA });
  assert.equal(botView.counted, false);
  assert.equal(botView.reason, "filtered");

  await withServer(async (baseUrl) => {
    const rV1 = await fetch(`${baseUrl}/v1/ads/pub/event?slot=pub-rosedale-01.p06&k=view&n=viewnonce0001&b=calm_joints`, {
      method: "POST",
      headers: { "user-agent": UA },
    });
    assert.equal(rV1.status, 204);
    // Repeat nonce deduped
    const rV1Dup = await fetch(`${baseUrl}/v1/ads/pub/event?slot=pub-rosedale-01.p06&k=view&n=viewnonce0001&b=calm_joints`, {
      method: "POST",
      headers: { "user-agent": UA },
    });
    assert.equal(rV1Dup.status, 204);
    const rC1 = await fetch(`${baseUrl}/v1/ads/pub/event?slot=pub-rosedale-01.p06&k=click&n=clicknonce001&b=calm_joints`, {
      headers: { "user-agent": UA },
    });
    assert.equal(rC1.status, 200);
    assert.match(rC1.headers.get("content-type") ?? "", /image\/gif/i);
  });

  const slotTotals = await store.bySlotFor("all", 30, false);
  const p06 = slotTotals.get("pub-rosedale-01.p06");
  assert.equal(p06?.views, 1, "digital view must count once");
  assert.equal(p06?.clicks, 1, "digital click must count once");
  assert.equal(p06?.spendMicros, 0, "editorial digital counter must never bill automatically");

  // Print QR scan count remains 0 until an actual print QR scan happens
  const qrBefore = await store.qrStatsByCode({ codes: ["birch-rs01-cj-escapes"] });
  assert.equal(qrBefore.get("birch-rs01-cj-escapes"), undefined);

  await recordQrScan("birch-rs01-cj-escapes", UA, "https://birchreserve.net");
  const qrAfter = await store.qrStatsByCode({ codes: ["birch-rs01-cj-escapes"] });
  assert.equal(qrAfter.get("birch-rs01-cj-escapes")?.scans, 1);

  // Still only 1 digital view and 1 digital click on p06 (print scan stays in qr_scan)
  const slotTotalsAfter = await store.bySlotFor("all", 30, false);
  assert.equal(slotTotalsAfter.get("pub-rosedale-01.p06")?.views, 1);
  assert.equal(slotTotalsAfter.get("pub-rosedale-01.p06")?.clicks, 1);

  // 4) When a campaign is linked to a publication slot's QR, digital impressions/clicks roll up into /account campaign totals separately from print QR scans
  const { campaign: cjCamp } = await store.createCampaign({
    accountEmail: "brand@calmjoints.example.com",
    brand: "Calm Joints",
    orderRef: "io-rs01-p09",
    orderKind: "publication_rosedale_01",
    currency: "usd",
    budgetMicros: 500 * 1_000_000,
    hubs: ["pub-rosedale-01"],
    isTest: false,
    actor: "admin",
  });
  await store.upsertQrLink(
    {
      code: "birch-rs01-cj-home",
      campaignId: cjCamp.id,
      slotKey: "pub-rosedale-01.p09",
      destinationUrl: "https://calmjoints.org/?utm_source=thebirch&utm_medium=print_qr&utm_campaign=rosedale-01&utm_content=p09-home",
      utmCampaign: "rosedale-01",
      kind: "sponsor",
      active: true,
    },
    "admin",
  );
  await recordPublicationEvent({ slot: "pub-rosedale-01.p09", kind: "view", nonce: "acctview0001", ua: UA });
  await recordPublicationEvent({ slot: "pub-rosedale-01.p09", kind: "click", nonce: "acctclick001", ua: UA });
  await recordQrScan("birch-rs01-cj-home", UA, "https://birchreserve.net");
  const campTotals = await store.totalsByCampaign([cjCamp.id]);
  assert.equal(campTotals.get(cjCamp.id)?.views, 1, "campaign digital views must count in /account");
  assert.equal(campTotals.get(cjCamp.id)?.clicks, 1, "campaign digital clicks must count in /account");
  const homeQrStats = await store.qrStatsByCode({ codes: ["birch-rs01-cj-home"] });
  assert.equal(homeQrStats.get("birch-rs01-cj-home")?.scans, 1, "campaign print QR scans must count separately");
});

test("Friday CRM sync includes standalone QR scan totals and zero-PII edition/survey aggregates alongside campaigns", async () => {
  await freshDb();

  // Seed one active campaign, real QR scans, digital ad impressions/clicks, a reader subscriber, an analytics event, and a survey response
  const { campaign } = await store.createCampaign({
    accountEmail: "partner@calmjoints.example.com",
    brand: "Calm Joints",
    orderRef: "io-rosedale-01-cj",
    orderKind: "publication_rosedale_01",
    currency: "usd",
    budgetMicros: 500 * 1_000_000,
    hubs: ["pub-rosedale-01"],
    isTest: false,
    actor: "admin",
  });
  await recordQrScan("birch-rs01-cj-escapes", UA, "https://birchreserve.net");
  await recordQrScan("birch-rs01-cj-escapes", UA, "https://birchreserve.net");
  await recordQrScan("birch-rs01-club-back", UA, "https://birchreserve.net");
  await recordPublicationEvent({ slot: "pub-rosedale-01.p06", kind: "view", nonce: "frview000001", ua: UA });
  await recordPublicationEvent({ slot: "pub-rosedale-01.p06", kind: "click", nonce: "frclick00001", ua: UA });
  await store.upsertEditionSubscriber({
    pubSlug: "rosedale",
    issue: "01",
    firstName: "SecretReaderName",
    email: "secret-reader@rosedale.example.com",
    postalCode: "M4W 1A8",
    fsa: "M4W",
    sourceQr: "birch-rs01-club-back",
    isTest: false,
  });
  await store.recordEditionAnalyticsEvent({
    pubSlug: "rosedale",
    issue: "01",
    eventName: "page_view",
    pageSlug: "48-hours-north",
    isTest: false,
  });
  await store.recordEditionAnalyticsEvent({
    pubSlug: "rosedale",
    issue: "01",
    eventName: "sponsor_click",
    pageSlug: "48-hours-north",
    targetKey: "calm_joints",
    isTest: false,
  });
  await insertSurveyResponse({
    surveyId: "rosedale-01",
    version: 2,
    submissionId: "sub-friday-sync-test-01",
    postalPrefix: "M4W",
    profile: "woman",
    answers: { q1: "10_plus_years" },
    writeIns: { q22: "CONFIDENTIAL_WRITE_IN_NEVER_SYNC" },
    isTest: false,
  });

  const posted: Array<Record<string, unknown>> = [];
  const prevUrl = process.env.FRIDAY_API_URL;
  const prevKey = process.env.FRIDAY_API_KEY;
  const prevDisabled = process.env.FRIDAY_PUSH_DISABLED;
  process.env.FRIDAY_API_URL = "https://friday.example.test";
  process.env.FRIDAY_API_KEY = "test-friday-key";
  delete process.env.FRIDAY_PUSH_DISABLED;
  setAdsFridayFetchForTests(async (_url, init) => {
    posted.push(JSON.parse(init.body) as Record<string, unknown>);
    return { ok: true, status: 200, text: async () => "ok" };
  });

  try {
    const res = await syncToFriday();
    assert.equal(res.failed, 0);
    assert.ok(res.sent >= 9, `expected campaign + 7 seeded QRs + edition summary, got ${res.sent}`);

    // 1) Existing campaign payload preserved
    const campRec = posted.find((p) => p.externalId === `birch-ads-campaign-${campaign.id}`);
    assert.ok(campRec, "campaign record must still be synced");

    // 2) Standalone QR scan payloads included with accurate totals (including cover + OBC)
    assert.ok(posted.find((p) => p.externalId === "birch-ads-qr-birch-rs01-partner-obc"), "birch-rs01-partner-obc QR summary must be synced");
    assert.ok(posted.find((p) => p.externalId === "birch-ads-qr-birch-rs01-cover-digital"), "birch-rs01-cover-digital QR summary must be synced");
    const qrEscapes = posted.find((p) => p.externalId === "birch-ads-qr-birch-rs01-cj-escapes");
    assert.ok(qrEscapes, "birch-rs01-cj-escapes QR summary must be synced");
    const qrMeta = qrEscapes.meta as Record<string, unknown>;
    assert.equal(qrMeta.qr_code, "birch-rs01-cj-escapes");
    assert.equal(qrMeta.qr_slot_key, "pub-rosedale-01.p06");
    assert.equal(qrMeta.qr_active, true);
    assert.equal(qrMeta.qr_total_scans, 2);
    assert.equal(qrMeta.qr_scans_last_30d, 2);
    assert.equal(qrMeta.qr_conversions_last_30d, 0);
    assert.equal(qrEscapes.email, undefined, "QR aggregate payload must not contain reader email");

    // 3) Zero-PII edition + survey + digital ad aggregate payload included
    const edRec = posted.find((p) => p.externalId === "birch-edition-summary-rosedale-01");
    assert.ok(edRec, "edition aggregate summary must be synced");
    const edMeta = edRec.meta as Record<string, unknown>;
    assert.equal(edMeta.edition_subscribers_total, 1);
    assert.equal(edMeta.edition_survey_responses_total, 1);
    assert.equal(edMeta.edition_page_views_30d, 1);
    assert.equal(edMeta.edition_sponsor_clicks_30d, 1);
    assert.equal(edMeta.edition_digital_ad_views_30d, 1);
    assert.equal(edMeta.edition_digital_ad_clicks_30d, 1);
    assert.equal(edMeta.edition_qr_scans_total, 3);

    // 4) Strict zero-PII verification across every QR + edition record
    const nonCampJson = JSON.stringify(posted.filter((p) => p.externalId !== `birch-ads-campaign-${campaign.id}`));
    assert.doesNotMatch(nonCampJson, /SecretReaderName|secret-reader@rosedale|M4W 1A8|CONFIDENTIAL_WRITE_IN/i);
  } finally {
    setAdsFridayFetchForTests(null);
    if (prevUrl === undefined) delete process.env.FRIDAY_API_URL;
    else process.env.FRIDAY_API_URL = prevUrl;
    if (prevKey === undefined) delete process.env.FRIDAY_API_KEY;
    else process.env.FRIDAY_API_KEY = prevKey;
    if (prevDisabled === undefined) delete process.env.FRIDAY_PUSH_DISABLED;
    else process.env.FRIDAY_PUSH_DISABLED = prevDisabled;
  }
});

test("Two-door request funnel (/editions/rosedale/request): Track A + Track B UI, palette/copy guardrails, query pre-selection, and Friday CRM payload", async () => {
  await freshDb();

  const prevToken = process.env.EDITIONS_PREVIEW_TOKEN;
  const prevPublic = process.env.EDITIONS_PUBLIC_ENABLED;
  const prevAlerts = process.env.SALES_ALERTS_DISABLED;
  const prevFridayUrl = process.env.FRIDAY_API_URL;
  const prevFridayKey = process.env.FRIDAY_API_KEY;
  const prevFridayDisabled = process.env.FRIDAY_PUSH_DISABLED;
  process.env.EDITIONS_PREVIEW_TOKEN = "two-door-qa-token";
  delete process.env.EDITIONS_PUBLIC_ENABLED;
  process.env.SALES_ALERTS_DISABLED = "true";
  process.env.FRIDAY_API_URL = "https://friday.example.test";
  process.env.FRIDAY_API_KEY = "test-friday-two-door-key";
  delete process.env.FRIDAY_PUSH_DISABLED;

  const fridayPayloads: Array<Record<string, unknown>> = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.startsWith("https://friday.example.test")) {
      fridayPayloads.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } });
    }
    return origFetch(input, init);
  }) as typeof fetch;

  try {
    await withServer(async (baseUrl, leads) => {
      // 1) GET /editions/rosedale/request renders openly with ZERO login/preview token, noindex, bright Birch palette, and strict hygiene
      const rPage = await fetch(`${baseUrl}/editions/rosedale/request`);
      assert.equal(rPage.status, 200);
      assert.match(rPage.headers.get("x-robots-tag") ?? "", /noindex,\s*nofollow/i);
      const html = await rPage.text();
      assertEditionIsolationAndHygiene(html, "GET /editions/rosedale/request (two-door)", { allowTrackBInquiryRate: true });
      assert.match(html, /<meta name="robots" content="noindex,nofollow">/);
      assert.doesNotMatch(html, /type="password"/i, "request page must never show a login/password prompt");
      for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/gi)) {
        assert.doesNotThrow(() => new vm.Script(m[1]!), "inline <script> on /request must be syntactically valid JS");
      }
      for (const hex of ["#FAF9F6", "#0F172A", "#00B863", "#0091DA", "#94A3B8", "#64748B"]) {
        assert.ok(html.includes(hex), `request page must include palette token ${hex}`);
      }
      assert.doesNotMatch(html, /#071A39/i, "request page must not use dark navy #071A39");
      assert.doesNotMatch(html, /checkout-preview/i, "request page must never link hidden checkout-preview");
      const reqVisible = html
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<[^>]+>/g, " ");
      assert.doesNotMatch(
        reqVisible,
        /\bmock\b|quiet\s*intel|house[\s_-]*ad|our\s+brand|hi\s+there/i,
        "request page must contain zero retired/internal copy terms",
      );

      // Visual editorial polish: hero showcase, Door 1 & Door 2 photo banners, and 3-frame Issue 01 gallery
      assert.ok(html.includes('class="rq-hero-split"'), "request page must render hero split showcase");
      assert.ok(html.includes('class="rq-showcase"'), "request page must render Issue 01 cover + spread showcase");
      assert.equal(
        (html.match(/class="rq-door-media"/g) ?? []).length,
        2,
        "Door 1 and Door 2 cards must both include editorial thumbnail photography banners",
      );
      assert.ok(
        html.includes("Inside Issue 01 · Rosedale &amp; Moore Park"),
        "request page must render the Inside Issue 01 · Rosedale & Moore Park gallery",
      );
      assert.equal(
        (html.match(/class="rq-frame"/g) ?? []).length,
        3,
        "Inside Issue 01 visual strip must render exactly 3 editorial frames",
      );

      // Every <img src="..."> on /editions/rosedale/request must point to an existing local repo asset, declare dimensions/decoding, and serve HTTP 200 without any preview token
      const imgTags = [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]);
      assert.equal(imgTags.length, 7, "request page must render 7 editorial showcase images");
      const seenImgSrcs = new Set<string>();
      for (const tag of imgTags) {
        const src = tag.match(/\bsrc="([^"]+)"/i)?.[1] ?? "";
        assert.match(
          src,
          /^\/editions\/rosedale\/01\/assets\/img\/[a-z0-9-]+\.(?:jpg|jpeg|png|webp)$/i,
          `unexpected image src "${src}" on /editions/rosedale/request`,
        );
        assert.equal(seenImgSrcs.has(src), false, `duplicate showcase image "${src}" on /editions/rosedale/request`);
        seenImgSrcs.add(src);
        assert.match(tag, /\bwidth="\d+"/, `image ${src} must include explicit width attribute`);
        assert.match(tag, /\bheight="\d+"/, `image ${src} must include explicit height attribute`);
        assert.match(tag, /\bdecoding="async"/, `image ${src} must include decoding="async"`);

        const relFromBundle = src.replace(/^\/editions\/rosedale\/01\//, "");
        const diskPath = path.resolve(process.cwd(), "src/editions/rosedale/01", relFromBundle);
        assert.equal(fs.existsSync(diskPath), true, `missing image file on disk for ${src}`);

        const rImg = await fetch(`${baseUrl}${src}`);
        assert.equal(rImg.status, 200, `open GET ${src} must return HTTP 200 without a preview token`);
        assert.match(rImg.headers.get("content-type") ?? "", /^image\//i, `${src} must serve an image content-type`);
        assert.match(rImg.headers.get("x-robots-tag") ?? "", /noindex,\s*nofollow/i, `${src} must send noindex, nofollow`);
        const bytes = await rImg.arrayBuffer();
        assert.ok(bytes.byteLength > 10_000, `${src} must return non-empty image bytes`);
      }
      assert.match(
        imgTags[0]!,
        /cover\.jpg"[^>]*fetchpriority="high"/,
        "hero cover visual must set fetchpriority=\"high\"",
      );
      for (const galleryTag of imgTags.slice(-3)) {
        assert.match(galleryTag, /\bloading="lazy"/, "below-the-fold gallery frames must set loading=\"lazy\"");
      }

      for (const expected of [
        "Reserve Issue Space",
        "Local Specialist Contributor",
        "$0 Upfront",
        "$50 CAD",
        "4-Point Validation Standard",
        "Verified contact",
        "Catchment postal code + intent",
        "Single-contributor delivery only",
        "30-day dedupe",
        "72-hour auto-approval window",
        'name="placement_interest" value="half_page"',
        'name="placement_interest" value="full_page"',
        'name="placement_interest" value="advertorial"',
        'name="monthly_inquiry_cap" value="5"',
        'name="monthly_inquiry_cap" value="10"',
        'name="monthly_inquiry_cap" value="20"',
        'name="specialty"',
        'name="expertise_pitch"',
        'name="preferred_issue"',
        'data-sync="company"',
        'data-sync="name"',
        'data-sync="email"',
        'data-sync="phone"',
        'data-sync-check="consent"',
        'autocomplete="organization"',
        'autocomplete="email"',
        'inputmode="email"',
        'inputmode="tel"',
        'inputmode="url"',
        'id="sp-pitch-count"',
      ]) {
        assert.ok(html.includes(expected), `request page missing "${expected}"`);
      }

      // 2) Open alias redirect preserves ?track=anchor_sponsor&placement_interest=advertorial with ZERO preview token and pre-selects Door 1 + Advertorial
      const rAlias = await fetch(
        `${baseUrl}/thebirch/rosedale/request?track=anchor_sponsor&placement_interest=advertorial`,
        { redirect: "manual" },
      );
      assert.equal(rAlias.status, 302);
      assert.match(rAlias.headers.get("x-robots-tag") ?? "", /noindex,\s*nofollow/i);
      assert.equal(
        rAlias.headers.get("location"),
        "/editions/rosedale/request?track=anchor_sponsor&placement_interest=advertorial",
      );

      const rAdv = await fetch(
        `${baseUrl}/editions/rosedale/request?track=anchor_sponsor&placement_interest=advertorial`,
      );
      assert.equal(rAdv.status, 200);
      const advHtml = await rAdv.text();
      assert.match(advHtml, /name="placement_interest" value="advertorial" checked/);

      const rDoor2 = await fetch(
        `${baseUrl}/editions/rosedale/request?track=specialist_contributor`,
      );
      assert.equal(rDoor2.status, 200);
      const door2Html = await rDoor2.text();
      assert.match(door2Html, /id="door-tab-b"[\s\S]*?aria-selected="true"/);

      // 3) POST /v1/leads Track A (anchor_sponsor) -> stored in leads + pushed to Friday CRM with track & placement_interest
      const rTrackA = await fetch(`${baseUrl}/v1/leads`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "local_paper_request",
          track: "anchor_sponsor",
          company: "Summerhill Recovery Studio",
          name: "Elena Brooks",
          email: "elena@summerhillrecovery.example.com",
          phone: "416-555-0144",
          message: "Looking at Full Page in Issue 01.",
          path: "/editions/rosedale/request",
          fields: {
            track: "anchor_sponsor",
            placement_interest: "full_page",
            preferred_issue: "Issue 01 (February 2027)",
            category: "Physio & recovery",
            preferred_format: "both",
            consent: "true",
            pub_slug: "rosedale",
            pub_issue: "01",
          },
        }),
      });
      assert.equal(rTrackA.status, 200);
      const jsonA = (await rTrackA.json()) as { ok: boolean; stored: string; leadId?: string };
      assert.equal(jsonA.ok, true);
      assert.equal(jsonA.stored, "sent");

      // 4) POST /v1/leads Track B (specialist_contributor) -> stored in leads + pushed to Friday CRM with track & monthly_inquiry_cap
      const rTrackB = await fetch(`${baseUrl}/v1/leads`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "local_paper_request",
          track: "specialist_contributor",
          company: "Chef Julian Table",
          name: "Julian Mercer",
          email: "julian@chefjulian.example.com",
          phone: "416-555-0192",
          path: "/editions/rosedale/request",
          fields: {
            track: "specialist_contributor",
            specialty: "Private chef",
            expertise_pitch: "Seasonal in-home tasting menus and weekly nutrition prep for Rosedale families.",
            monthly_inquiry_cap: "10",
            consent: "true",
            pub_slug: "rosedale",
            pub_issue: "01",
          },
        }),
      });
      assert.equal(rTrackB.status, 200);
      const jsonB = (await rTrackB.json()) as { ok: boolean; stored: string; leadId?: string };
      assert.equal(jsonB.ok, true);
      assert.equal(jsonB.stored, "sent");

      // Invalid Track B monthly_inquiry_cap (e.g. 7) -> 400
      const rBadCap = await fetch(`${baseUrl}/v1/leads`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "local_paper_request",
          name: "Julian Mercer",
          email: "julian@chefjulian.example.com",
          fields: {
            track: "specialist_contributor",
            specialty: "Private chef",
            expertise_pitch: "Weekly menus.",
            monthly_inquiry_cap: "7",
            consent: "true",
          },
        }),
      });
      assert.equal(rBadCap.status, 400);

      // Verify Friday CRM payloads
      assert.equal(fridayPayloads.length, 2, "expected 2 Friday CRM intake payloads");
      const crmA = fridayPayloads[0]!.meta as Record<string, unknown>;
      assert.equal(crmA.source, "local_paper_request");
      assert.equal(crmA.track, "anchor_sponsor");
      assert.equal(crmA.placement_interest, "full_page");
      assert.equal(crmA.preferred_issue, "Issue 01 (February 2027)");
      assert.equal(crmA.category, "Physio & recovery");
      assert.equal(crmA.preferred_format, "both");

      const crmB = fridayPayloads[1]!.meta as Record<string, unknown>;
      assert.equal(crmB.source, "local_paper_request");
      assert.equal(crmB.track, "specialist_contributor");
      assert.equal(crmB.monthly_inquiry_cap, 10);
      assert.equal(crmB.specialty, "Private chef");
      assert.equal(crmB.expertise_pitch, "Seasonal in-home tasting menus and weekly nutrition prep for Rosedale families.");

      // Verify leads store retains structured Track A & Track B metadata
      const savedLeads = await leads.listBySource("local_paper_request", 20);
      assert.equal(savedLeads.length, 2);
      const leadA = savedLeads.find((l) => l.email === "elena@summerhillrecovery.example.com");
      const leadB = savedLeads.find((l) => l.email === "julian@chefjulian.example.com");
      assert.equal(leadA?.meta.track, "anchor_sponsor");
      assert.equal(leadA?.meta.placement_interest, "full_page");
      assert.equal(leadB?.meta.track, "specialist_contributor");
      assert.equal(leadB?.meta.monthly_inquiry_cap, 10);
      assert.equal(leadB?.meta.specialty, "Private chef");

      // 5) Open no-JS POST /editions/rosedale/request works for Track B without any preview token and normalizes @handle to Instagram URL for Friday CRM parity
      const rFormB = await fetch(`${baseUrl}/editions/rosedale/request`, {
        method: "POST",
        redirect: "manual",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          track: "specialist_contributor",
          specialty: "Pilates instructor",
          expertise_pitch: "Private reformer and post-injury movement sessions at home.",
          monthly_inquiry_cap: "20",
          name: "Camille Laurent",
          email: "camille@movementstudio.example.com",
          website: "@camillepilates",
          consent: "true",
        }).toString(),
      });
      assert.equal(rFormB.status, 303);
      assert.equal(rFormB.headers.get("location"), "/editions/rosedale/01/thanks?kind=request");
      assert.equal(fridayPayloads.length, 3, "no-JS POST must also deliver Friday CRM intake payload");
      assert.match(String(fridayPayloads[2]!.message ?? ""), /Website: https:\/\/instagram\.com\/camillepilates/);
    });
  } finally {
    globalThis.fetch = origFetch;
    if (prevToken === undefined) delete process.env.EDITIONS_PREVIEW_TOKEN;
    else process.env.EDITIONS_PREVIEW_TOKEN = prevToken;
    if (prevPublic === undefined) delete process.env.EDITIONS_PUBLIC_ENABLED;
    else process.env.EDITIONS_PUBLIC_ENABLED = prevPublic;
    if (prevAlerts === undefined) delete process.env.SALES_ALERTS_DISABLED;
    else process.env.SALES_ALERTS_DISABLED = prevAlerts;
    if (prevFridayUrl === undefined) delete process.env.FRIDAY_API_URL;
    else process.env.FRIDAY_API_URL = prevFridayUrl;
    if (prevFridayKey === undefined) delete process.env.FRIDAY_API_KEY;
    else process.env.FRIDAY_API_KEY = prevFridayKey;
    if (prevFridayDisabled === undefined) delete process.env.FRIDAY_PUSH_DISABLED;
    else process.env.FRIDAY_PUSH_DISABLED = prevFridayDisabled;
  }
});

test("Unlinked self-serve acceptance-gated checkout preview (/editions/rosedale/checkout-preview & /thebirch/rosedale/checkout-preview): open no-login access, noindex, unlinked, pre-flight & manual-capture staging contract", async () => {
  await freshDb();

  // Confirm hidden from sitemap and all public navigation/homepage/media-kit files
  assert.equal(
    PUBLIC_SITEMAP_PATHS.some((p) => p.includes("checkout-preview")),
    false,
    "PUBLIC_SITEMAP_PATHS must never include checkout-preview",
  );
  for (const rel of [
    "../clinichub-media/src/components/layout.tsx",
    "../clinichub-media/src/pages/br/home.tsx",
    "../clinichub-media/src/components/br/neighbourhood-rollout.tsx",
    "src/editions/rosedale/01/index.html",
  ]) {
    const src = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
    assert.doesNotMatch(src, /checkout-preview/i, `${rel} must not link to hidden checkout-preview`);
  }

  const prevToken = process.env.EDITIONS_PREVIEW_TOKEN;
  const prevPublic = process.env.EDITIONS_PUBLIC_ENABLED;
  process.env.EDITIONS_PREVIEW_TOKEN = "checkout-preview-qa-token";
  delete process.env.EDITIONS_PUBLIC_ENABLED;

  try {
    await withServer(async (baseUrl) => {
      // 1) Open no-login access on canonical & alias routes even with EDITIONS_PREVIEW_TOKEN set and zero auth/cookies, always sending X-Robots-Tag: noindex, nofollow
      for (const p of [
        "/editions/rosedale/checkout-preview",
        "/editions/rosedale/checkout-preview/",
      ]) {
        const rOpen = await fetch(`${baseUrl}${p}`, { redirect: "manual" });
        assert.equal(rOpen.status, 200, `direct ${p} must render 200 with zero login or preview token`);
        assert.match(rOpen.headers.get("x-robots-tag") ?? "", /noindex,\s*nofollow/i);
        assert.match(rOpen.headers.get("cache-control") ?? "", /no-store/i);
      }

      for (const p of [
        "/thebirch/rosedale/checkout-preview",
        "/thebirch/rosedale/checkout-preview/",
      ]) {
        const rAliasOpen = await fetch(`${baseUrl}${p}`, { redirect: "manual" });
        assert.equal(rAliasOpen.status, 302, `direct ${p} must 302 redirect with zero login or preview token`);
        assert.match(rAliasOpen.headers.get("x-robots-tag") ?? "", /noindex,\s*nofollow/i);
        assert.equal(rAliasOpen.headers.get("location"), "/editions/rosedale/checkout-preview");
      }

      // 2) Alias 302 redirect preserves query/tier/polish/UTM/QR params without requiring any preview token
      const rRedir = await fetch(
        `${baseUrl}/thebirch/rosedale/checkout-preview?tier=half_page&editorial_polish=true&utm_source=internal&qr=birch-rs01-partner-obc`,
        { redirect: "manual" },
      );
      assert.equal(rRedir.status, 302);
      assert.match(rRedir.headers.get("x-robots-tag") ?? "", /noindex,\s*nofollow/i);
      assert.equal(
        rRedir.headers.get("location"),
        "/editions/rosedale/checkout-preview?qr=birch-rs01-partner-obc&tier=half_page&editorial_polish=true&utm_source=internal",
      );

      // Following alias with tier + editorial_polish pre-selects Half Page and Editorial Polish on SSR
      const rPreselected = await fetch(`${baseUrl}${rRedir.headers.get("location")!}`);
      assert.equal(rPreselected.status, 200);
      assert.match(rPreselected.headers.get("x-robots-tag") ?? "", /noindex,\s*nofollow/i);
      const preselectedHtml = await rPreselected.text();
      assert.match(preselectedHtml, /name="placement_tier" value="half_page" checked/);
      assert.match(preselectedHtml, /id="cp-editorial-polish"[^>]*checked/);

      // 2b) Even when EDITIONS_PREVIEW_TOKEN is unset completely, all 4 open URLs return 200 / 302 with no login prompt and X-Robots-Tag: noindex, nofollow
      delete process.env.EDITIONS_PREVIEW_TOKEN;
      for (const p of ["/editions/rosedale/checkout-preview", "/editions/rosedale/request"]) {
        const rNoEnv = await fetch(`${baseUrl}${p}`);
        assert.equal(rNoEnv.status, 200, `${p} must stay open 200 when EDITIONS_PREVIEW_TOKEN is unset`);
        assert.match(rNoEnv.headers.get("x-robots-tag") ?? "", /noindex,\s*nofollow/i);
      }
      for (const p of ["/thebirch/rosedale/checkout-preview", "/thebirch/rosedale/request"]) {
        const rNoEnvAlias = await fetch(`${baseUrl}${p}`, { redirect: "manual" });
        assert.equal(rNoEnvAlias.status, 302, `${p} must stay open 302 when EDITIONS_PREVIEW_TOKEN is unset`);
        assert.match(rNoEnvAlias.headers.get("x-robots-tag") ?? "", /noindex,\s*nofollow/i);
      }
      process.env.EDITIONS_PREVIEW_TOKEN = "checkout-preview-qa-token";

      // 3) GET /editions/rosedale/checkout-preview renders openly with noindex, bright editorial palette, placement cards, Editorial Polish, pre-flight + nudge, mobile bar, and strict guardrails
      const rPreview = await fetch(`${baseUrl}/editions/rosedale/checkout-preview`);
      assert.equal(rPreview.status, 200);
      assert.match(rPreview.headers.get("x-robots-tag") ?? "", /noindex,\s*nofollow/i);
      const html = await rPreview.text();
      const visible = html.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, " ");

      assert.match(html, /<meta name="robots" content="noindex,nofollow">/);
      assert.doesNotMatch(html, /type="password"/i, "checkout-preview must never show a login/password prompt");
      for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/gi)) {
        assert.doesNotThrow(() => new vm.Script(m[1]!), "inline <script> on /checkout-preview must be syntactically valid JS");
      }
      for (const hex of ["#FAF9F6", "#0F172A", "#00B863", "#0091DA", "#94A3B8", "#64748B"]) {
        assert.ok(html.includes(hex), `checkout-preview must include palette token ${hex}`);
      }
      assert.doesNotMatch(html, /#071A39/i, "checkout-preview must not use dark navy #071A39");

      for (const expected of [
        "Half Page",
        "Full Page",
        "Advertorial / One-Page Write-Up",
        "Inquire Within",
        'href="/thebirch/rosedale/request?track=anchor_sponsor&amp;placement_interest=advertorial"',
        "Staging Preview (final rates lock upon print quote)",
        "+$250 CAD",
        "Editorial Polish Add-On",
        "2775 x 3675 px",
        "2775 x 1875 px",
        "300 dpi",
        "0.125&quot; bleed",
        "No sales call required",
        "Pre-authorized only",
        "Automatic hold release",
        "/v1/ads/qr/:code",
        'id="cp-file-pill"',
        'id="cp-polish-nudge"',
        'id="cp-nudge-enable-polish"',
        'id="cp-mobile-bar"',
        'autocomplete="organization"',
        'inputmode="email"',
        'inputmode="url"',
      ]) {
        assert.ok(html.includes(expected), `checkout-preview missing "${expected}"`);
      }

      // Strict brand/style guardrails on checkout-preview
      assert.doesNotMatch(html, /—|–|&mdash;|&ndash;/i, "checkout-preview must contain zero em/en dashes");
      assert.doesNotMatch(html, /\/v1\/ads\/c\b/i, "checkout-preview must contain zero /v1/ads/c links");
      assert.doesNotMatch(visible, /\bexclusive\b/i, "checkout-preview must contain zero 'exclusive'");
      assert.doesNotMatch(
        visible,
        /scale\s*health|scalehealth|\balign\b|\bchi\b|mullet\s*realty|\bmullet\b|\bclairvoyant\b|\bmedvibe\b|\bfriday\b|\bgordon\b|\bullman\b|\brandy\b|\bgilling\b|\bfounder\b/i,
        "checkout-preview must contain zero banned names or titles",
      );

      // 4) POST /editions/rosedale/checkout-preview/stage works openly without login/token, validates payload, and returns Stripe manual-capture contract with zero live charges
      const rMissingArt = await fetch(`${baseUrl}/editions/rosedale/checkout-preview/stage`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({
          placement_tier: "full_page",
          editorial_polish: false,
          business_name: "Rosedale Skin Atelier",
          contact_name: "Claire Martin",
          email: "claire@rosedaleskin.example.com",
          category: "Dental, optometry & skin",
          blurb: "Calm medical-grade facials and preventative skin care on Yonge Street.",
          consent: true,
        }),
      });
      assert.equal(rMissingArt.status, 400);

      const rStageOk = await fetch(`${baseUrl}/editions/rosedale/checkout-preview/stage`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({
          placement_tier: "full_page",
          editorial_polish: true,
          business_name: "Rosedale Skin Atelier",
          contact_name: "Claire Martin",
          email: "claire@rosedaleskin.example.com",
          category: "Dental, optometry & skin",
          preferred_issue: "Issue 01 (February 2027)",
          blurb: "Calm medical-grade facials and preventative skin care on Yonge Street.",
          qr_destination_url: "https://rosedaleskin.example.com/welcome",
          consent: true,
          artwork_meta: {
            file_name: "rosedale-skin-full-page.pdf",
            mime_type: "application/pdf",
            file_size_bytes: 4_200_000,
            preflight_status: "pass",
          },
        }),
      });
      assert.equal(rStageOk.status, 200);
      assert.match(rStageOk.headers.get("x-robots-tag") ?? "", /noindex,\s*nofollow/i);
      const stageJson = (await rStageOk.json()) as {
        ok: boolean;
        staging_preview: boolean;
        live_charge: boolean;
        preview_ref: string;
        stripe_integration_contract: {
          mode: string;
          capture_method: string;
          currency: string;
          placement_tier: string;
          editorial_polish_selected: boolean;
          editorial_polish_cad_cents: number;
          qr_redirect_pattern: string;
        };
      };
      assert.equal(stageJson.ok, true);
      assert.equal(stageJson.staging_preview, true);
      assert.equal(stageJson.live_charge, false);
      assert.match(stageJson.preview_ref, /^stg_rosedale_/);
      assert.equal(stageJson.stripe_integration_contract.mode, "staging_preview_only");
      assert.equal(stageJson.stripe_integration_contract.capture_method, "manual");
      assert.equal(stageJson.stripe_integration_contract.currency, "cad");
      assert.equal(stageJson.stripe_integration_contract.placement_tier, "full_page");
      assert.equal(stageJson.stripe_integration_contract.editorial_polish_selected, true);
      assert.equal(stageJson.stripe_integration_contract.editorial_polish_cad_cents, 25000);
      assert.equal(stageJson.stripe_integration_contract.qr_redirect_pattern, "/v1/ads/qr/:code");
    });
  } finally {
    if (prevToken === undefined) delete process.env.EDITIONS_PREVIEW_TOKEN;
    else process.env.EDITIONS_PREVIEW_TOKEN = prevToken;
    if (prevPublic === undefined) delete process.env.EDITIONS_PUBLIC_ENABLED;
    else process.env.EDITIONS_PUBLIC_ENABLED = prevPublic;
  }
});

test("Phase 2 expansion chapter shells (/thebirch/{forest-hill,leaside,lawrence-park}/{request,routes}): open HTTP 200, noindex, unlinked, verified 2021 Census data, zero pricing/checkout/fabricated GPS/banned terms, chapter-tagged leads", async () => {
  await freshDb();

  const CHAPTERS = [
    {
      slug: "forest-hill",
      name: "Forest Hill",
      publicationTitle: "The Birch, Forest Hill",
      catchment: "Forest Hill & Casa Loma",
      postals: ["M5P", "M5R", "M4V"],
      homes: "3,335",
      dwellings: "10,885",
      homeValue: "$3.46M",
      hhi: "$284K",
      phase: "Phase 2A · Spring 2027 (Request-Only Pre-Launch)",
      strips: ["Forest Hill Village (Spadina Rd)", "The Eglinton Way", "Dupont by the Castle BIA"],
      extraExpect: ["#2 in GTA"],
    },
    {
      slug: "leaside",
      name: "Leaside",
      publicationTitle: "The Birch, Leaside",
      catchment: "Leaside & Bennington Heights",
      postals: ["M4G"],
      homes: "4,510",
      dwellings: "6,435",
      homeValue: "$2.04M",
      hhi: "$284K",
      phase: "Phase 2A · Spring 2027 (Request-Only Pre-Launch)",
      strips: ["Bayview Ave", "Laird Dr", "Mount Pleasant East"],
      extraExpect: [],
    },
    {
      slug: "lawrence-park",
      name: "Lawrence Park",
      publicationTitle: "The Birch, Lawrence Park",
      catchment: "Lawrence Park South",
      postals: ["M4N", "M4R", "M5M"],
      homes: "3,770",
      dwellings: "5,790",
      homeValue: "$2.49M",
      hhi: "$366K",
      phase: "Phase 2B · Summer 2027 (Request-Only Pre-Launch)",
      strips: ["Yonge Street (Yonge Lawrence Village BIA)", "Mount Pleasant North"],
      extraExpect: ["#2 in Toronto"],
    },
  ] as const;

  // 1) Never in PUBLIC_SITEMAP_PATHS or public navigation / Rosedale Issue 01 / homepage
  for (const ch of CHAPTERS) {
    assert.equal(
      PUBLIC_SITEMAP_PATHS.some((p) => p.includes(ch.slug)),
      false,
      `PUBLIC_SITEMAP_PATHS must not include ${ch.slug}`,
    );
  }
  for (const rel of [
    "../clinichub-media/src/components/layout.tsx",
    "../clinichub-media/src/pages/br/home.tsx",
    "../clinichub-media/src/components/br/neighbourhood-rollout.tsx",
    "src/editions/rosedale/01/index.html",
  ]) {
    const src = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
    for (const ch of CHAPTERS) {
      assert.doesNotMatch(src, new RegExp(ch.slug, "i"), `${rel} must remain unlinked from pre-launch chapter ${ch.slug}`);
    }
  }

  const STRICT_BANNED_VISIBLE_RE =
    /\bexclusive\b|\bmock\b|quiet\s*intel|house[\s_-]*ad|house\s*partner|our\s*brand|\balign\b|\bchi\b|scale\s*health|scalehealth|mullet\s*realty|\bmullet\b|\bsbg\b|silver\s*birch|\brdgdh\b|\bfriday\b|fridayapp\.org|\bgordon\b|\bullman\b|\brandy\b|\bgilling\b|\bclairvoyant\b|\bmedvibe\b|\bfounder\b/i;

  const prevToken = process.env.EDITIONS_PREVIEW_TOKEN;
  const prevPublic = process.env.EDITIONS_PUBLIC_ENABLED;
  const prevIndex = process.env.EDITIONS_INDEX_ENABLED;
  const prevAlerts = process.env.SALES_ALERTS_DISABLED;
  const prevFridayUrl = process.env.FRIDAY_API_URL;
  const prevFridayKey = process.env.FRIDAY_API_KEY;
  const prevFridayDisabled = process.env.FRIDAY_PUSH_DISABLED;
  const origFetch = globalThis.fetch;

  const fridayPayloads: Array<Record<string, unknown>> = [];
  process.env.EDITIONS_PREVIEW_TOKEN = "phase2-shell-token";
  delete process.env.EDITIONS_PUBLIC_ENABLED;
  delete process.env.EDITIONS_INDEX_ENABLED;
  process.env.SALES_ALERTS_DISABLED = "true";
  process.env.FRIDAY_PUSH_DISABLED = "false";
  process.env.FRIDAY_API_URL = "https://friday.example.test/api/intake";
  process.env.FRIDAY_API_KEY = "test-key";

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url === "https://friday.example.test/api/intake") {
      fridayPayloads.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
      return new Response(JSON.stringify({ ok: true, id: `fr_${fridayPayloads.length}` }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return origFetch(input, init);
  }) as typeof fetch;

  try {
    await withServer(async (baseUrl, leads) => {
      // Confirm /thebirch/media-kit does not link to the unlinked Phase 2 shells
      const rKit = await fetch(`${baseUrl}/thebirch/media-kit`);
      assert.equal(rKit.status, 200);
      const kitHtml = await rKit.text();
      for (const ch of CHAPTERS) {
        assert.doesNotMatch(kitHtml, new RegExp(ch.slug, "i"), `/thebirch/media-kit must not link to unlinked pre-launch chapter ${ch.slug}`);
      }

      for (const ch of CHAPTERS) {
        const reqPath = `/thebirch/${ch.slug}/request`;
        const routesPath = `/thebirch/${ch.slug}/routes`;

        // 2) Direct HTTP 200 (with & without trailing slash), ZERO login redirect, X-Robots-Tag: noindex, nofollow
        for (const p of [reqPath, `${reqPath}/`, routesPath, `${routesPath}/`]) {
          const r = await fetch(`${baseUrl}${p}`, { redirect: "manual" });
          assert.equal(r.status, 200, `${p} must return HTTP 200 with zero login redirect`);
          assert.match(r.headers.get("content-type") ?? "", /text\/html/i);
          assert.equal(r.headers.get("x-robots-tag"), "noindex, nofollow", `${p} must send X-Robots-Tag: noindex, nofollow`);
        }

        // 3) Inspect /thebirch/<slug>/request content, palette, images, links, and strict guardrails
        const rReq = await fetch(`${baseUrl}${reqPath}`, { redirect: "manual" });
        assert.equal(rReq.status, 200);
        const reqHtml = await rReq.text();
        const reqVisible = reqHtml
          .replace(/<style[\s\S]*?<\/style>/gi, " ")
          .replace(/<script[\s\S]*?<\/script>/gi, " ")
          .replace(/<[^>]+>/g, " ");

        for (const hex of ["#FAF9F6", "#0F172A", "#008A4B", "#0091DA", "#64748B"]) {
          assert.ok(reqHtml.includes(hex), `${reqPath} must include palette color ${hex}`);
        }
        assert.ok(reqHtml.includes('<meta name="robots" content="noindex,nofollow">'), `${reqPath} must include noindex meta tag`);
        assert.ok(reqHtml.includes(`href="https://birchreserve.net${reqPath}"`), `${reqPath} must declare canonical URL`);

        for (const expected of [
          ch.publicationTitle,
          ch.catchment.replace(/&/g, "&amp;"),
          ch.homes,
          ch.dwellings,
          ch.homeValue,
          ch.hhi,
          ch.phase,
          "60 / 40",
          "1,000-copy pre-launch drop",
          "Reserve Issue Space",
          "Local Specialist Contributor",
          "4-Point Validation Standard",
          'name="placement_interest" value="half_page"',
          'name="placement_interest" value="full_page"',
          'name="placement_interest" value="advertorial"',
          'name="monthly_inquiry_cap" value="5"',
          'name="monthly_inquiry_cap" value="10"',
          'name="monthly_inquiry_cap" value="20"',
          `name="pub_slug" value="${ch.slug}"`,
          `name="chapter" value="${ch.slug}"`,
          ...ch.postals,
          ...ch.strips,
          ...ch.extraExpect,
        ]) {
          assert.ok(reqHtml.includes(expected), `${reqPath} missing expected content: ${expected}`);
        }

        // Strict guardrails: zero em/en dashes, zero banned words, zero fridayapp.org, zero ad pricing or checkout
        assert.doesNotMatch(reqHtml, /—|–|&mdash;|&ndash;/i, `${reqPath} must contain zero em/en dashes`);
        assert.doesNotMatch(reqHtml, /fridayapp\.org/i, `${reqPath} must contain zero fridayapp.org references`);
        assert.doesNotMatch(
          reqHtml,
          /rate card|starting at|checkout|add to cart|\/buy\b|\bUSD\b|\$190|\$490|\$133|\$344|\$1,?900|\$10k|\$50|\$0\b/i,
          `${reqPath} must contain zero public pricing or self-serve checkout`,
        );
        assert.doesNotMatch(reqVisible, STRICT_BANNED_VISIBLE_RE, `${reqPath} visible copy must contain zero banned terms`);

        // Only the chapter's two verified 2021 Census $ benchmarks may appear in visible copy
        const reqDollars = [...reqVisible.matchAll(/\$[0-9][0-9.,A-Za-z]*/g)].map((m) => m[0].replace(/[.,]+$/, ""));
        assert.ok(reqDollars.length >= 2, `${reqPath} must display verified Census home value and HHI`);
        for (const d of reqDollars) {
          assert.ok(
            d === ch.homeValue || d === ch.hhi,
            `${reqPath}: unexpected dollar figure "${d}" (expected only ${ch.homeValue} or ${ch.hhi})`,
          );
        }

        // Links on /request stay strictly within chapter pair + /thebirch/media-kit
        const reqHrefs = [...reqHtml.matchAll(/<a\b[^>]*\bhref="([^"]+)"/gi)].map((m) => m[1]!);
        assert.ok(reqHrefs.includes(routesPath), `${reqPath} must link to ${routesPath}`);
        assert.ok(reqHrefs.includes("/thebirch/media-kit"), `${reqPath} must link to /thebirch/media-kit`);
        for (const href of reqHrefs) {
          assert.ok(
            href === reqPath || href === routesPath || href === "/thebirch/media-kit" || href.startsWith("#"),
            `${reqPath}: unexpected link "${href}" outside chapter pair and /thebirch/media-kit`,
          );
        }

        // All 7 editorial images exist in repo, are unique, declare width/height/decoding, and return HTTP 200 image/*
        const imgTags = [...reqHtml.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]);
        assert.equal(imgTags.length, 7, `${reqPath} must render 7 editorial showcase images`);
        const seenSrcs = new Set<string>();
        for (const tag of imgTags) {
          const src = tag.match(/\bsrc="([^"]+)"/i)?.[1] ?? "";
          assert.match(src, /^\/editions\/rosedale\/01\/assets\/img\/[a-z0-9-]+\.(?:jpg|jpeg|png|webp)$/i);
          assert.equal(seenSrcs.has(src), false, `${reqPath}: duplicate image "${src}"`);
          seenSrcs.add(src);
          assert.match(tag, /\bwidth="\d+"/);
          assert.match(tag, /\bheight="\d+"/);
          assert.match(tag, /\bdecoding="async"/);
          const relFromBundle = src.replace(/^\/editions\/rosedale\/01\//, "");
          const diskPath = path.resolve(process.cwd(), "src/editions/rosedale/01", relFromBundle);
          assert.equal(fs.existsSync(diskPath), true, `${reqPath}: missing image on disk ${src}`);
          const rImg = await fetch(`${baseUrl}${src}`);
          assert.equal(rImg.status, 200, `${reqPath}: image ${src} must return 200 without auth`);
          assert.match(rImg.headers.get("content-type") ?? "", /^image\//i);
          assert.equal(rImg.headers.get("x-robots-tag"), "noindex, nofollow");
          const buf = await rImg.arrayBuffer();
          assert.ok(buf.byteLength > 10_000, `${reqPath}: image ${src} must be non-empty`);
        }

        // Query pre-selection works for both Door 1 (advertorial) and Door 2 (specialist_contributor)
        const rDoor2 = await fetch(`${baseUrl}${reqPath}?track=specialist_contributor`);
        assert.equal(rDoor2.status, 200);
        assert.match(await rDoor2.text(), /id="door-tab-b"[\s\S]*?aria-selected="true"/);

        const rAdv = await fetch(`${baseUrl}${reqPath}?track=anchor_sponsor&placement_interest=advertorial`);
        assert.equal(rAdv.status, 200);
        assert.match(await rAdv.text(), /name="placement_interest" value="advertorial" checked/);

        // 4) Inspect /thebirch/<slug>/routes content, honest pre-launch panel, zero fabricated GPS, zero fridayapp.org
        const rRoutes = await fetch(`${baseUrl}${routesPath}`, { redirect: "manual" });
        assert.equal(rRoutes.status, 200);
        const routesHtml = await rRoutes.text();
        const routesVisible = routesHtml
          .replace(/<style[\s\S]*?<\/style>/gi, " ")
          .replace(/<script[\s\S]*?<\/script>/gi, " ")
          .replace(/<[^>]+>/g, " ");

        for (const hex of ["#FAF9F6", "#0F172A", "#008A4B", "#0091DA", "#64748B"]) {
          assert.ok(routesHtml.includes(hex), `${routesPath} must include palette color ${hex}`);
        }
        assert.ok(routesHtml.includes('<meta name="robots" content="noindex,nofollow">'));
        assert.ok(routesHtml.includes(`href="https://birchreserve.net${routesPath}"`));

        for (const expected of [
          ch.publicationTitle,
          ch.catchment.replace(/&/g, "&amp;"),
          ch.homes,
          ch.dwellings,
          ch.homeValue,
          ch.hhi,
          ch.phase,
          "GPS-verified street-team loops staged for Phase 2 drop; Rosedale Issue 01 live proof available at",
          'href="/thebirch/rosedale/routes"',
          "/thebirch/rosedale/routes",
          ...ch.postals,
          ...ch.strips,
          ...ch.extraExpect,
        ]) {
          assert.ok(routesHtml.includes(expected), `${routesPath} missing expected content: ${expected}`);
        }

        // Strict guardrails on /routes: zero em/en dashes, zero fridayapp.org, zero iframes, zero fabricated GPS numbers, zero banned terms
        assert.doesNotMatch(routesHtml, /—|–|&mdash;|&ndash;/i, `${routesPath} must contain zero em/en dashes`);
        assert.doesNotMatch(routesHtml, /fridayapp\.org|<iframe\b/i, `${routesPath} must contain zero fridayapp.org or live iframe embeds`);
        assert.doesNotMatch(
          routesVisible,
          /472\s*doors|11\.5\s*km|3\.4%|26\s*total\s*QR/i,
          `${routesPath} must contain zero fabricated or Rosedale-copied GPS field metrics`,
        );
        assert.doesNotMatch(
          routesHtml,
          /rate card|starting at|checkout|add to cart|\/buy\b|\bUSD\b|\$190|\$490|\$133|\$344|\$1,?900|\$10k/i,
          `${routesPath} must contain zero public pricing or checkout copy`,
        );
        assert.doesNotMatch(routesVisible, STRICT_BANNED_VISIBLE_RE, `${routesPath} visible copy must contain zero banned terms`);

        // Only the chapter's two verified 2021 Census $ benchmarks may appear in visible copy
        const routesDollars = [...routesVisible.matchAll(/\$[0-9][0-9.,A-Za-z]*/g)].map((m) => m[0].replace(/[.,]+$/, ""));
        assert.deepEqual(
          routesDollars,
          [ch.homeValue, ch.hhi],
          `${routesPath}: expected only [${ch.homeValue}, ${ch.hhi}], found [${routesDollars.join(", ")}]`,
        );

        // Links on /routes stay strictly within chapter pair, /thebirch/rosedale/routes, and /thebirch/media-kit
        const routesHrefs = [...routesHtml.matchAll(/<a\b[^>]*\bhref="([^"]+)"/gi)].map((m) => m[1]!);
        assert.ok(routesHrefs.includes(reqPath), `${routesPath} must link to ${reqPath}`);
        assert.ok(routesHrefs.includes("/thebirch/media-kit"), `${routesPath} must link to /thebirch/media-kit`);
        assert.ok(routesHrefs.includes("/thebirch/rosedale/routes"), `${routesPath} must link to /thebirch/rosedale/routes`);
        for (const href of routesHrefs) {
          assert.ok(
            href === reqPath ||
              href === routesPath ||
              href === "/thebirch/media-kit" ||
              href === "/thebirch/rosedale/routes",
            `${routesPath}: unexpected link "${href}"`,
          );
        }

        // 5) Lead submissions via POST /v1/leads (Door 1 + Door 2) tag leads cleanly by chapter slug
        const rLeadA = await fetch(`${baseUrl}/v1/leads`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            kind: "local_paper_request",
            track: "anchor_sponsor",
            company: `${ch.name} Wellness Clinic`,
            name: "Nadia Chen",
            email: `nadia@${ch.slug}.example.com`,
            path: reqPath,
            fields: {
              track: "anchor_sponsor",
              placement_interest: "full_page",
              preferred_issue: "Phase 2 Launch",
              category: "Physio & recovery",
              preferred_format: "both",
              consent: "true",
              pub_slug: ch.slug,
              chapter: ch.slug,
              pub_issue: "01",
            },
          }),
        });
        assert.equal(rLeadA.status, 200, `POST /v1/leads Track A for ${ch.slug} must return 200`);

        const rLeadB = await fetch(`${baseUrl}/v1/leads`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            kind: "local_paper_request",
            track: "specialist_contributor",
            company: `${ch.name} Private Table`,
            name: "Marcus Reid",
            email: `marcus@${ch.slug}.example.com`,
            path: reqPath,
            fields: {
              track: "specialist_contributor",
              specialty: "Private chef",
              expertise_pitch: `Seasonal in-home dining for ${ch.name} households.`,
              monthly_inquiry_cap: "10",
              consent: "true",
              pub_slug: ch.slug,
              chapter: ch.slug,
              pub_issue: "01",
            },
          }),
        });
        assert.equal(rLeadB.status, 200, `POST /v1/leads Track B for ${ch.slug} must return 200`);

        // 6) No-JS POST /thebirch/<slug>/request works cleanly and redirects to chapter thanks page
        const rNoJs = await fetch(`${baseUrl}${reqPath}`, {
          method: "POST",
          redirect: "manual",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            track: "anchor_sponsor",
            placement_interest: "half_page",
            company: `${ch.name} Dental`,
            category: "Dental, optometry & skin",
            preferred_format: "both",
            name: "Hannah Patel",
            email: `hannah@${ch.slug}.example.com`,
            consent: "true",
          }).toString(),
        });
        assert.equal(rNoJs.status, 303);
        assert.equal(rNoJs.headers.get("location"), `/editions/${ch.slug}/01/thanks?kind=request`);

        const rThanks = await fetch(`${baseUrl}/editions/${ch.slug}/01/thanks?kind=request`);
        assert.equal(rThanks.status, 200);
        assert.equal(rThanks.headers.get("x-robots-tag"), "noindex, nofollow");
        const thanksHtml = await rThanks.text();
        assert.ok(thanksHtml.includes(`href="${routesPath}"`), `thanks page for ${ch.slug} must link to ${routesPath}`);
        assert.ok(thanksHtml.includes(`href="${reqPath}"`), `thanks page for ${ch.slug} must link to ${reqPath}`);
      }

      // Confirm all 9 chapter-tagged leads (3 chapters x 3 submissions) persisted with exact chapter slug
      const stored = await leads.listBySource("local_paper_request", 30);
      assert.equal(stored.length, 9);
      for (const ch of CHAPTERS) {
        const chLeads = stored.filter((l) => l.meta.pub_slug === ch.slug && l.meta.chapter === ch.slug);
        assert.equal(chLeads.length, 3, `expected 3 leads tagged for chapter ${ch.slug}`);
      }
      assert.equal(fridayPayloads.length, 9);
      for (const ch of CHAPTERS) {
        const chCrm = fridayPayloads.filter((p) => {
          const m = (p.meta ?? {}) as Record<string, unknown>;
          return m.pub_slug === ch.slug && m.chapter === ch.slug;
        });
        assert.equal(chCrm.length, 3, `expected 3 CRM payloads tagged for chapter ${ch.slug}`);
      }

      // 7) Even when EDITIONS_PREVIEW_TOKEN is unset OR EDITIONS_PUBLIC_ENABLED+EDITIONS_INDEX_ENABLED=true, all 6 routes stay 200 + noindex, nofollow
      delete process.env.EDITIONS_PREVIEW_TOKEN;
      process.env.EDITIONS_PUBLIC_ENABLED = "true";
      process.env.EDITIONS_INDEX_ENABLED = "true";
      for (const ch of CHAPTERS) {
        for (const p of [`/thebirch/${ch.slug}/request`, `/thebirch/${ch.slug}/routes`]) {
          const r = await fetch(`${baseUrl}${p}`, { redirect: "manual" });
          assert.equal(r.status, 200, `${p} must stay 200 even with public+index flags enabled`);
          assert.equal(r.headers.get("x-robots-tag"), "noindex, nofollow", `${p} must ALWAYS send noindex, nofollow`);
        }
      }
    });
  } finally {
    globalThis.fetch = origFetch;
    if (prevToken === undefined) delete process.env.EDITIONS_PREVIEW_TOKEN;
    else process.env.EDITIONS_PREVIEW_TOKEN = prevToken;
    if (prevPublic === undefined) delete process.env.EDITIONS_PUBLIC_ENABLED;
    else process.env.EDITIONS_PUBLIC_ENABLED = prevPublic;
    if (prevIndex === undefined) delete process.env.EDITIONS_INDEX_ENABLED;
    else process.env.EDITIONS_INDEX_ENABLED = prevIndex;
    if (prevAlerts === undefined) delete process.env.SALES_ALERTS_DISABLED;
    else process.env.SALES_ALERTS_DISABLED = prevAlerts;
    if (prevFridayUrl === undefined) delete process.env.FRIDAY_API_URL;
    else process.env.FRIDAY_API_URL = prevFridayUrl;
    if (prevFridayKey === undefined) delete process.env.FRIDAY_API_KEY;
    else process.env.FRIDAY_API_KEY = prevFridayKey;
    if (prevFridayDisabled === undefined) delete process.env.FRIDAY_PUSH_DISABLED;
    else process.env.FRIDAY_PUSH_DISABLED = prevFridayDisabled;
  }
});
