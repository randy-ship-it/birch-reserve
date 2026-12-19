/** Brand intake → Friday server-to-server proxy: secret only in X-Intake-Secret, never echoed; fallbacks. */
import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import type { AddressInfo } from "node:net";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, join } from "node:path";
import { createBrandIntakeProxy, markTest, publicGates } from "../src/routes/brandIntakeProxy";
import { isIntakeEvent } from "../src/lib/intakeEvents";

const SECRET = "test-only-not-a-real-secret-value";
const ENV = { FRIDAY_API_URL: "https://friday.example", FRIDAY_API_KEY: SECRET } as NodeJS.ProcessEnv;

/** Friday's v1.2 capability probe (GET /api/public/brand-categories) is answered here: 404 = strict v1 (live today). */
async function serve(env: NodeJS.ProcessEnv, fetchImpl: typeof fetch, v12 = false) {
  const app = express();
  app.set("trust proxy", false);
  const wrapped = (async (url: string, init?: RequestInit) =>
    String(url).endsWith("/api/public/brand-categories")
      ? v12 ? new Response(JSON.stringify({ categories: [{ key: "recovery_devices", label: "Recovery Devices & Equipment" }] }), { status: 200 }) : new Response("{}", { status: 404 })
      : fetchImpl(url, init as RequestInit)) as unknown as typeof fetch;
  app.use(createBrandIntakeProxy({ env, fetchImpl: wrapped }));
  const srv = app.listen(0);
  await new Promise((r) => srv.once("listening", r));
  const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  return { base, close: () => srv.close() };
}
const realFetch = globalThis.fetch;

test("create forwards to brand-intake-v1 POST with X-Intake-Secret + X-Org-Id; secret never in the response", async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ ok: true, id: "bi_abc12345", status: "draft", version: 0, editToken: "e".repeat(20), reportToken: "r".repeat(20) }), { status: 201 });
  }) as unknown as typeof fetch;
  const s = await serve(ENV, f);
  const r = await realFetch(`${s.base}/v1/brand-intake`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ roles: ["brand"], company_url: "" }) });
  const text = await r.text();
  s.close();
  assert.equal(r.status, 201);
  assert.equal(calls[0]!.url, "https://friday.example/api/public/brand-intake");
  const h = calls[0]!.init.headers as Record<string, string>;
  assert.equal(h["X-Intake-Secret"], SECRET);
  assert.equal(h["X-Org-Id"], "birchreserve");
  assert.ok(!("Authorization" in h));
  assert.ok(!text.includes(SECRET));
  assert.equal(r.headers.get("cache-control"), "private, no-store");
});

test("PATCH passes X-Edit-Token through; bad ids never reach Friday", async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const f = (async (url: string, init: RequestInit) => (calls.push({ url, init }), new Response(JSON.stringify({ ok: true, status: "submitted", version: 1 }), { status: 200 }))) as unknown as typeof fetch;
  const s = await serve(ENV, f);
  const ok = await realFetch(`${s.base}/v1/brand-intake/bi_abc12345`, { method: "PATCH", headers: { "content-type": "application/json", "x-edit-token": "t".repeat(24) }, body: JSON.stringify({ submit: true, email: "a@b.co", website: "b.co", elapsed_ms: 3000 }) });
  const bad = await realFetch(`${s.base}/v1/brand-intake/..%2Fadmin`, { method: "PATCH", headers: { "content-type": "application/json" }, body: "{}" });
  s.close();
  assert.equal(ok.status, 200);
  assert.equal((calls[0]!.init.headers as Record<string, string>)["X-Edit-Token"], "t".repeat(24));
  assert.equal(bad.status, 404);
  assert.equal(calls.length, 1);
});

test("no Friday config → 503 friday_not_configured (client falls back to its labelled mock)", async () => {
  const s = await serve({} as NodeJS.ProcessEnv, (async () => assert.fail("must not call Friday")) as unknown as typeof fetch);
  const r = await realFetch(`${s.base}/v1/brand-intake`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  s.close();
  assert.equal(r.status, 503);
  assert.equal((await r.json()).error, "friday_not_configured");
});

test("brand-intake-v1 not deployed (404) → lead still pushed to Friday /api/intake with the same secret", async () => {
  const pushed: Array<{ url: string; init: RequestInit }> = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => (pushed.push({ url: String(url), init }), new Response("{}", { status: 201 }))) as unknown as typeof fetch;
  try {
    const f = (async () => new Response(JSON.stringify({ ok: false, error: "not_found" }), { status: 404 })) as unknown as typeof fetch;
    const s = await serve(ENV, f);
    const r = await realFetch(`${s.base}/v1/brand-intake`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ roles: ["brand", "sponsor"], email: "growth@example.com", website: "example.com", submit: true }) });
    const d = await r.json();
    s.close();
    assert.equal(r.status, 202);
    assert.deepEqual([d.fallback, d.lead], ["api_intake", true]);
    assert.equal(pushed[0]!.url, "https://friday.example/api/intake");
    const body = JSON.parse(String(pushed[0]!.init.body));
    assert.equal(body.org, "birchreserve");
    assert.match(body.source, /brand intake/i);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("v1 404 on a draft (no email) never pushes an anonymous lead", async () => {
  let pushed = 0;
  globalThis.fetch = (async () => (pushed++, new Response("{}", { status: 201 }))) as unknown as typeof fetch;
  try {
    const f = (async () => new Response("{}", { status: 404 })) as unknown as typeof fetch;
    const s = await serve(ENV, f);
    const r = await realFetch(`${s.base}/v1/brand-intake`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ roles: ["brand"] }) });
    const d = await r.json();
    s.close();
    assert.equal(r.status, 202);
    assert.deepEqual([d.fallback, d.lead, d.draft], ["api_intake", false, "local"]);
    assert.equal(pushed, 0);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("the secret's env names never appear in client sources; the browser only calls same-origin /v1 routes", () => {
  const root = resolve(process.cwd(), "../clinichub-media/src");
  const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : /\.(ts|tsx)$/.test(n) ? [join(d, n)] : []));
  const all = walk(root).map((f) => readFileSync(f, "utf8")).join("\n");
  assert.ok(!/FRIDAY_API_KEY|INTAKE_WEBHOOK_SECRET|X-Intake-Secret/.test(all), "secret names in client");
  const a = readFileSync(join(root, "lib/fridayBrandIntake.ts"), "utf8");
  assert.ok(!/fridayapp\.org/.test(a), "browser never calls Friday directly");
  assert.match(a, /\/v1\/brand-intake/);
});

test("Friday match results never reach the browser (internal only per v1.1 §3)", () => {
  const out = JSON.parse(publicGates(JSON.stringify({ status: "submitted", approvals: { kit: "pending_review" }, partner_match: { status: "linked", partner_name: "Private Clinic" }, existing_hub_partner_lead: true, is_a_hub: true, report: { status: { existing_hub_partner_lead: true }, proposed_deltas: [{ target: "tam" }] } })));
  assert.equal(out.partner_match, undefined);
  assert.equal(out.existing_hub_partner_lead, undefined);
  assert.equal(out.is_a_hub, undefined);
  assert.equal(out.report.status.existing_hub_partner_lead, undefined);
  assert.equal(out.report.proposed_deltas, undefined);
  assert.deepEqual(out.approvals, { kit: "pending_review" });
  assert.ok(!/Private Clinic|linked/.test(JSON.stringify(out)));
});

test("no match badge copy anywhere in the client", () => {
  const dir = resolve(process.cwd(), "../clinichub-media/src");
  const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : /\.(ts|tsx)$/.test(n) ? [join(d, n)] : []));
  const all = walk(dir).map((f) => readFileSync(f, "utf8")).join("\n").replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
  assert.ok(!/Linked to an existing hub partner/i.test(all));
});

