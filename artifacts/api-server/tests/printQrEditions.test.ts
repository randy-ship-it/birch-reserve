/**
 * Permanent print QR redirect + 30-day publication attribution + non-hub publication slots
 * + isolated draft-gated request-only edition routes.
 * Runs fully offline against PGlite + MemoryLeadStore + an ephemeral Express HTTP server.
 */
import test from "node:test";
import assert from "node:assert/strict";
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

      // 3) Cookie grants access to reader edition (also test arbitrary parameterized pubSlug)
      const rRead = await fetch(`${baseUrl}/editions/rosedale/01`, { headers: { cookie: "br_ed_preview=draft-qa-secret-token" } });
      assert.equal(rRead.status, 200);
      assert.match(rRead.headers.get("x-robots-tag") ?? "", /noindex/i);
      const readHtml = await rRead.text();
      assertEditionIsolationAndHygiene(readHtml, "GET /editions/rosedale/01");
      assert.match(readHtml, /src="\/ads\/embed\.js"/);
      assert.match(readHtml, /data-br-slot="pub-rosedale-01\.p08"/);
      assert.match(readHtml, /data-br-slot="pub-rosedale-01\.p09"/);
      assert.match(readHtml, /Paid placement/);
      assert.match(readHtml, /House brand/);
      assert.match(readHtml, /\/editions\/rosedale\/request/);

      // Verify every data-br-format token on the reader page is a valid FORMATS key
      for (const m of readHtml.matchAll(/data-br-format="([^"]+)"/g)) {
        for (const key of m[1]!.split(",")) {
          assert.ok(VALID_FORMATS.has(key.trim()), `Unknown FORMATS key on edition page: ${key}`);
        }
      }

      // Parameterized slug works cleanly without hardcoding a publication title
      const rOther = await fetch(`${baseUrl}/editions/summerhill-north/02`, { headers: { "x-editions-preview": "draft-qa-secret-token" } });
      assert.equal(rOther.status, 200);
      const otherHtml = await rOther.text();
      assertEditionIsolationAndHygiene(otherHtml, "GET /editions/summerhill-north/02");
      assert.match(otherHtml, /Summerhill North Digital Edition/);
      assert.match(otherHtml, /data-br-slot="pub-summerhill-north-02\.p08"/);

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

      // 6) Reader email signup form POST /editions/:pubSlug/:issue/signup -> 303 to thanks + stores lead
      const rSignup = await fetch(`${baseUrl}/editions/rosedale/01/signup`, {
        method: "POST",
        redirect: "manual",
        headers: { "content-type": "application/x-www-form-urlencoded", cookie: "br_ed_preview=draft-qa-secret-token" },
        body: new URLSearchParams({ email: "reader@example.com", qr_code: "lp-rosedale-01-sponsor-p11" }).toString(),
      });
      assert.equal(rSignup.status, 303);
      assert.equal(rSignup.headers.get("location"), "/editions/rosedale/01/thanks?kind=reader");
      const readerLeads = await leads.listBySource("email_capture", 20);
      assert.equal(readerLeads.length, 1);
      assert.equal(readerLeads[0]!.email, "reader@example.com");
      assert.equal(readerLeads[0]!.meta.qr, "lp-rosedale-01-sponsor-p11");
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
