/**
 * /ads/admin negotiated-rate endpoint and CSV exports, over HTTP against the real router on an in-memory Postgres (PGlite).
 * No network, no Stripe, no production data.
 */
import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { PGlite } from "@electric-sql/pglite";
import adserverRouter from "../src/routes/adserver";
import * as store from "../src/lib/adserver/store";
import { sign } from "../src/lib/adserver/auth";

test("admin rates endpoint: sign-in required, validates, saves, logs who; commission shows in the exports; USD and promo campaigns refuse rates", async () => {
  const db = new PGlite();
  store.setAdPoolForTests(db as unknown as store.Queryable, "ads_rates_route_test");
  const app = express();
  app.use(adserverRouter);
  const server = app.listen(0);
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const cookie = `br_ads_adm=${encodeURIComponent(sign("adm", { e: "randy@silverbirchgrowth.com" }, 3600_000))}`;
  const post = (path: string, body: unknown, auth = true) => fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json", ...(auth ? { cookie } : {}) }, body: JSON.stringify(body) });
  try {
    const { campaign: cad } = await store.createCampaign({ accountEmail: "agency@example.com", brand: "Route CAD", orderRef: "io_route_cad", budgetMicros: 1_000_000_000, currency: "cad", actor: "test" });
    const { campaign: usd } = await store.createCampaign({ accountEmail: "agency@example.com", brand: "Route USD", orderRef: "io_route_usd", budgetMicros: 1_000_000, currency: "usd", actor: "test" });
    const { campaign: promo } = await store.createCampaign({ accountEmail: "agency@example.com", brand: "Route promo", orderRef: "io_route_promo", orderKind: "promo street100", budgetMicros: 1_000_000, currency: "cad", actor: "test" });

    assert.equal((await post(`/ads/admin/campaigns/${cad.id}/rates`, { cpm: "52.50" }, false)).status, 401);
    assert.equal((await post(`/ads/admin/campaigns/${cad.id}/rates`, { cpm: "0" })).status, 400);
    assert.equal((await post(`/ads/admin/campaigns/${cad.id}/rates`, { cpm: "9999" })).status, 400);
    assert.equal((await post(`/ads/admin/campaigns/${cad.id}/rates`, { commissionPct: "80" })).status, 400);
    assert.equal((await post(`/ads/admin/campaigns/${usd.id}/rates`, { cpm: "52.50" })).status, 400);
    assert.equal((await post(`/ads/admin/campaigns/${promo.id}/rates`, { cpm: "52.50" })).status, 400);
    assert.equal((await post(`/ads/admin/campaigns/00000000-0000-4000-8000-0000000000ff/rates`, { cpm: "52.50" })).status, 404);

    const ok = await post(`/ads/admin/campaigns/${cad.id}/rates`, { cpm: "52.50", cpc: "", commissionPct: "15", cpm_post_purchase: "63", note: "IO 1001" });
    assert.equal(ok.status, 200);
    const saved = (await store.getCampaign(cad.id))!;
    assert.equal(saved.negotiatedCpmCents, 5250);
    assert.equal(saved.negotiatedCpcCents, null);
    assert.deepEqual(saved.placementRates, { post_purchase: { cpmCents: 6300 } });
    assert.equal(saved.commissionBps, 1500);
    // USD campaigns can still track commission with no rate.
    assert.equal((await post(`/ads/admin/campaigns/${usd.id}/rates`, { commissionPct: "15" })).status, 200);
    assert.equal((await store.getCampaign(usd.id))!.commissionBps, 1500);
    const log = (await store.listRateLog([cad.id])).get(cad.id)!;
    assert.equal(log.length, 1);
    assert.equal(log[0]!.actor, "randy@silverbirchgrowth.com");
    assert.equal(log[0]!.note, "IO 1001");

    // Commission is earned on delivered spend only: spend $400 of the $1,000 CAD budget.
    await db.query(`UPDATE ads_rates_route_test.ad_campaigns SET spent_micros = 400000000 WHERE id = $1`, [cad.id]);
    const csv = await (await fetch(`${base}/ads/admin/export/commission.csv`, { headers: { cookie } })).text();
    assert.match(csv, /Route CAD/);
    assert.match(csv, /400\.00/);
    assert.match(csv, /60\.00/); // 15% of 400.00 delivered, nothing on the 600.00 unspent
    const all = await (await fetch(`${base}/ads/admin/export/campaigns.csv`, { headers: { cookie } })).text();
    assert.match(all, /negotiated_cpm/);
    assert.match(all, /commission_earned/);
    assert.equal((await fetch(`${base}/ads/admin/export/commission.csv`, { redirect: "manual" })).status, 302); // not signed in

    // The admin console loads with the new panels.
    const page = await fetch(`${base}/ads/admin`, { headers: { cookie } });
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /Negotiated rate and agency commission/);
    assert.match(html, /Agency commission earned/);
  } finally {
    server.close();
    store.setAdPoolForTests(null);
  }
});