test("intake funnel events: fixed side/action/detail lists only, so no personal data can ride in an event name", () => {
  assert.ok(isIntakeEvent("intake.advertiser.view.intake"));
  assert.ok(isIntakeEvent("intake.publisher.submit"));
  assert.ok(isIntakeEvent("intake.advertiser.cta_click.look_190"));
  assert.ok(!isIntakeEvent("intake.advertiser.submit.growth_examplebrand_com"));
  assert.ok(!isIntakeEvent("intake.buyer.view"));
  assert.ok(!isIntakeEvent("intake.advertiser.email_typed.email"));
});

test("channel geography: Street Team is Ontario now, Canada later; a US-only brand doesn't see it as available", async () => {
  const { channelEligibility, CHANNEL_GEO } = await import("../src/lib/kitCalc/channelGeo");
  const { advertiserActivation } = await import("../src/lib/kitCalc/activation");
  assert.equal(CHANNEL_GEO.find((c) => c.key === "street-team")!.label, "Ontario now, Canada later");
  assert.equal(channelEligibility("street-team", { sells_in: ["US"], ships_to: ["US"] }), "not_available");
  assert.equal(channelEligibility("street-team", { sells_in: ["CA"], ships_to: ["CA"], regions: ["BC"] }), "later");
  assert.equal(channelEligibility("street-team", { sells_in: ["CA"], ships_to: ["CA"], regions: ["ON"] }), "now");
  for (const k of ["scale-hubs", "calm-joints", "retail-network"] as const) assert.equal(channelEligibility(k, { sells_in: ["US"], ships_to: ["US"] }), "now");
  const a = advertiserActivation([100, 400], { sells_in: ["CA"], ships_to: ["CA"], regions: ["BC"] });
  assert.deepEqual(a.now, { min: 75, max: 300 });
  assert.deepEqual(a.later, { min: 100, max: 400 });
});

test("TEST records: only test@/test+…@silverbirchgrowth.com submissions get the [TEST] blurb", () => {
  assert.match(String((markTest({ email: "test+br-preview@silverbirchgrowth.com" }) as { blurb: string }).blurb), /^\[TEST\]/);
  assert.equal((markTest({ email: "growth@examplebrand.com" }) as { blurb?: string }).blurb, undefined);
});

test("v1.2 body on strict v1 Friday: downgraded BEFORE sending (one call, no retry): no geo/company_name/category/repeat_band, v1 margin alias", async () => {
  const bodies: Array<Record<string, unknown>> = [];
  const f = (async (_url: string, init: RequestInit) => (bodies.push(JSON.parse(String(init.body))), new Response(JSON.stringify({ ok: true, id: "bi_abc12345", status: "draft", version: 0, editToken: "e".repeat(20), reportToken: "r".repeat(20) }), { status: 201 }))) as unknown as typeof fetch;
  const v12 = { roles: ["brand"], geo: { sells: ["US"], ships: ["US"] }, company_name: "Example Co", category: "recovery_devices", calculator: { avg_cart_usd: 80, orders_per_month: 500, purchases_per_year: 2, margin_band: "30_50", repeat_band: "2_3" }, profile: { geography: "Sells in: USA" }, company_url: "" };
  const s1 = await serve(ENV, f);
  const r1 = await realFetch(`${s1.base}/v1/brand-intake`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(v12) });
  s1.close();
  assert.equal(r1.status, 201);
  assert.equal(bodies.length, 1);
  for (const k of ["geo", "company_name", "category"]) assert.ok(!(k in bodies[0]!), k);
  assert.deepEqual(bodies[0]!.calculator, { avg_cart_usd: 80, orders_per_month: 500, purchases_per_year: 2, margin_band: "20_40" });
  assert.deepEqual(bodies[0]!.profile, { geography: "Sells in: USA" });
  // Friday on v1.2: the body goes through as sent (Birch margin keys are canonical, repeat_band + category kept).
  const s2 = await serve(ENV, f, true);
  await realFetch(`${s2.base}/v1/brand-intake`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(v12) });
  s2.close();
  assert.equal(bodies.length, 2);
  assert.equal(bodies[1]!.category, "recovery_devices");
  assert.deepEqual(bodies[1]!.calculator, v12.calculator);
  assert.deepEqual(bodies[1]!.geo, v12.geo);
});

test("X-Client-IP: the visitor IP (first value, validated) goes to Friday server-side; junk is never forwarded", async () => {
  const hs: Array<Record<string, string>> = [];
  const f = (async (_u: string, init: RequestInit) => (hs.push(init.headers as Record<string, string>), new Response(JSON.stringify({ ok: true, id: "bi_abc12345", editToken: "e".repeat(20), reportToken: "r".repeat(20), version: 0 }), { status: 201 }))) as unknown as typeof fetch;
  const s = await serve(ENV, f);
  await realFetch(`${s.base}/v1/brand-intake`, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.7, 10.0.0.1" }, body: "{}" });
  await realFetch(`${s.base}/v1/brand-intake`, { method: "POST", headers: { "content-type": "application/json", "x-real-ip": "not-an-ip" }, body: "{}" });
  s.close();
  assert.equal(hs[0]!["X-Client-IP"], "203.0.113.7");
  assert.ok(!("X-Forwarded-For" in hs[0]!));
  assert.notEqual(hs[1]!["X-Client-IP"], "not-an-ip");
});

test("v1.1 exposure: US-only brand gets no Street Team now or later; Canada outside Ontario gets a later value", async () => {
  const { mockExposure, readExposure } = await import("../src/lib/kitCalc/activation");
  const us = mockExposure({ sells_in: ["US"], ships_to: ["US"] }).channels.find((c) => c.key === "street_team")!;
  assert.equal(us.eligible_now, false);
  assert.equal(us.now, null);
  assert.equal(us.later, null);
  const bc = mockExposure({ sells_in: ["CA"], ships_to: ["CA"], regions: ["BC"] }).channels.find((c) => c.key === "street_team")!;
  assert.equal(bc.now, null);
  assert.ok(bc.later && bc.later.max > bc.later.min);
  assert.equal(readExposure({ channels: [] }), null);
  assert.equal(readExposure(null), null);
});

test("excluded competing hubs never reach the browser: keys, flagged items and never-mention names are stripped", () => {
  const raw = { report: { hubs: [{ key: "a", name: "Good Hub", fit: 80 }, { key: "b", name: "Rival Hub", excluded: true }, { key: "c", name: "Other", status: "excluded_competes" }, { key: "k", name: "Clairvoyant Hub" }, { key: "kalaya", name: "Kalaya" }], excluded: [{ name: "Rival Hub", reason: "competes" }], excluded_hubs: ["x"], demand_fit: { anchor_hubs: [{ key: "a", name: "Good Hub" }], excluded_count: 2 }, exposure: { channels: [{ key: "hubs", competes: true }] } } };
  const out = publicGates(JSON.stringify(raw));
  assert.doesNotMatch(out, /exclu|compet|Rival|Clairvoyant/i);
  const o = JSON.parse(out);
  assert.deepEqual(o.report.hubs.map((h: { key: string }) => h.key), ["a"]); // Kalaya is never-mention (Randy, Nov 27 2026)
  assert.equal(o.report.demand_fit.anchor_hubs.length, 1);
});

test("retail copy reads exactly the retail-network estimate line everywhere", async () => {
  const { RETAIL_COPY, RETAIL_TAG, CHANNEL_TILES, EXPOSURE_CHANNELS } = await import("../src/lib/overhaul/brandIntake");
  assert.equal(RETAIL_COPY, "200+ locations, 500+ soon · 1MM+ captive recovery consumers · Canada + USA");
  assert.equal(CHANNEL_TILES.find((t) => t.key === "retail-network")!.line, `${RETAIL_COPY} · ${RETAIL_TAG}`);
  assert.equal(EXPOSURE_CHANNELS.find((t) => t.key === "retail-network")!.reach, RETAIL_COPY);
  assert.doesNotMatch(JSON.stringify([CHANNEL_TILES, EXPOSURE_CHANNELS]), /across Canada|retail locations|>120 locations/);
});

/* ---------------- 10:35 PM leak regression: drafts / autosave / PATCH never reach /api/intake ---------------- */
test("drafts, autosaves and PATCHes NEVER call Friday /api/intake, even when brand-intake v1 is missing (404)", async () => {
  const intake: string[] = [];
  globalThis.fetch = (async (url: string) => (intake.push(String(url)), new Response("{}", { status: 201 }))) as unknown as typeof fetch;
  try {
    const f = (async () => new Response(JSON.stringify({ ok: false, error: "not_found" }), { status: 404 })) as unknown as typeof fetch;
    const s = await serve(ENV, f);
    const post = (b: unknown) => realFetch(`${s.base}/v1/brand-intake`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
    const patch = (b: unknown) => realFetch(`${s.base}/v1/brand-intake/bi_abc12345`, { method: "PATCH", headers: { "content-type": "application/json", "x-edit-token": "t".repeat(24) }, body: JSON.stringify(b) });
    const drafts = [
      {}, // first autosave create
      { roles: ["brand"], calculator: { avg_cart_usd: 80 } },
      { roles: ["brand"], email: "", submit: true }, // empty email
      { roles: ["brand"], email: "   ", submit: true },
      { roles: ["brand"], email: "not-an-email", submit: true },
      { roles: ["brand"], email: "growth@example.com" }, // email but not a submit (autosave after typing)
      { roles: ["brand"], email: "growth@example.com", submit: false },
      { roles: ["brand"], email: "growth@example.com", submit: "true" },
      { roles: ["publisher"], website: "example.com", submit: true }, // submit without email
    ];
    for (const d of drafts) {
      const r = await post(d);
      const j = await r.json();
      assert.equal(j.lead, false, JSON.stringify(d));
    }
    for (const d of [...drafts, { roles: ["brand"], email: "growth@example.com", submit: true }]) await patch(d); // PATCH never falls back, even a full submit
    await realFetch(`${s.base}/v1/brand-intake/bi_abc12345/kit`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "growth@example.com" }) });
    await realFetch(`${s.base}/v1/brand-kit/download`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reportToken: "r".repeat(20), format: "pdf" }) });
    s.close();
    assert.deepEqual(intake.filter((u) => /\/api\/intake/.test(u)), []);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("sendIntake itself refuses a brand_intake draft or an email-less record (defence in depth)", async () => {
  const { sendIntake } = await import("../src/lib/overhaul/fridayIntake");
  let called = 0;
  globalThis.fetch = (async () => (called++, new Response("{}", { status: 201 }))) as unknown as typeof fetch;
  try {
    assert.equal((await sendIntake({ kind: "brand_intake", path: "/intake", meta: { submitted: false } }, ENV)).status, "skipped");
    assert.equal((await sendIntake({ kind: "brand_intake", email: "growth@example.com", path: "/intake", meta: { submitted: false } }, ENV)).status, "skipped");
    assert.equal((await sendIntake({ kind: "brand_intake", email: "", path: "/intake", meta: { submitted: true } }, ENV)).status, "skipped");
    assert.equal(called, 0);
    assert.equal((await sendIntake({ kind: "brand_intake", email: "growth@example.com", path: "/intake", meta: { submitted: true } }, ENV)).status, "sent");
    assert.equal(called, 1);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("v1.3 fast mode: website+email required (nothing sent otherwise); strict Friday → fast_unsupported; fast PATCH never forwarded", async () => {
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  let mode: "v13" | "strict" = "strict";
  const f = (async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body ?? "{}"));
    calls.push({ url, body });
    if (mode === "strict" && "submit_mode" in body) return new Response(JSON.stringify({ ok: false, error: "invalid", issues: [{ path: "submit_mode" }] }), { status: 400 });
    return new Response(JSON.stringify({ ok: true, id: "bi_abc12345", editToken: "e".repeat(20), reportToken: "r".repeat(20), version: 1, submit_mode: "fast", autofill: { fields: {}, needs_input: ["avg_cart_usd"] } }), { status: 201 });
  }) as unknown as typeof fetch;
  const s = await serve(ENV, f, true);
  const post = (b: unknown) => realFetch(`${s.base}/v1/brand-intake`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
  const r0 = await post({ submit_mode: "fast", website: "example.com" });
  assert.equal(r0.status, 400);
  assert.equal((await r0.json()).error, "fast_needs_website_email");
  assert.equal(calls.length, 0);
  const r1 = await post({ submit_mode: "fast", website: "example.com", email: "growth@example.com" });
  assert.equal(r1.status, 409);
  assert.equal((await r1.json()).error, "fast_unsupported");
  assert.equal(calls[0]!.body.submit, true);
  mode = "v13";
  const r2 = await post({ submit_mode: "fast", website: "example.com", email: "growth@example.com" });
  assert.equal(r2.status, 201);
  assert.equal((await r2.json()).submit_mode, "fast");
  const n = calls.length;
  const p = await realFetch(`${s.base}/v1/brand-intake/bi_abc12345`, { method: "PATCH", headers: { "content-type": "application/json", "x-edit-token": "t".repeat(24) }, body: JSON.stringify({ submit_mode: "fast" }) });
  s.close();
  assert.equal(p.status, 400);
  assert.equal((await p.json()).error, "fast_create_only");
  assert.equal(calls.length, n);
});

/* ------------------------------------------------------------------ partial-lead capture (Nov 19 2026 10:21 AM ET) */
import { PARTIAL_TAG, SUBMITTED_TAG, prepareStage, kitIntakeAlert, isScaleIntakeSource, KIT_INTAKE_ALERT_TO, agencyPartnerInterestOf, type IntakeLeadEvent, type KitIntakeAlert } from "../src/routes/brandIntakeProxy";

async function serveRL(fetchImpl: typeof fetch, leads: IntakeLeadEvent[], alerts: KitIntakeAlert[] = []) {
  const app = express();
  const wrapped = (async (url: string, init?: RequestInit) =>
    String(url).endsWith("/api/public/brand-categories") ? new Response("{}", { status: 404 }) : fetchImpl(url, init as RequestInit)) as unknown as typeof fetch;
  app.use(createBrandIntakeProxy({ env: ENV, fetchImpl: wrapped, recordLead: async (e) => void leads.push(e), sendAlert: async (a) => (alerts.push(a), { status: "sent" as const, id: "alert_test", to: a.to }) }));
  const srv = app.listen(0);
  await new Promise((r) => srv.once("listening", r));
  return { base: `http://127.0.0.1:${(srv.address() as AddressInfo).port}`, close: () => srv.close() };
}
const settle = () => new Promise((r) => setTimeout(r, 20));

test("partial without a valid email → 400 partial_needs_email; nothing forwarded, no lead row", async () => {
  const calls: string[] = [];
  const leads: IntakeLeadEvent[] = [];
  const f = (async (url: string) => (calls.push(String(url)), new Response("{}", { status: 201 }))) as unknown as typeof fetch;
  const s = await serveRL(f, leads);
  for (const email of [undefined, "", "nope", "a@b"]) {
    const r = await realFetch(`${s.base}/v1/brand-intake`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ roles: ["brand"], stage: "partial", ...(email === undefined ? {} : { email }) }) });
    assert.equal(r.status, 400);
    assert.equal((await r.json()).error, "partial_needs_email");
  }
  const p = await realFetch(`${s.base}/v1/brand-intake/bi_abc12345`, { method: "PATCH", headers: { "content-type": "application/json", "x-edit-token": "t".repeat(24) }, body: JSON.stringify({ stage: "partial" }) });
  await settle();
  s.close();
  assert.equal(p.status, 400);
  assert.equal(calls.length, 0);
  assert.equal(leads.length, 0);
});

test("partial with a valid email → forwarded as a DRAFT (no submit) tagged ABANDONED; Birch-only keys stripped; lead row 'partial'", async () => {
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  const leads: IntakeLeadEvent[] = [];
  const f = (async (url: string, init: RequestInit) => (calls.push({ url: String(url), body: JSON.parse(String(init.body)) }), new Response(JSON.stringify({ ok: true, id: "bi_part0001", status: "draft", version: 0, editToken: "e".repeat(20), reportToken: "r".repeat(20) }), { status: 201 }))) as unknown as typeof fetch;
  const s = await serveRL(f, leads);
  const r = await realFetch(`${s.base}/v1/brand-intake`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ roles: ["brand"], stage: "partial", submit: true, email: "Growth@Example.com", website: "example.com", blurb: "Intent: supplier only", src: "scale_mirror" }) });
  await settle();
  s.close();
  assert.equal(r.status, 201);
  const b = calls[0]!.body;
  assert.ok(!("stage" in b) && !("src" in b) && !("from_partial" in b) && !("submit" in b));
  assert.ok(String(b.blurb).startsWith(PARTIAL_TAG));
  assert.match(String(b.blurb), /Source: scale mirror\./);
  assert.match(String(b.blurb), /Intent: supplier only/);
  assert.deepEqual(leads.map((l) => [l.stage, l.fridayId, l.email]), [["partial", "bi_part0001", "growth@example.com"]]);
});

test("partial on a missing v1 (404) stays in the browser: no /api/intake push (legacy guard kept)", async () => {
  let pushed = 0;
  globalThis.fetch = (async () => (pushed++, new Response("{}", { status: 201 }))) as unknown as typeof fetch;
  try {
    const leads: IntakeLeadEvent[] = [];
    const s = await serveRL((async () => new Response("{}", { status: 404 })) as unknown as typeof fetch, leads);
    const r = await realFetch(`${s.base}/v1/brand-intake`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ roles: ["brand"], stage: "partial", email: "a@example.com" }) });
    const d = await r.json();
    await settle();
    s.close();
    assert.equal(r.status, 202);
    assert.deepEqual([d.fallback, d.lead, d.draft], ["api_intake", false, "local"]);
    assert.equal(pushed, 0);
    assert.equal(leads.length, 0);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("final submit on the partial record (PATCH submit + from_partial) flips it: SUBMITTED tag, no ABANDONED tag, lead row 'submitted'", async () => {
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  const leads: IntakeLeadEvent[] = [];
  const f = (async (url: string, init: RequestInit) => (calls.push({ url: String(url), body: JSON.parse(String(init.body)) }), new Response(JSON.stringify({ ok: true, status: "submitted", version: 1 }), { status: 200 }))) as unknown as typeof fetch;
  const s = await serveRL(f, leads);
  const r = await realFetch(`${s.base}/v1/brand-intake/bi_part0001`, { method: "PATCH", headers: { "content-type": "application/json", "x-edit-token": "t".repeat(24) }, body: JSON.stringify({ submit: true, from_partial: true, email: "a@example.com", website: "example.com", elapsed_ms: 4000, blurb: "Intent: supplier only" }) });
  await settle();
  s.close();
  assert.equal(r.status, 200);
  const b = calls[0]!.body;
  assert.equal(b.submit, true);
  assert.ok(!("from_partial" in b));
  assert.ok(String(b.blurb).startsWith(SUBMITTED_TAG));
  assert.ok(!String(b.blurb).includes("ABANDONED"));
  assert.deepEqual(leads.map((l) => [l.stage, l.fridayId]), [["submitted", "bi_part0001"]]);
});

test("prepareStage: a bad src tag is dropped; plain drafts are untouched", () => {
  assert.ok(!/Source:/.test(String(prepareStage({ stage: "partial", email: "a@example.com", src: "<script>" }).body.blurb)));
  const d = prepareStage({ roles: ["brand"], blurb: "x" });
  assert.deepEqual([d.stage, d.body.blurb, d.error], [null, "x", undefined]);
});

test("/api/track forwards to Friday per track-forwarding contract: secret, client IP, visitor id, real UA; body unchanged", async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const f = (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response(null, { status: 204 }); }) as unknown as typeof fetch;
  const s = await serve(ENV, f);
  const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1";
  const body = JSON.stringify({ e: "pageview", p: "/", s: "birchreserve.net" });
  const post = (h: Record<string, string>) => realFetch(`${s.base}/api/track`, { method: "POST", headers: { "content-type": "text/plain", "user-agent": UA, origin: "https://birchreserve.net", ...h }, body });
  const r1 = await post({ "x-real-ip": "203.0.113.7", "x-forwarded-for": "198.51.100.1, 10.0.0.1" });
  const r2 = await post({ "x-forwarded-for": "2001:db8::42, 10.0.0.1", origin: "https://www.scalehealth.ca" });
  const r3 = await post({ "x-real-ip": "not-an-ip" });
  const r4 = await post({ dnt: "1", "x-real-ip": "203.0.113.7" });
  s.close();
  for (const r of [r1, r2, r3, r4]) assert.equal(r.status, 204);
  assert.equal(calls.length, 3, "DNT hit is not forwarded");
  const h = calls.map((c) => c.init.headers as Record<string, string>);
  assert.equal(calls[0].url, "https://fridayapp.org/api/track");
  assert.equal(calls[0].init.body, body);
  assert.equal(h[0]["content-type"], "text/plain");
  assert.equal(h[0]["x-intake-secret"], SECRET);
  assert.equal(h[0]["x-client-ip"], "203.0.113.7");
  assert.equal(h[0]["user-agent"], UA);
  assert.equal(h[0].origin, "https://birchreserve.net");
  assert.match(h[0]["x-visitor-id"], /^[A-Za-z0-9_-]{16,128}$/);
  assert.equal(h[1]["x-client-ip"], "2001:db8::42");
  assert.equal(h[1].origin, "https://www.scalehealth.ca");
  assert.notEqual(h[1]["x-visitor-id"], h[0]["x-visitor-id"]);
  assert.equal(h[2]["x-client-ip"], undefined, "invalid IP is not forwarded");
  for (const x of h) for (const k of Object.keys(x)) assert.ok(!/geo|country|region|city|lat|lon/i.test(k), `no geo header (${k})`);
  if (process.env.SHOW_TRACK_HEADERS) for (const x of h) console.log("forwarded headers:", JSON.stringify({ ...x, "x-intake-secret": x["x-intake-secret"] ? "<redacted>" : undefined }));
});

test("/api/track: TRACK_FORWARD_DISABLED stops forwarding; no secret configured → no X-Intake-Secret", async () => {
  const calls: RequestInit[] = [];
  const f = (async (_u: string, init: RequestInit) => { calls.push(init); return new Response(null, { status: 204 }); }) as unknown as typeof fetch;
  const off = await serve({ ...ENV, TRACK_FORWARD_DISABLED: "true" }, f);
  assert.equal((await realFetch(`${off.base}/api/track`, { method: "POST", body: "{}", headers: { "user-agent": "x" } })).status, 204);
  off.close();
  assert.equal(calls.length, 0);
  const bare = await serve({} as NodeJS.ProcessEnv, f);
  await realFetch(`${bare.base}/api/track`, { method: "POST", body: "{}", headers: { "user-agent": "x", "x-real-ip": "203.0.113.9" } });
  bare.close();
  assert.equal(calls.length, 1);
  assert.equal((calls[0].headers as Record<string, string>)["x-intake-secret"], undefined);
  assert.equal((calls[0].headers as Record<string, string>)["x-client-ip"], "203.0.113.9");
});

test("isScaleIntakeSource: scale_mirror, ref=scale, and scalehealth.ca host; not a plain Birch intake", () => {
  assert.equal(isScaleIntakeSource({ src: "scale_mirror" }), true);
  assert.equal(isScaleIntakeSource({ ref: "scale" }), true);
  assert.equal(isScaleIntakeSource({ host: "scalehealth.ca" }), true);
  assert.equal(isScaleIntakeSource({ host: "www.scalehealth.ca" }), true);
  assert.equal(isScaleIntakeSource({ origin: "https://www.scalehealth.ca/intake" }), true);
  assert.equal(isScaleIntakeSource({ host: "birchreserve.net", ref: "nav" }), false);
  assert.equal(KIT_INTAKE_ALERT_TO.join(","), "randy@scalehealth.ca");
  assert.ok(!KIT_INTAKE_ALERT_TO.some((a) => /silverbirchgrowth/.test(a)));
});

test("kitIntakeAlert: Scale-sourced TEST submissions email only randy@scalehealth.ca, never SBG", () => {
  const a = kitIntakeAlert({
    body: { email: "test@example.com", website: "example.com", company_name: "TEST – Emma QA, ignore", roles: ["brand", "supplier"] },
    src: "scale_mirror",
    ref: "scale",
    host: "birchreserve.net",
    origin: "",
    fridayId: "bi_test0001",
    path: "/intake",
  });
  assert.equal(a.tag, "SCALE KIT");
  assert.equal(a.isTest, true);
  assert.deepEqual(a.to, ["randy@scalehealth.ca"]);
  assert.ok(!a.to.some((x) => /silverbirchgrowth/.test(x)));
  assert.match(a.title, /TEST – Emma QA, ignore/);
  assert.equal(a.via, "scalehealth.ca");
  assert.equal(a.rows.find(([k]) => k === "Source")?.[1], "via scalehealth.ca");
  assert.equal(a.replyTo, "test@example.com");
  assert.equal(a.rows.find(([k]) => k === "Agency partner interest"), undefined);
});

test("prepareStage strips agency_partner_interest (Friday strict) and keeps a labelled blurb line", () => {
  const withLine = prepareStage({ submit: true, email: "a@example.com", agency_partner_interest: true, blurb: "Agency partner interest: yes.\nIntent: supplier + hub." });
  assert.equal("agency_partner_interest" in withLine.body, false);
  assert.match(String(withLine.body.blurb), /Agency partner interest: yes\./);
  const fromBool = prepareStage({ email: "a@example.com", agency_partner_interest: false, blurb: "Intent: supplier only." });
  assert.equal("agency_partner_interest" in fromBool.body, false);
  assert.match(String(fromBool.body.blurb), /Agency partner interest: no\./);
  assert.match(String(fromBool.body.blurb), /Intent: supplier only/);
  assert.equal(agencyPartnerInterestOf(fromBool.body), false);
  assert.equal(agencyPartnerInterestOf({ agency_partner_interest: true }), true);
  assert.equal(agencyPartnerInterestOf({}), null);
});

test("kitIntakeAlert includes Agency partner interest when the blurb or boolean is present", () => {
  const yes = kitIntakeAlert({
    body: { email: "brand@example.com", website: "example.com", company_name: "Glow", roles: ["supplier"], blurb: "Agency partner interest: yes." },
    src: "scale_mirror",
    ref: "scale",
    host: "www.scalehealth.ca",
    origin: "https://www.scalehealth.ca",
    fridayId: "bi_agency01",
    path: "/intake",
  });
  assert.equal(yes.rows.find(([k]) => k === "Agency partner interest")?.[1], "Yes");
  const no = kitIntakeAlert({
    body: { email: "brand@example.com", website: "example.com", roles: ["supplier"], agency_partner_interest: false },
    src: null,
    ref: null,
    host: "birchreserve.net",
    origin: "",
    fridayId: null,
    path: "/intake",
  });
  assert.equal(no.rows.find(([k]) => k === "Agency partner interest")?.[1], "No");
});

test("kitIntakeAlert tags Advertise only (no supply) from the blurb", () => {
  const a = kitIntakeAlert({
    body: { email: "media@example.com", website: "example.com", company_name: "Glow", roles: ["brand"], blurb: "Intake choice: Advertise only (no supply): display and native ads, priced by CPM or CPC, on one or more hubs that fit. Advertise only (no supply): display and native ads, priced by CPM or CPC, on one or more hubs that fit the private commerce network. Niches: Postpartum." },
    src: "scale_mirror",
    ref: "scale",
    host: "www.scalehealth.ca",
    origin: "https://www.scalehealth.ca",
    fridayId: "bi_ads01",
    path: "/intake",
  });
  assert.equal(a.rows.find(([k]) => k === "Path")?.[1], "Advertise only (no supply)");
  const plain = kitIntakeAlert({
    body: { email: "brand@example.com", roles: ["supplier"], blurb: "Supply path: Supply Partner Only." },
    src: null,
    ref: null,
    host: "birchreserve.net",
    origin: "",
    fridayId: null,
    path: "/intake",
  });
  assert.equal(plain.rows.find(([k]) => k === "Path"), undefined);
});

test("final Scale submit (POST submit + src=scale_mirror) emails randy@scalehealth.ca; a partial does not", async () => {
  const leads: IntakeLeadEvent[] = [];
  const alerts: KitIntakeAlert[] = [];
  const f = (async (_url: string, init: RequestInit) => new Response(JSON.stringify({ ok: true, id: "bi_scale001", status: "submitted", version: 1 }), { status: 201 })) as unknown as typeof fetch;
  const s = await serveRL(f, leads, alerts);
  const part = await realFetch(`${s.base}/v1/brand-intake`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ roles: ["brand"], stage: "partial", email: "test@example.com", website: "example.com", src: "scale_mirror", ref: "scale" }) });
  await settle();
  assert.equal(part.status, 201);
  assert.equal(alerts.length, 0);
  const r = await realFetch(`${s.base}/v1/brand-intake`, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-host": "scalehealth.ca", origin: "https://scalehealth.ca" }, body: JSON.stringify({ roles: ["brand"], submit: true, email: "test@example.com", website: "example.com", company_name: "TEST – Emma QA, ignore", src: "scale_mirror", ref: "scale" }) });
  await settle();
  s.close();
  assert.equal(r.status, 201);
  assert.equal(leads.filter((l) => l.stage === "submitted").length, 1);
  assert.equal(alerts.length, 1);
  assert.deepEqual(alerts[0]!.to, ["randy@scalehealth.ca"]);
  assert.equal(alerts[0]!.tag, "SCALE KIT");
  assert.equal(alerts[0]!.via, "scalehealth.ca");
  assert.equal(alerts[0]!.rows.find(([k]) => k === "Source")?.[1], "via scalehealth.ca");
  assert.equal(alerts[0]!.isTest, true);
  assert.equal(alerts[0]!.rows.find(([k]) => k === "Friday id")?.[1], "bi_scale001");
});

test("X-Intake-Synthetic: validates secret, forwards X-Intake-Synthetic: 1 to Friday, suppresses BR leads and alerts, and guards HTML 5xx", async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const leads: IntakeLeadEvent[] = [];
  const alerts: KitIntakeAlert[] = [];
  let mode: "ok" | "html503" = "ok";
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    if (mode === "html503") return new Response("<html>503</html>", { status: 503 });
    return new Response(JSON.stringify({ ok: true, id: "bi_syn001", status: "submitted", version: 1 }), { status: 201 });
  }) as unknown as typeof fetch;
  const app = express();
  const wrapped = (async (url: string, init?: RequestInit) =>
    String(url).endsWith("/api/public/brand-categories") ? new Response("{}", { status: 404 }) : f(url, init as RequestInit)) as unknown as typeof fetch;
  app.use(createBrandIntakeProxy({
    env: { ...ENV, INTAKE_SYNTHETIC_SECRET: "syn-secret-123" },
    fetchImpl: wrapped,
    recordLead: async (e) => void leads.push(e),
    sendAlert: async (a) => (alerts.push(a), { status: "sent" as const, id: "alert_test", to: a.to }),
  }));
  const srv = app.listen(0);
  await new Promise((r) => srv.once("listening", r));
  const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  try {
    const r = await realFetch(`${base}/v1/brand-intake`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-intake-synthetic": "syn-secret-123" },
      body: JSON.stringify({ roles: ["brand"], submit: true, email: "qa+syn@silverbirchgrowth.com", website: "example.com" }),
    });
    await settle();
    assert.equal(r.status, 201);
    assert.equal(leads.length, 0);
    assert.equal(alerts.length, 0);
    assert.equal((calls[0]!.init.headers as Record<string, string>)["X-Intake-Synthetic"], "1");

    const bad = await realFetch(`${base}/v1/brand-intake`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-intake-synthetic": "wrong" },
      body: JSON.stringify({ roles: ["brand"], submit: true, email: "real@example.com", website: "example.com" }),
    });
    await settle();
    assert.equal(bad.status, 201);
    assert.equal(leads.length, 1);
    assert.equal(alerts.length, 1);
    assert.equal((calls[1]!.init.headers as Record<string, string>)["X-Intake-Synthetic"], undefined);

    mode = "html503";
    const errRes = await realFetch(`${base}/v1/brand-intake`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-intake-synthetic": "syn-secret-123" },
      body: JSON.stringify({ roles: ["brand"], submit: true, email: "qa+syn@silverbirchgrowth.com", website: "example.com" }),
    });
    assert.equal(errRes.status, 503);
    const errJson = await errRes.json();
    assert.equal(errJson.ok, false);
    assert.equal(errJson.error, "upstream_error");
  } finally {
    srv.close();
  }
});

test("kitIntakeAlert tags Source as via scalehealth.ca vs via birchreserve.net", () => {
  const scale = kitIntakeAlert({ body: { email: "a@example.com" }, src: "scale_mirror", ref: null, host: "www.scalehealth.ca", origin: "", fridayId: null, path: "/intake" });
  assert.equal(scale.via, "scalehealth.ca");
  assert.equal(scale.rows.find(([k]) => k === "Source")?.[1], "via scalehealth.ca");
  const birch = kitIntakeAlert({ body: { email: "a@example.com" }, src: null, ref: null, host: "birchreserve.net", origin: "", fridayId: "bi_x", path: "/intake" });
  assert.equal(birch.via, "birchreserve.net");
  assert.equal(birch.rows.find(([k]) => k === "Source")?.[1], "via birchreserve.net");
  assert.equal(birch.title.includes("Friday failed"), false);
});

test("Friday 5xx on a submitted intake still emails the team, tagged via scalehealth.ca", async () => {
  const alerts: KitIntakeAlert[] = [];
  const f = (async () => new Response("upstream down", { status: 503 })) as unknown as typeof fetch;
  const s = await serveRL(f, [], alerts);
  const r = await realFetch(`${s.base}/v1/brand-intake`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-host": "www.scalehealth.ca", origin: "https://www.scalehealth.ca" },
    body: JSON.stringify({ roles: ["brand"], submit: true, email: "brand@example.com", website: "example.com", company_name: "Acme Recovery", src: "scale_mirror" }),
  });
  await settle();
  s.close();
  assert.equal(r.status, 503);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0]!.via, "scalehealth.ca");
  assert.match(alerts[0]!.title, /Friday failed/);
  assert.match(String(alerts[0]!.rows.find(([k]) => k === "Friday")?.[1]), /failed \(HTTP 503\)/);
  assert.equal(alerts[0]!.to[0], "randy@scalehealth.ca");
});

test("legacy /api/intake failure on a v1 404 still emails the team", async () => {
  const alerts: KitIntakeAlert[] = [];
  globalThis.fetch = (async () => new Response("nope", { status: 500 })) as unknown as typeof fetch;
  try {
    const f = (async () => new Response(JSON.stringify({ ok: false, error: "not_found" }), { status: 404 })) as unknown as typeof fetch;
    const app = express();
    const wrapped = (async (url: string, init?: RequestInit) =>
      String(url).endsWith("/api/public/brand-categories") ? new Response("{}", { status: 404 }) : f(url, init as RequestInit)) as unknown as typeof fetch;
    app.use(createBrandIntakeProxy({ env: ENV, fetchImpl: wrapped, sendAlert: async (a) => (alerts.push(a), { status: "sent" as const, id: "alert_test", to: a.to }) }));
    const srv = app.listen(0);
    await new Promise((r) => srv.once("listening", r));
    const base = `http://127.0.0.1:${(srv.address() as import("node:net").AddressInfo).port}`;
    const r = await realFetch(`${base}/v1/brand-intake`, { method: "POST", headers: { "content-type": "application/json", host: "birchreserve.net" }, body: JSON.stringify({ roles: ["brand", "sponsor"], email: "growth@example.com", website: "example.com", submit: true, company_name: "North Clinic" }) });
    await settle();
    srv.close();
    assert.equal(r.status, 503);
    assert.equal((await r.json()).error, "intake_failed");
    assert.equal(alerts.length, 1);
    assert.match(alerts[0]!.title, /Friday failed/);
    assert.match(String(alerts[0]!.rows.find(([k]) => k === "Friday")?.[1]), /failed/);
    assert.equal(alerts[0]!.via, "birchreserve.net");
  } finally {
    globalThis.fetch = realFetch;
  }
});

/* ------------------------------------------------------------------ /intake ?qr= attribution */
import vm from "node:vm";
import { cleanIntakeQr, INTAKE_QR_MAX_LEN } from "../src/lib/overhaul/brandIntake";
import { renderSalesAlert } from "../src/lib/salesAlert";
import { cleanLeadMeta } from "../src/lib/leads";
import { PROMO_BOX_JS } from "../src/lib/adserver/promoBoxJs";
import {
  appendIntakeQr,
  captureIntakeQr,
  INTAKE_QR_COOKIE,
  INTAKE_QR_STORAGE_KEY,
  readIntakeQr,
  type QrBrowserEnv,
} from "../../clinichub-media/src/lib/intakeQr";

function memQrEnv(search: string, host = "birchreserve.net", backing?: { store: Map<string, string>; cookies: Map<string, string>; setLog: string[] }) {
  const b = backing ?? { store: new Map<string, string>(), cookies: new Map<string, string>(), setLog: [] };
  const env: QrBrowserEnv = {
    search,
    hostname: host,
    protocol: "https:",
    storage: {
      getItem: (k) => b.store.get(k) ?? null,
      setItem: (k, v) => void b.store.set(k, v),
    },
    getCookie: () => [...b.cookies.entries()].map(([k, v]) => `${k}=${v}`).join("; "),
    setCookie: (raw) => {
      b.setLog.push(raw);
      const [pair] = raw.split(";");
      const idx = pair!.indexOf("=");
      if (idx > 0) {
        const k = pair!.slice(0, idx).trim();
        const v = pair!.slice(idx + 1).trim();
        if (/Max-Age=0/i.test(raw)) b.cookies.delete(k);
        else b.cookies.set(k, v);
      }
    },
  };
  return { env, backing: b };
}

test("cleanIntakeQr: accepts clean tags, bounds length, and rejects header/HTML/markdown injection", () => {
  assert.equal(cleanIntakeQr("toronto-expo-01"), "toronto-expo-01");
  assert.equal(cleanIntakeQr("  Scale_Flyer.2026  "), "Scale_Flyer.2026");
  assert.equal(cleanIntakeQr("1"), "1");
  assert.equal(cleanIntakeQr("a".repeat(120)), "a".repeat(INTAKE_QR_MAX_LEN));
  for (const bad of [
    null,
    undefined,
    123,
    "",
    "   ",
    "../etc/passwd",
    ".hidden",
    "--flag",
    "<script>alert(1)</script>",
    "booth\r\nBcc: evil@example.com",
    "booth\nInjected: yes",
    "[click](https://evil.example)",
    "booth a",
    "booth;drop",
    "booth:val",
    'booth"quote',
  ]) {
    assert.equal(cleanIntakeQr(bad), null, `expected null for ${JSON.stringify(bad)}`);
  }
});

test("direct /intake?qr=... capture stores in sessionStorage and domain-scoped cookie", () => {
  const { env, backing } = memQrEnv("?ref=sticky_mobile&qr=toronto-expo", "www.scalehealth.ca");
  assert.equal(captureIntakeQr(env), "toronto-expo");
  assert.equal(readIntakeQr(env), "toronto-expo");
  assert.equal(backing.store.get(INTAKE_QR_STORAGE_KEY), "toronto-expo");
  assert.ok(
    backing.setLog.some((c) => c === `${INTAKE_QR_COOKIE}=toronto-expo; Path=/; SameSite=Lax; Secure; Domain=.scalehealth.ca`),
    backing.setLog.join("\n"),
  );
});

test("preserving qr across navigation to /intake, link propagation, cookie fallback, and explicit ?qr= precedence", () => {
  // 1. Land on homepage with ?qr=clinic-flyer-1
  const landing = memQrEnv("?qr=clinic-flyer-1", "birchreserve.net");
  assert.equal(captureIntakeQr(landing.env), "clinic-flyer-1");

  // 2. Link propagation preserves existing params and hashes, and never overwrites an explicit ?qr=
  assert.equal(appendIntakeQr("/intake?ref=hero_home", readIntakeQr(landing.env)), "/intake?ref=hero_home&qr=clinic-flyer-1");
  assert.equal(appendIntakeQr("/intake#inquire", readIntakeQr(landing.env)), "/intake?qr=clinic-flyer-1#inquire");
  assert.equal(appendIntakeQr("/intake?ref=nav&qr=link-tag", readIntakeQr(landing.env)), "/intake?ref=nav&qr=link-tag");
  assert.equal(appendIntakeQr("/intake?ref=nav", null), "/intake?ref=nav");

  // 3. Navigate to /intake?ref=hero_home without ?qr= in URL -> preserved via sessionStorage
  const nav = memQrEnv("?ref=hero_home", "birchreserve.net", landing.backing);
  assert.equal(captureIntakeQr(nav.env), "clinic-flyer-1");
  assert.equal(readIntakeQr(nav.env), "clinic-flyer-1");

  // 4. Cross-subdomain / new-tab navigation with empty sessionStorage -> preserved via br_intake_qr cookie
  const cookieOnly = memQrEnv("?ref=nav", "www.birchreserve.net", {
    store: new Map(),
    cookies: new Map(landing.backing.cookies),
    setLog: [],
  });
  assert.equal(readIntakeQr(cookieOnly.env), "clinic-flyer-1");

  // 5. Explicit ?qr= on /intake takes precedence over previously stored value and updates storage
  const override = memQrEnv("?ref=hero_home&qr=direct-booth", "birchreserve.net", landing.backing);
  assert.equal(readIntakeQr(override.env), "direct-booth");
  assert.equal(captureIntakeQr(override.env), "direct-booth");
  assert.equal(landing.backing.store.get(INTAKE_QR_STORAGE_KEY), "direct-booth");

  // 6. Invalid explicit ?qr= is rejected cleanly and does not leak or resurrect an old stored value
  const bad = memQrEnv("?ref=hero_home&qr=%3Cscript%3E", "birchreserve.net", landing.backing);
  assert.equal(readIntakeQr(bad.env), null);
  assert.equal(captureIntakeQr(bad.env), null);
  assert.equal(landing.backing.store.get(INTAKE_QR_STORAGE_KEY), "direct-booth");
});

test("PROMO_BOX_JS on server-rendered pages preserves standalone ?qr= without touching street-team br_st/br_qr", () => {
  const cookies: string[] = [];
  const ls = new Map<string, string>();
  const ss = new Map<string, string>();
  const ctx: Record<string, unknown> = {
    location: new URL("https://birchreserve.net/buy?qr=poster-7"),
    document: {
      readyState: "complete",
      get cookie() { return cookies.map((c) => c.split(";")[0]).join("; "); },
      set cookie(v: string) { cookies.push(v); },
      addEventListener() {},
      querySelectorAll: () => [],
      getElementById: () => null,
      head: { appendChild() {} },
    },
    localStorage: { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => void ls.set(k, v) },
    sessionStorage: { getItem: (k: string) => ss.get(k) ?? null, setItem: (k: string, v: string) => void ss.set(k, v) },
    history: { state: null, replaceState() {} },
    URL,
    URLSearchParams,
    Headers,
    fetch: async () => new Response("{}", { status: 200 }),
  };
  ctx.window = ctx;
  vm.runInNewContext(PROMO_BOX_JS, ctx);
  assert.equal(ss.get(INTAKE_QR_STORAGE_KEY), "poster-7");
  assert.ok(cookies.some((c) => c === "br_intake_qr=poster-7; Path=/; SameSite=Lax; Secure; Domain=.birchreserve.net"), cookies.join("\n"));
  assert.equal(cookies.some((c) => c.startsWith("br_st=")), false);
  assert.equal(cookies.some((c) => c.startsWith("br_qr=")), false);
});

test("qr flows alongside Ref into notification email (HTML + text), Friday primary payload, and BR leads meta", async () => {
  const fridayBodies: Array<Record<string, unknown>> = [];
  const leads: IntakeLeadEvent[] = [];
  const alerts: KitIntakeAlert[] = [];
  const f = (async (_url: string, init: RequestInit) => {
    fridayBodies.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify({ ok: true, id: "bi_qr0001", status: "submitted", version: 1 }), { status: 201 });
  }) as unknown as typeof fetch;
  const s = await serveRL(f, leads, alerts);
  const r = await realFetch(`${s.base}/v1/brand-intake`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-host": "scalehealth.ca", origin: "https://scalehealth.ca" },
    body: JSON.stringify({
      roles: ["supplier"],
      submit: true,
      email: "founder@example.com",
      website: "example.com",
      company_name: "North Recovery",
      src: "scale_mirror",
      ref: "sticky_mobile",
      qr: "clinic-flyer-01",
      blurb: "Intent: supplier only.",
    }),
  });
  await settle();
  s.close();

  assert.equal(r.status, 201);
  // Friday strict payload: raw ref/qr stripped from top-level keys; labelled lines right alongside each other in blurb
  const fb = fridayBodies[0]!;
  assert.equal("qr" in fb, false);
  assert.equal("ref" in fb, false);
  assert.equal("src" in fb, false);
  assert.match(String(fb.blurb), /Source: scale mirror\.\nRef: sticky_mobile\.\nQR: clinic-flyer-01\.\nIntent: supplier only\./);

  // Idempotent on re-running prepareStage
  const again = prepareStage({ ...fb, src: "scale_mirror", ref: "sticky_mobile", qr: "clinic-flyer-01" });
  assert.equal(String(again.body.blurb).split("QR: clinic-flyer-01.").length - 1, 1);
  assert.equal(String(again.body.blurb).split("Ref: sticky_mobile.").length - 1, 1);

  // Notification email: QR row sits immediately after Ref, and renders in both plain text and HTML
  assert.equal(alerts.length, 1);
  const refIdx = alerts[0]!.rows.findIndex(([k]) => k === "Ref");
  const qrIdx = alerts[0]!.rows.findIndex(([k]) => k === "QR");
  assert.ok(refIdx >= 0 && qrIdx === refIdx + 1, JSON.stringify(alerts[0]!.rows));
  assert.equal(alerts[0]!.rows[refIdx]![1], "sticky_mobile");
  assert.equal(alerts[0]!.rows[qrIdx]![1], "clinic-flyer-01");
  const rendered = renderSalesAlert(alerts[0]!);
  assert.match(rendered.text, /Ref: sticky_mobile\nQR: clinic-flyer-01/);
  assert.match(rendered.html, /Ref[\s\S]*?sticky_mobile[\s\S]*?QR[\s\S]*?clinic-flyer-01/);

  // Backend lead mirror preserves both ref and qr
  assert.equal(leads.length, 1);
  assert.equal(leads[0]!.ref, "sticky_mobile");
  assert.equal(leads[0]!.qr, "clinic-flyer-01");
  assert.deepEqual(cleanLeadMeta({ stage: "submitted", ref: "sticky_mobile", qr: "clinic-flyer-01", junk: "x" }), {
    stage: "submitted",
    ref: "sticky_mobile",
    qr: "clinic-flyer-01",
  });
});

test("server cookie fallback uses br_intake_qr when body omits qr, and explicit body qr takes precedence", async () => {
  const fridayBodies: Array<Record<string, unknown>> = [];
  const alerts: KitIntakeAlert[] = [];
  const f = (async (_url: string, init: RequestInit) => {
    fridayBodies.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify({ ok: true, id: "bi_qr0002", status: "submitted", version: 1 }), { status: 201 });
  }) as unknown as typeof fetch;
  const s = await serveRL(f, [], alerts);

  // Cookie fallback when body has no qr
  await realFetch(`${s.base}/v1/brand-intake`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: "other=1; br_intake_qr=from-cookie" },
    body: JSON.stringify({ roles: ["brand"], submit: true, email: "a@example.com", website: "example.com", ref: "hero_home" }),
  });
  // Explicit body qr wins over cookie
  await realFetch(`${s.base}/v1/brand-intake`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: "br_intake_qr=from-cookie" },
    body: JSON.stringify({ roles: ["brand"], submit: true, email: "b@example.com", website: "example.com", ref: "hero_home", qr: "from-body" }),
  });
  await settle();
  s.close();

  assert.match(String(fridayBodies[0]!.blurb), /Ref: hero_home\.\nQR: from-cookie\./);
  assert.equal(alerts[0]!.rows.find(([k]) => k === "QR")?.[1], "from-cookie");
  assert.match(String(fridayBodies[1]!.blurb), /Ref: hero_home\.\nQR: from-body\./);
  assert.equal(alerts[1]!.rows.find(([k]) => k === "QR")?.[1], "from-body");
});

test("legacy Friday /api/intake fallback includes qr alongside ref in meta, message, and notification email", async () => {
  const pushed: Array<Record<string, unknown>> = [];
  const alerts: KitIntakeAlert[] = [];
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    pushed.push(JSON.parse(String(init?.body ?? "{}")));
    return new Response("{}", { status: 201 });
  }) as unknown as typeof fetch;
  try {
    const f = (async () => new Response(JSON.stringify({ ok: false, error: "not_found" }), { status: 404 })) as unknown as typeof fetch;
    const s = await serveRL(f, [], alerts);
    const r = await realFetch(`${s.base}/v1/brand-intake`, {
      method: "POST",
      headers: { "content-type": "application/json", host: "birchreserve.net" },
      body: JSON.stringify({ roles: ["brand"], submit: true, email: "growth@example.com", website: "example.com", ref: "nav", qr: "booth-9" }),
    });
    await settle();
    s.close();

    assert.equal(r.status, 202);
    assert.equal(pushed.length, 1);
    const meta = pushed[0]!.meta as Record<string, unknown>;
    assert.equal(meta.ref, "nav");
    assert.equal(meta.qr, "booth-9");
    assert.match(String(pushed[0]!.message), /ref: nav\nqr: booth-9/);
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0]!.rows.find(([k]) => k === "Ref")?.[1], "nav");
    assert.equal(alerts[0]!.rows.find(([k]) => k === "QR")?.[1], "booth-9");
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("clean behavior when qr is absent: omitted from rendered email, Friday blurb, legacy meta, and lead event", async () => {
  const fridayBodies: Array<Record<string, unknown>> = [];
  const leads: IntakeLeadEvent[] = [];
  const alerts: KitIntakeAlert[] = [];
  const f = (async (_url: string, init: RequestInit) => {
    fridayBodies.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify({ ok: true, id: "bi_noqr01", status: "submitted", version: 1 }), { status: 201 });
  }) as unknown as typeof fetch;
  const s = await serveRL(f, leads, alerts);
  const r = await realFetch(`${s.base}/v1/brand-intake`, {
    method: "POST",
    headers: { "content-type": "application/json", host: "birchreserve.net" },
    body: JSON.stringify({ roles: ["brand"], submit: true, email: "plain@example.com", website: "example.com", ref: "hero_home", blurb: "Plain note." }),
  });
  await settle();
  s.close();

  assert.equal(r.status, 201);
  assert.doesNotMatch(String(fridayBodies[0]!.blurb), /QR:/);
  assert.match(String(fridayBodies[0]!.blurb), /Ref: hero_home\./);
  assert.equal(leads[0]!.ref, "hero_home");
  assert.equal(leads[0]!.qr, undefined);
  const rendered = renderSalesAlert(alerts[0]!);
  assert.match(rendered.text, /Ref: hero_home/);
  assert.doesNotMatch(rendered.text, /^QR:/m);
  assert.doesNotMatch(rendered.html, />QR</);
  // Absent on client too
  const emptyEnv = memQrEnv("?ref=hero_home", "birchreserve.net");
  assert.equal(readIntakeQr(emptyEnv.env), null);
  assert.equal(captureIntakeQr(emptyEnv.env), null);
});

test("fridayIntake client sends qr alongside ref on direct /intake?qr=... and after navigation via sessionStorage", async () => {
  const { fridayIntake } = await import("../../clinichub-media/src/lib/fridayBrandIntake");
  const sent: Array<Record<string, unknown>> = [];
  const ss = new Map<string, string>();
  const origWindow = (globalThis as { window?: unknown }).window;
  const origSessionStorage = (globalThis as { sessionStorage?: unknown }).sessionStorage;
  const origDocument = (globalThis as { document?: unknown }).document;
  const storage = {
    getItem: (k: string) => ss.get(k) ?? null,
    setItem: (k: string, v: string) => void ss.set(k, v),
    removeItem: (k: string) => void ss.delete(k),
  };
  let loc = new URL("https://birchreserve.net/intake?ref=hero_home&qr=direct-qr");
  (globalThis as { sessionStorage?: unknown }).sessionStorage = storage;
  (globalThis as { document?: unknown }).document = { cookie: "" };
  (globalThis as { window?: unknown }).window = {
    get location() { return loc; },
    sessionStorage: storage,
  };
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body ?? "{}")));
    return new Response(
      JSON.stringify({ ok: true, id: "bi_cli0001", status: "submitted", version: 1, editToken: "e".repeat(20), reportToken: "r".repeat(20), submit_mode: "fast", approvals: {} }),
      { status: 201 },
    );
  }) as unknown as typeof fetch;
  try {
    const payload = { schema: "birch-brand-intake/v1-draft" as const, role: "supplier" as const, roles: ["supplier" as const], site: "birchreserve.net", terms_version: "t" };
    // Direct /intake?ref=hero_home&qr=direct-qr
    captureIntakeQr();
    await fridayIntake().fast(payload, { email: "a@example.com", website: "example.com" });
    assert.equal(sent[0]!.ref, "hero_home");
    assert.equal(sent[0]!.qr, "direct-qr");

    // Navigate to /intake?ref=sticky_mobile (no ?qr= in URL) -> preserved from sessionStorage
    loc = new URL("https://birchreserve.net/intake?ref=sticky_mobile");
    await fridayIntake().fast(payload, { email: "b@example.com", website: "example.com" });
    assert.equal(sent[1]!.ref, "sticky_mobile");
    assert.equal(sent[1]!.qr, "direct-qr");

    // PATCH submit also carries qr alongside ref
    await fridayIntake().submit(
      { id: "bi_cli0001", editToken: "e".repeat(20), reportToken: "r".repeat(20), version: 0, partial: true },
      payload,
      { email: "b@example.com", website: "example.com" },
    );
    assert.equal(sent[2]!.ref, "sticky_mobile");
    assert.equal(sent[2]!.qr, "direct-qr");
  } finally {
    globalThis.fetch = realFetch;
    if (origWindow === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = origWindow;
    if (origSessionStorage === undefined) delete (globalThis as { sessionStorage?: unknown }).sessionStorage;
    else (globalThis as { sessionStorage?: unknown }).sessionStorage = origSessionStorage;
    if (origDocument === undefined) delete (globalThis as { document?: unknown }).document;
    else (globalThis as { document?: unknown }).document = origDocument;
  }
});
