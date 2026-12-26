/**
 * Rosedale Issue 01 anonymous survey API (v2: 7 chapters, 22 questions),
 * /thebirch/rosedale/survey redirect, static survey/edition asset serving,
 * withholding thresholds, leftover-group subtraction guard, v1 row preservation,
 * and copy hygiene.
 * Runs fully offline against PGlite + an ephemeral Express HTTP server.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import express from "express";
import { PGlite } from "@electric-sql/pglite";
import * as store from "../src/lib/adserver/store";
import { sign } from "../src/lib/adserver/auth";
import { hashResultsToken } from "../src/lib/editionSurvey";
import editionsRouter from "../src/routes/editions";

async function freshSurveyDb(applySqlFile = true): Promise<PGlite> {
  const pg = new PGlite();
  store.setAdPoolForTests(pg as unknown as Parameters<typeof store.setAdPoolForTests>[0]);
  if (applySqlFile) {
    const schema = store.adSchema();
    await pg.exec(`CREATE SCHEMA IF NOT EXISTS ${schema}; SET search_path TO ${schema};`);
    const subSql = fs.readFileSync(
      path.resolve(process.cwd(), "../../scripts/sql/2026-12-24-edition-subscribers.sql"),
      "utf8",
    );
    const surveyV1Sql = fs.readFileSync(
      path.resolve(process.cwd(), "../../scripts/sql/2026-12-24-edition-survey.sql"),
      "utf8",
    );
    const surveyV2Sql = fs.readFileSync(
      path.resolve(process.cwd(), "../../scripts/sql/2026-12-24-edition-survey-v2.sql"),
      "utf8",
    );
    await pg.exec(subSql);
    await pg.exec(surveyV1Sql);
    await pg.exec(surveyV2Sql);
  }
  return pg;
}

async function withServer(fn: (baseUrl: string) => Promise<void>): Promise<void> {
  const app = express();
  app.use(editionsRouter);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

function withEnv(
  vars: Record<string, string | undefined>,
  fn: () => Promise<void>,
): Promise<void> {
  const prev: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(vars)) {
    prev[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  return fn().finally(() => {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
}

test("static survey v2 and synced edition assets serve with correct MIME types, noindex, external CSP-safe config, and zero preview badge", async () => {
  await freshSurveyDb(false);
  await withEnv(
    { EDITIONS_PREVIEW_TOKEN: "survey-preview-tok", EDITIONS_PUBLIC_ENABLED: undefined },
    async () => {
      await withServer(async (baseUrl) => {
        // Open without preview token (200 + noindex, nofollow); unknown assets still 404
        const rOpen = await fetch(`${baseUrl}/editions/rosedale/01/survey.html`);
        assert.equal(rOpen.status, 200);
        assert.equal(rOpen.headers.get("x-robots-tag"), "noindex, nofollow");

        const rMissing = await fetch(`${baseUrl}/editions/rosedale/01/survey-missing.html`);
        assert.equal(rMissing.status, 404);
        assert.equal(rMissing.headers.get("x-robots-tag"), "noindex, nofollow");

        const assets: Array<[string, RegExp]> = [
          ["survey.html", /text\/html/i],
          ["survey.js", /javascript/i],
          ["survey.css", /text\/css/i],
          ["survey-config.js", /javascript/i],
          ["assets/img/calm-joints-card.jpg", /image\/jpeg/i],
          ["assets/img/calm-joints-wordmark.png", /image\/png/i],
          ["assets/img/salmon-centerpiece.jpg", /image\/jpeg/i],
        ];

        for (const [rel, mimeRe] of assets) {
          const r = await fetch(`${baseUrl}/editions/rosedale/01/${rel}`);
          assert.equal(r.status, 200, `${rel} must return 200`);
          assert.match(r.headers.get("content-type") ?? "", mimeRe, `${rel} MIME mismatch`);
          assert.equal(r.headers.get("x-robots-tag"), "noindex, nofollow", `${rel} must send noindex, nofollow`);
          const bytes = await r.arrayBuffer();
          assert.ok(bytes.byteLength > 20, `${rel} must be non-empty`);
        }

        // Verify survey.html v2 copy, 6 chapters / 16 questions, hidden #pvtop, external config script order, zero inline scripts
        const surveyHtml = await (
          await fetch(`${baseUrl}/editions/rosedale/01/survey.html`)
        ).text();
        assert.ok(
          surveyHtml.includes('<span class="conf">Issue 01 · February 2027</span>'),
          "survey.html top-right masthead must read Issue 01 · February 2027",
        );
        assert.ok(
          surveyHtml.includes('<span class="pvb" id="pvtop" hidden>Preview mode</span>'),
          "survey.html #pvtop badge must remain hidden by default",
        );
        assert.match(surveyHtml, /Six quiet chapters\. Sixteen honest questions\./);
        assert.equal((surveyHtml.match(/data-ch="/g) ?? []).length, 6, "survey.html must list 6 chapters");
        assert.doesNotMatch(surveyHtml, /<script>[\s\S]*?BIRCH_SURVEY_API/i, "survey.html must not contain inline scripts (CSP)");
        const cfgIdx = surveyHtml.indexOf('<script src="/editions/rosedale/01/survey-config.js"></script>');
        const jsIdx = surveyHtml.indexOf('<script src="/editions/rosedale/01/survey.js"></script>');
        assert.ok(cfgIdx > 0 && jsIdx > cfgIdx, "survey-config.js must load right before survey.js");
        assert.ok(surveyHtml.includes('<span class="draft">Issue 01 · Digital edition</span>'));
        assert.ok(surveyHtml.includes('href="/editions/rosedale/request"'));

        const cfgJs = await (
          await fetch(`${baseUrl}/editions/rosedale/01/survey-config.js`)
        ).text();
        assert.match(cfgJs, /window\.BIRCH_SURVEY_API\s*=\s*"\/editions\/rosedale\/01\/survey\/api"/);

        const surveyJs = await (
          await fetch(`${baseUrl}/editions/rosedale/01/survey.js`)
        ).text();
        assert.match(surveyJs, /VERSION=2/);
        assert.match(surveyJs, /\/editions\/rosedale\/01\/assets\/img\/group\.jpg/);
        assert.doesNotMatch(surveyJs, /_vercel\/insights\/script\.js/, "survey.js must not inject /_vercel/insights/script.js");
        assert.ok(surveyJs.includes('"id":"q23"'), "survey.js must include Toronto pulse question q23");
        assert.ok(surveyJs.includes('"id":"q24"') && surveyJs.includes('"id":"q25"'), "survey.js must include final-chapter demographics q24/q25");

        // Verify synced v2 chapter grid (6 .svcx cards) on the-split-after-nine.html
        const splitHtml = await (
          await fetch(`${baseUrl}/editions/rosedale/01/the-split-after-nine.html`)
        ).text();
        assert.equal((splitHtml.match(/class="svcx\b/g) ?? []).length, 6, "the-split-after-nine.html must have 6 .svcx chapter cards");
        assert.doesNotMatch(splitHtml, /class="svc\b/, "the-split-after-nine.html must use .svcx instead of .svc");
        assert.match(splitHtml, /Six quiet chapters\. Sixteen honest questions\./);
        assert.match(splitHtml, /Under 45 vs 45\+/);

        // Verify styles.css uses .svcx for survey cards so .svc does not leak onto birch-reserve-home.html
        const stylesCss = await (
          await fetch(`${baseUrl}/editions/rosedale/01/styles.css`)
        ).text();
        assert.match(stylesCss, /\.svch\{display:grid;grid-template-columns:repeat\(12,1fr\)/);
        assert.match(stylesCss, /\.svcx\{grid-column:span 4\}/);
        assert.match(stylesCss, /\.ed-signup-card\{/);

        // Verify index.html teaser & rotating hero
        const indexHtml = await (
          await fetch(`${baseUrl}/editions/rosedale/01/index.html`)
        ).text();
        assert.match(indexHtml, /six chapters, sixteen sharp questions/i);
        assert.match(indexHtml, /class="cover-photo rot"/, "index.html must keep 4-photo rotating hero");
        assert.equal((indexHtml.match(/class="rs\s+/g) ?? []).length, 4);

        // Verify birch-reserve-home.html v2 cliffhanger copy & intact directory .svc grid
        const homeHtml = await (
          await fetch(`${baseUrl}/editions/rosedale/01/birch-reserve-home.html`)
        ).text();
        assert.match(homeHtml, /The Rosedale Survey\. Sixteen honest questions\. Results in Issue 02\./);
        assert.match(homeHtml, /<div class="svc">/);
      });
    },
  );
});

test("/thebirch/rosedale/survey redirect: open no-login 302 to /editions/rosedale/01/survey.html with noindex preserving query params", async () => {
  await freshSurveyDb(false);
  await withEnv(
    { EDITIONS_PREVIEW_TOKEN: "survey-alias-tok", EDITIONS_PUBLIC_ENABLED: undefined },
    async () => {
      await withServer(async (baseUrl) => {
        const rOpen = await fetch(`${baseUrl}/thebirch/rosedale/survey`, { redirect: "manual" });
        assert.equal(rOpen.status, 302);
        assert.equal(rOpen.headers.get("x-robots-tag"), "noindex, nofollow");
        assert.equal(rOpen.headers.get("location"), "/editions/rosedale/01/survey.html");

        const rQuery = await fetch(
          `${baseUrl}/thebirch/rosedale/survey?preview=survey-alias-tok&utm_source=print&utm_campaign=rosedale-01&qr=lp-rosedale-01-survey`,
          { redirect: "manual" },
        );
        assert.equal(rQuery.status, 302);
        assert.equal(rQuery.headers.get("x-robots-tag"), "noindex, nofollow");
        const loc1 = new URL(rQuery.headers.get("location")!, "https://birchreserve.net");
        assert.equal(loc1.pathname, "/editions/rosedale/01/survey.html");
        assert.equal(loc1.searchParams.get("preview"), "survey-alias-tok");
        assert.equal(loc1.searchParams.get("utm_source"), "print");
        assert.equal(loc1.searchParams.get("utm_campaign"), "rosedale-01");
        assert.equal(loc1.searchParams.get("qr"), "lp-rosedale-01-survey");

        const rTrailing = await fetch(
          `${baseUrl}/thebirch/rosedale/survey/?utm_medium=qr&qr=lp-rosedale-01-survey`,
          {
            redirect: "manual",
            headers: { cookie: "br_ed_preview=survey-alias-tok" },
          },
        );
        assert.equal(rTrailing.status, 302);
        const loc2 = new URL(rTrailing.headers.get("location")!, "https://birchreserve.net");
        assert.equal(loc2.pathname, "/editions/rosedale/01/survey.html");
        assert.equal(loc2.searchParams.get("utm_medium"), "qr");
        assert.equal(loc2.searchParams.get("qr"), "lp-rosedale-01-survey");
      });
    },
  );
});

test("POST /submit (v2): single + multi validation, maxSelect/duplicate/length rejections, HTML stripping, idempotent dedupe, safe v1 acceptance, zero cookies", async () => {
  const pg = await freshSurveyDb(true);
  await withEnv(
    { EDITIONS_PREVIEW_TOKEN: "submit-tok", EDITIONS_PUBLIC_ENABLED: undefined },
    async () => {
      await withServer(async (baseUrl) => {
        const url = `${baseUrl}/editions/rosedale/01/survey/api/submit`;
        const hdrs = {
          "content-type": "application/json",
          "x-editions-preview": "submit-tok",
        };

        const postSubmit = (body: unknown) =>
          fetch(url, { method: "POST", headers: hdrs, body: JSON.stringify(body) });

        // Open without preview token (reaches validation directly, keeps noindex and zero cookies)
        const rEmpty = await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({}),
        });
        assert.equal(rEmpty.status, 400);
        assert.equal(rEmpty.headers.get("x-robots-tag"), "noindex, nofollow");
        assert.equal(rEmpty.headers.get("set-cookie"), null);

        // Unknown edition survey route still returns 404
        const rUnknown = await fetch(`${baseUrl}/editions/unknown-pub/99/survey/api/submit`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({}),
        });
        assert.equal(rUnknown.status, 404);

        // Unknown question ID rejected
        const rBadQ = await postSubmit({
          surveyId: "rosedale-01",
          version: 2,
          submissionId: "sub-bad-q-1",
          postalPrefix: "M4W",
          profile: "woman",
          answers: { q99: "yes" },
        });
        assert.equal(rBadQ.status, 400);

        // Unknown option ID rejected (including old v1 option on v2 q1)
        const rBadOpt = await postSubmit({
          surveyId: "rosedale-01",
          version: 2,
          submissionId: "sub-bad-opt-1",
          postalPrefix: "M4W",
          profile: "woman",
          answers: { q1: "25k_75k" },
        });
        assert.equal(rBadOpt.status, 400);

        // Non-string for single question rejected
        const rSingleArr = await postSubmit({
          surveyId: "rosedale-01",
          version: 2,
          submissionId: "sub-single-arr-1",
          postalPrefix: "M4W",
          profile: "woman",
          answers: { q1: ["35_44"] },
        });
        assert.equal(rSingleArr.status, 400);

        // Non-array for multi-select question (q8 / q11) rejected
        const rMultiStr = await postSubmit({
          surveyId: "rosedale-01",
          version: 2,
          submissionId: "sub-multi-str-1",
          postalPrefix: "M4W",
          profile: "woman",
          answers: { q8: "strength" },
        });
        assert.equal(rMultiStr.status, 400);

        // q8 with 3 items (> maxSelect: 2) rejected
        const rQ8Over = await postSubmit({
          surveyId: "rosedale-01",
          version: 2,
          submissionId: "sub-q8-over-1",
          postalPrefix: "M4W",
          profile: "woman",
          answers: { q8: ["strength", "pilates_yoga", "dog_walks"] },
        });
        assert.equal(rQ8Over.status, 400);

        // q11 with 4 items (> maxSelect: 3) rejected
        const rQ11Over = await postSubmit({
          surveyId: "rosedale-01",
          version: 2,
          submissionId: "sub-q11-over-1",
          postalPrefix: "M4T",
          profile: "man",
          answers: { q11: ["hosting_dinners", "wine_restaurants", "ski_muskoka", "wellness_travel"] },
        });
        assert.equal(rQ11Over.status, 400);

        // Duplicate options in multi-select rejected
        const rMultiDup = await postSubmit({
          surveyId: "rosedale-01",
          version: 2,
          submissionId: "sub-multi-dup-1",
          postalPrefix: "M4W",
          profile: "woman",
          answers: { q8: ["strength", "strength"] },
        });
        assert.equal(rMultiDup.status, 400);

        const rQ11Dup = await postSubmit({
          surveyId: "rosedale-01",
          version: 2,
          submissionId: "sub-q11-dup-1",
          postalPrefix: "M4W",
          profile: "woman",
          answers: { q11: ["hosting_dinners", "investing_founders", "hosting_dinners"] },
        });
        assert.equal(rQ11Dup.status, 400);

        // q22 write-in > 280 chars rejected
        const rQ22TooLong = await postSubmit({
          surveyId: "rosedale-01",
          version: 2,
          submissionId: "sub-q22-long-1",
          postalPrefix: "M4W",
          profile: "woman",
          answers: { q1: "35_44" },
          writeIns: { q22: "x".repeat(281) },
        });
        assert.equal(rQ22TooLong.status, 400);

        // Invalid postalPrefix rejected
        const rBadPrefix = await postSubmit({
          surveyId: "rosedale-01",
          version: 2,
          submissionId: "sub-bad-prefix-1",
          postalPrefix: "M5R",
          profile: "woman",
          answers: { q1: "35_44" },
        });
        assert.equal(rBadPrefix.status, 400);

        // Invalid write-in key rejected
        const rBadWriteIn = await postSubmit({
          surveyId: "rosedale-01",
          version: 2,
          submissionId: "sub-bad-wi-1",
          postalPrefix: "M4W",
          profile: "man",
          answers: { q1: "45_54" },
          writeIns: { confession: "wrong version write-in" },
        });
        assert.equal(rBadWriteIn.status, 400);

        // Unsupported version rejected
        const rBadVer = await postSubmit({
          surveyId: "rosedale-01",
          version: 3,
          submissionId: "sub-bad-ver-1",
          postalPrefix: "M4W",
          profile: "man",
          answers: { q1: "45_54" },
        });
        assert.equal(rBadVer.status, 400);

        // Valid v2 submission with single + multi (q8 max 2, q11 max 3) + HTML in q22 + empty/null keys stripped safely
        const validV2Payload = {
          surveyId: "rosedale-01",
          version: 2,
          submissionId: "11111111-2222-4333-8444-555555555555",
          postalPrefix: "M4W",
          profile: "woman",
          answers: {
            q1: "35_44",
            q2: "partnered_kids",
            q4: "75k_200k",
            q7: "",
            q8: ["strength", "pilates_yoga"],
            q10: null,
            q11: ["hosting_dinners", "investing_founders", "wellness_travel"],
            q21: "seriously_tempted",
          },
          writeIns: {
            q22: "  <b>We actually love</b> the neighbour's loud dog.  ",
          },
        };
        const rOk1 = await fetch(`${url}?preview=submit-tok`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(validV2Payload),
        });
        assert.equal(rOk1.status, 200);
        assert.equal(rOk1.headers.get("x-robots-tag"), "noindex, nofollow");
        assert.equal(rOk1.headers.get("set-cookie"), null, "/submit must never set cookies");
        assert.deepEqual(await rOk1.json(), { ok: true });

        // Duplicate submissionId -> idempotent 200, row count stays 1 and original answers preserved
        const rOk2 = await postSubmit({
          ...validV2Payload,
          answers: { q1: "65_plus" },
        });
        assert.equal(rOk2.status, 200);
        assert.deepEqual(await rOk2.json(), { ok: true });

        // Exactly 280-char q22 write-in accepted
        const r280 = await postSubmit({
          surveyId: "rosedale-01",
          version: 2,
          submissionId: "22222222-2222-4333-8444-555555555555",
          postalPrefix: "M4T",
          profile: "man",
          answers: { q1: "55_64" },
          writeIns: { q22: "a".repeat(280) },
        });
        assert.equal(r280.status, 200);

        // Safe acceptance of an in-flight v1 payload (stored under version=1, never crashes)
        const rV1 = await postSubmit({
          surveyId: "rosedale-01",
          version: 1,
          submissionId: "33333333-2222-4333-8444-555555555555",
          postalPrefix: "M4W",
          profile: "woman",
          answers: { q1: "25k_75k", q18: "eyeing" },
          writeIns: { confession: "Legacy v1 note." },
        });
        assert.equal(rV1.status, 200);

        const rows = await pg.query<{
          version: number;
          submission_id: string;
          answers: Record<string, string | string[]>;
          write_ins: Record<string, string>;
        }>(`SELECT version, submission_id, answers, write_ins FROM edition_survey_responses ORDER BY id`);
        assert.equal(rows.rows.length, 3);
        assert.equal(rows.rows[0]!.version, 2);
        assert.equal(rows.rows[0]!.answers.q1, "35_44");
        assert.deepEqual(rows.rows[0]!.answers.q8, ["strength", "pilates_yoga"]);
        assert.deepEqual(rows.rows[0]!.answers.q11, ["hosting_dinners", "investing_founders", "wellness_travel"]);
        assert.equal("q7" in rows.rows[0]!.answers, false, "empty answer must be stripped");
        assert.equal("q10" in rows.rows[0]!.answers, false, "null answer must be stripped");
        assert.equal(rows.rows[0]!.write_ins.q22, "We actually love the neighbour's loud dog.");
        assert.equal(rows.rows[1]!.write_ins.q22.length, 280);
        assert.equal(rows.rows[2]!.version, 1);
      });
    },
  );
});

test("POST /unlock: CASL consent_at only when optIn is true, postal validation, hashed token stored, subscriber sync only on optIn", async () => {
  const pg = await freshSurveyDb(true);
  await withEnv(
    { EDITIONS_PREVIEW_TOKEN: "unlock-tok", EDITIONS_PUBLIC_ENABLED: undefined },
    async () => {
      await withServer(async (baseUrl) => {
        const url = `${baseUrl}/editions/rosedale/01/survey/api/unlock`;
        const hdrs = {
          "content-type": "application/json",
          "x-editions-preview": "unlock-tok",
        };

        // Invalid Canadian postal code rejected
        const rBadPostal = await fetch(url, {
          method: "POST",
          headers: hdrs,
          body: JSON.stringify({
            surveyId: "rosedale-01",
            firstName: "Claire",
            email: "claire@example.org",
            postalCode: "90210",
            optIn: false,
          }),
        });
        assert.equal(rBadPostal.status, 400);

        // Unlock with optIn: false -> consent_at MUST be NULL, NOT added to edition_subscribers
        const rNoOpt = await fetch(url, {
          method: "POST",
          headers: hdrs,
          body: JSON.stringify({
            surveyId: "rosedale-01",
            firstName: "Claire",
            lastName: "M.",
            email: "Claire@Rosedale.Example.org",
            postalCode: "m4w1a8",
            optIn: false,
          }),
        });
        assert.equal(rNoOpt.status, 200);
        assert.equal(rNoOpt.headers.get("set-cookie"), null);
        const noOptJson = (await rNoOpt.json()) as { ok: boolean; resultsToken?: string };
        assert.equal(noOptJson.ok, true);
        assert.ok(noOptJson.resultsToken && noOptJson.resultsToken.length >= 32);

        const row1 = await pg.query<{
          email: string;
          postal_code: string;
          fsa: string;
          opt_in: boolean;
          consent_at: string | null;
          results_token_hash: string;
        }>(`SELECT email, postal_code, fsa, opt_in, consent_at, results_token_hash FROM edition_survey_unlocks`);
        assert.equal(row1.rows.length, 1);
        assert.equal(row1.rows[0]!.email, "claire@rosedale.example.org");
        assert.equal(row1.rows[0]!.postal_code, "M4W 1A8");
        assert.equal(row1.rows[0]!.fsa, "M4W");
        assert.equal(row1.rows[0]!.opt_in, false);
        assert.equal(row1.rows[0]!.consent_at, null);
        assert.notEqual(row1.rows[0]!.results_token_hash, noOptJson.resultsToken);
        assert.equal(row1.rows[0]!.results_token_hash, hashResultsToken(noOptJson.resultsToken!));

        const subsBefore = await pg.query(`SELECT email FROM edition_subscribers`);
        assert.equal(subsBefore.rows.length, 0);

        // Unlock with optIn: true -> consent_at populated AND upserted into edition_subscribers
        const rOpt = await fetch(url, {
          method: "POST",
          headers: hdrs,
          body: JSON.stringify({
            surveyId: "rosedale-01",
            firstName: "Devon",
            email: "devon@summerhill.example.org",
            postalCode: "M4T-2B3",
            optIn: true,
          }),
        });
        assert.equal(rOpt.status, 200);
        const optJson = (await rOpt.json()) as { ok: boolean; resultsToken?: string };
        assert.equal(optJson.ok, true);
        assert.ok(optJson.resultsToken);

        const row2 = await pg.query<{
          opt_in: boolean;
          consent_at: string | null;
          fsa: string;
        }>(
          `SELECT opt_in, consent_at, fsa FROM edition_survey_unlocks WHERE email = 'devon@summerhill.example.org'`,
        );
        assert.equal(row2.rows.length, 1);
        assert.equal(row2.rows[0]!.opt_in, true);
        assert.ok(row2.rows[0]!.consent_at !== null);
        assert.equal(row2.rows[0]!.fsa, "M4T");

        const subsAfter = await pg.query<{ email: string; fsa: string }>(
          `SELECT email, fsa FROM edition_subscribers`,
        );
        assert.equal(subsAfter.rows.length, 1);
        assert.equal(subsAfter.rows[0]!.email, "devon@summerhill.example.org");
        assert.equal(subsAfter.rows[0]!.fsa, "M4T");
      });
    },
  );
});

test("GET /results (v2): auth, v1 row isolation, q22 never returned, multi-select counts, under45/45plus splits, thresholds, and leftover subtraction guard", async () => {
  const pg = await freshSurveyDb(true);
  await withEnv(
    { EDITIONS_PREVIEW_TOKEN: "results-tok", EDITIONS_PUBLIC_ENABLED: undefined },
    async () => {
      await withServer(async (baseUrl) => {
        const apiBase = `${baseUrl}/editions/rosedale/01/survey/api`;
        const previewHdr = { "x-editions-preview": "results-tok" };

        // 1) Missing and invalid Bearer tokens return 401
        const rNoAuth = await fetch(`${apiBase}/results`, { headers: previewHdr });
        assert.equal(rNoAuth.status, 401);
        assert.equal(rNoAuth.headers.get("x-robots-tag"), "noindex, nofollow");

        const rBadAuth = await fetch(`${apiBase}/results`, {
          headers: { ...previewHdr, authorization: "Bearer not-a-real-token" },
        });
        assert.equal(rBadAuth.status, 401);

        // Obtain a valid resultsToken via /unlock
        const unlockRes = await fetch(`${apiBase}/unlock`, {
          method: "POST",
          headers: { ...previewHdr, "content-type": "application/json" },
          body: JSON.stringify({
            surveyId: "rosedale-01",
            firstName: "Reader",
            email: "reader@rosedale.example.org",
            postalCode: "M4W 1A8",
            optIn: false,
          }),
        });
        const { resultsToken } = (await unlockRes.json()) as { resultsToken: string };
        const authHdrs = { ...previewHdr, authorization: `Bearer ${resultsToken}` };

        type ResultsJson = {
          surveyId: string;
          version: number;
          questions: Record<
            string,
            {
              all: { n: number; withheld?: boolean; options?: Record<string, number> };
              segments: Record<string, { n?: number; withheld?: boolean; options?: Record<string, number> }>;
            }
          >;
        };

        const insertRow = async (
          id: string,
          version: number,
          postalPrefix: "M4W" | "M4T" | "Other",
          profile: "woman" | "man" | "undisclosed",
          answers: Record<string, string | string[]>,
          writeIns: Record<string, string> = {},
          isTest = false,
        ) => {
          await pg.query(
            `INSERT INTO edition_survey_responses (survey_id, version, submission_id, postal_prefix, profile, answers, write_ins, is_test)
             VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8)`,
            [
              "rosedale-01",
              version,
              id,
              postalPrefix,
              profile,
              JSON.stringify(answers),
              JSON.stringify(writeIns),
              isTest,
            ],
          );
        };

        // Seed 30 legacy v1 rows — must be preserved untouched and NEVER contaminate v2 aggregation
        for (let i = 1; i <= 30; i++) {
          await insertRow(
            `legacy-v1-${i}`,
            1,
            i <= 15 ? "M4W" : "M4T",
            i <= 15 ? "woman" : "man",
            { q1: "25k_75k", q4: "before_6", q8: "under_25" },
            { confession: `legacy secret ${i}` },
            false,
          );
        }

        // 2) Seed 9 live v2 rows + 5 test v2 rows -> live n = 9 (< 10), so ALL option breakdowns must be withheld
        for (let i = 1; i <= 9; i++) {
          await insertRow(
            `v2-${i}`,
            2,
            "M4W",
            "woman",
            { q1: "25_34", q4: "25k_75k", q8: ["strength", "pilates_yoga"] },
            { q22: `off the record secret ${i}` },
            false,
          );
        }
        for (let i = 1; i <= 5; i++) {
          await insertRow(
            `v2-test-${i}`,
            2,
            "M4W",
            "woman",
            { q1: "25_34", q4: "25k_75k" },
            { q22: `test secret ${i}` },
            true,
          );
        }

        const rUnder10 = await fetch(`${apiBase}/results`, { headers: authHdrs });
        assert.equal(rUnder10.status, 200);
        const textUnder10 = await rUnder10.text();
        assert.doesNotMatch(textUnder10, /off the record secret|legacy secret|test secret/i, "q22/write-ins must never be returned by /results");
        const dataUnder10 = JSON.parse(textUnder10) as ResultsJson;
        assert.equal(dataUnder10.surveyId, "rosedale-01");
        assert.equal(dataUnder10.version, 2);
        assert.equal("q22" in dataUnder10.questions, false, "results must never include q22 key");
        assert.equal(dataUnder10.questions.q4!.all.n, 9);
        assert.equal(dataUnder10.questions.q4!.all.withheld, true);
        assert.equal(dataUnder10.questions.q4!.all.options, undefined);
        assert.deepEqual(dataUnder10.questions.q4!.segments.M4W, { withheld: true });
        assert.deepEqual(dataUnder10.questions.q4!.segments.under45, { withheld: true });

        // 3) Bring up to 25 M4W/woman/under45 + 24 M4T/man/45plus (49 live v2 total):
        //    - all (n=49 >= 10) IS shown (including multi-select q8 where sum of option counts > n!)
        //    - ALL split pairs remain withheld because smaller side is 24 (< 25)
        for (let i = 10; i <= 25; i++) {
          await insertRow(
            `v2-${i}`,
            2,
            "M4W",
            "woman",
            { q1: i <= 14 ? "under_25" : "35_44", q4: "25k_75k", q8: ["strength", "pilates_yoga"] },
            { q22: `off the record secret ${i}` },
            false,
          );
        }
        for (let i = 26; i <= 49; i++) {
          await insertRow(
            `v2-${i}`,
            2,
            "M4T",
            "man",
            { q1: i <= 35 ? "45_54" : i <= 44 ? "55_64" : "65_plus", q4: "under_25k", q8: ["dog_walks"] },
            { q22: `off the record secret ${i}` },
            false,
          );
        }

        const data49 = (await (await fetch(`${apiBase}/results`, { headers: authHdrs })).json()) as ResultsJson;
        assert.equal(data49.questions.q4!.all.n, 49);
        assert.equal(data49.questions.q4!.all.withheld, undefined);
        assert.deepEqual(data49.questions.q4!.all.options, {
          under_25k: 24,
          "25k_75k": 25,
          "75k_200k": 0,
          "200k_plus": 0,
          no_comment: 0,
        });
        // Multi-select q8: 49 respondents, 25 picked 2 options + 24 picked 1 option => total picks = 74 > 49
        assert.equal(data49.questions.q8!.all.n, 49);
        assert.deepEqual(data49.questions.q8!.all.options, {
          strength: 25,
          pilates_yoga: 25,
          run_cycle_ravine: 0,
          racquets_golf_ski: 0,
          dog_walks: 24,
        });
        assert.deepEqual(data49.questions.q4!.segments.M4W, { withheld: true });
        assert.deepEqual(data49.questions.q4!.segments.M4T, { withheld: true });
        assert.deepEqual(data49.questions.q4!.segments.woman, { withheld: true });
        assert.deepEqual(data49.questions.q4!.segments.man, { withheld: true });
        assert.deepEqual(data49.questions.q4!.segments.under45, { withheld: true });
        assert.deepEqual(data49.questions.q4!.segments["45plus"], { withheld: true });

        // 4) Add 1 more M4T + man + 65_plus row -> 25 vs 25 across all 3 pairs, leftover = 0 -> ALL 3 splits unlock on q4 & q8!
        //    AND on q1 itself, under45 / 45plus MUST stay withheld (tautological).
        await insertRow(
          "v2-50",
          2,
          "M4T",
          "man",
          { q1: "65_plus", q4: "no_comment", q8: ["strength", "dog_walks"] },
          { q22: "off the record secret 50" },
          false,
        );

        const data50 = (await (await fetch(`${apiBase}/results`, { headers: authHdrs })).json()) as ResultsJson;
        assert.equal(data50.questions.q4!.all.n, 50);
        assert.deepEqual(data50.questions.q4!.segments.M4W, {
          n: 25,
          options: { under_25k: 0, "25k_75k": 25, "75k_200k": 0, "200k_plus": 0, no_comment: 0 },
        });
        assert.deepEqual(data50.questions.q4!.segments.M4T, {
          n: 25,
          options: { under_25k: 24, "25k_75k": 0, "75k_200k": 0, "200k_plus": 0, no_comment: 1 },
        });
        assert.deepEqual(data50.questions.q4!.segments.woman, {
          n: 25,
          options: { under_25k: 0, "25k_75k": 25, "75k_200k": 0, "200k_plus": 0, no_comment: 0 },
        });
        assert.deepEqual(data50.questions.q4!.segments.man, {
          n: 25,
          options: { under_25k: 24, "25k_75k": 0, "75k_200k": 0, "200k_plus": 0, no_comment: 1 },
        });
        assert.deepEqual(data50.questions.q4!.segments.under45, {
          n: 25,
          options: { under_25k: 0, "25k_75k": 25, "75k_200k": 0, "200k_plus": 0, no_comment: 0 },
        });
        assert.deepEqual(data50.questions.q4!.segments["45plus"], {
          n: 25,
          options: { under_25k: 24, "25k_75k": 0, "75k_200k": 0, "200k_plus": 0, no_comment: 1 },
        });
        assert.deepEqual(data50.questions.q8!.segments["45plus"], {
          n: 25,
          options: { strength: 1, pilates_yoga: 0, run_cycle_ravine: 0, racquets_golf_ski: 0, dog_walks: 25 },
        });

        // q1 itself: M4W/M4T and woman/man unlock, while under45/45plus remain withheld (tautological)
        assert.equal(data50.questions.q1!.all.n, 50);
        assert.deepEqual(data50.questions.q1!.all.options, {
          under_25: 5,
          "25_34": 9,
          "35_44": 11,
          "45_54": 10,
          "55_64": 9,
          "65_plus": 6,
        });
        assert.equal(data50.questions.q1!.segments.M4W.n, 25);
        assert.equal(data50.questions.q1!.segments.M4T.n, 25);
        assert.deepEqual(data50.questions.q1!.segments.under45, { withheld: true });
        assert.deepEqual(data50.questions.q1!.segments["45plus"], { withheld: true });

        // 5) Leftover-group subtraction guard: add 1 leftover row (postal=Other, profile=undisclosed, no q1)
        //    all.n = 51, sideA + sideB = 50 -> leftover = 1 (in 1..9) -> ALL 3 pairs MUST be withheld on q4!
        await insertRow("v2-leftover-1", 2, "Other", "undisclosed", { q4: "200k_plus" }, {}, false);

        const data51 = (await (await fetch(`${apiBase}/results`, { headers: authHdrs })).json()) as ResultsJson;
        assert.equal(data51.questions.q4!.all.n, 51);
        assert.deepEqual(data51.questions.q4!.segments.M4W, { withheld: true });
        assert.deepEqual(data51.questions.q4!.segments.M4T, { withheld: true });
        assert.deepEqual(data51.questions.q4!.segments.woman, { withheld: true });
        assert.deepEqual(data51.questions.q4!.segments.man, { withheld: true });
        assert.deepEqual(data51.questions.q4!.segments.under45, { withheld: true });
        assert.deepEqual(data51.questions.q4!.segments["45plus"], { withheld: true });

        // Add 8 more leftover rows (total leftover = 9, still in 1..9) -> STILL withheld!
        for (let i = 2; i <= 9; i++) {
          await insertRow(`v2-leftover-${i}`, 2, "Other", "undisclosed", { q4: "200k_plus" }, {}, false);
        }
        const data59 = (await (await fetch(`${apiBase}/results`, { headers: authHdrs })).json()) as ResultsJson;
        assert.equal(data59.questions.q4!.all.n, 59);
        assert.deepEqual(data59.questions.q4!.segments.M4W, { withheld: true });
        assert.deepEqual(data59.questions.q4!.segments.woman, { withheld: true });
        assert.deepEqual(data59.questions.q4!.segments.under45, { withheld: true });

        // Add 10th leftover row (leftover = 10 >= 10) -> all 3 pairs safely unlock again!
        await insertRow("v2-leftover-10", 2, "Other", "undisclosed", { q4: "200k_plus" }, {}, false);
        const data60 = (await (await fetch(`${apiBase}/results`, { headers: authHdrs })).json()) as ResultsJson;
        assert.equal(data60.questions.q4!.all.n, 60);
        assert.equal(data60.questions.q4!.segments.M4W.n, 25);
        assert.equal(data60.questions.q4!.segments.M4T.n, 25);
        assert.equal(data60.questions.q4!.segments.woman.n, 25);
        assert.equal(data60.questions.q4!.segments.man.n, 25);
        assert.equal(data60.questions.q4!.segments.under45.n, 25);
        assert.equal(data60.questions.q4!.segments["45plus"].n, 25);

        // Verify legacy v1 rows are still completely untouched in Postgres
        const v1Count = await pg.query<{ c: string }>(
          `SELECT COUNT(*)::text AS c FROM edition_survey_responses WHERE version = 1`,
        );
        assert.equal(Number(v1Count.rows[0]!.c), 30, "existing v1 rows must remain untouched");
      });
    },
  );
});

test("store.db() boot DDL applies survey v2 migration idempotently while preserving existing v1 rows", async () => {
  const pg = new PGlite();
  store.setAdPoolForTests(pg as unknown as Parameters<typeof store.setAdPoolForTests>[0]);
  const schema = store.adSchema();
  await pg.exec(`CREATE SCHEMA IF NOT EXISTS ${schema}; SET search_path TO ${schema};`);
  const surveyV1Sql = fs.readFileSync(
    path.resolve(process.cwd(), "../../scripts/sql/2026-12-24-edition-survey.sql"),
    "utf8",
  );
  await pg.exec(surveyV1Sql);
  await pg.query(
    `INSERT INTO ${schema}.edition_survey_responses (survey_id, version, submission_id, postal_prefix, profile, answers, write_ins)
     VALUES ('rosedale-01', 1, 'pre-migration-v1-row', 'M4W', 'woman', '{"q1":"25k_75k"}'::jsonb, '{}'::jsonb)`,
  );

  // Boot DDL should succeed cleanly and preserve the pre-existing v1 row
  await store.db();
  const res = await pg.query<{ submission_id: string; version: number }>(
    `SELECT submission_id, version FROM ${schema}.edition_survey_responses WHERE submission_id = 'pre-migration-v1-row'`,
  );
  assert.equal(res.rows.length, 1);
  assert.equal(res.rows[0]!.version, 1);
});

test("missing survey tables (42P01) return clean 503 JSON instead of unhandled 500", async () => {
  await freshSurveyDb(false);
  await withEnv(
    { EDITIONS_PREVIEW_TOKEN: "missing-tbl-tok", EDITIONS_PUBLIC_ENABLED: undefined },
    async () => {
      await withServer(async (baseUrl) => {
        const apiBase = `${baseUrl}/editions/rosedale/01/survey/api`;
        const hdrs = {
          "content-type": "application/json",
          "x-editions-preview": "missing-tbl-tok",
        };

        const rSub = await fetch(`${apiBase}/submit`, {
          method: "POST",
          headers: hdrs,
          body: JSON.stringify({
            surveyId: "rosedale-01",
            version: 2,
            submissionId: "missing-table-sub-1",
            postalPrefix: "M4W",
            profile: "woman",
            answers: { q1: "35_44" },
          }),
        });
        assert.equal(rSub.status, 503);
        assert.deepEqual(await rSub.json(), { error: "Survey storage is not initialized yet." });

        const rUnl = await fetch(`${apiBase}/unlock`, {
          method: "POST",
          headers: hdrs,
          body: JSON.stringify({
            surveyId: "rosedale-01",
            firstName: "Claire",
            email: "claire@example.org",
            postalCode: "M4W 1A8",
            optIn: false,
          }),
        });
        assert.equal(rUnl.status, 503);
        assert.deepEqual(await rUnl.json(), { error: "Survey storage is not initialized yet." });

        const rRes = await fetch(`${apiBase}/results`, {
          headers: { ...hdrs, authorization: "Bearer some-token-value" },
        });
        assert.equal(rRes.status, 503);
        assert.deepEqual(await rRes.json(), { error: "Survey storage is not initialized yet." });
      });
    },
  );
});

test("banned-copy grep across artifacts/api-server/src/editions/rosedale/01/", () => {
  const bundleDir = path.resolve(process.cwd(), "src/editions/rosedale/01");
  const textExts = new Set([".html", ".js", ".css", ".svg", ".txt", ".json"]);
  const walk = (dir: string, rel = ""): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((ent) => {
      const next = rel ? `${rel}/${ent.name}` : ent.name;
      return ent.isDirectory() ? walk(path.join(dir, ent.name), next) : [next];
    });

  const bannedPatterns: Array<[string, RegExp]> = [
    ["Scale Health", /scale\s*health|scalehealth/i],
    ["Align (non-CSS)", /\balign\b(?![\s]*[-:=])/i],
    ["CHI", /\bchi\b/i],
    ["Mullet", /\bmullet\b/i],
    ["banned personal name R", new RegExp("\\b\\u0072\\u0061\\u006e\\u0064\\u0079\\b", "i")],
    ["banned personal name G", new RegExp("\\b\\u0067\\u006f\\u0072\\u0064\\u006f\\u006e\\b", "i")],
    ["banned surname U", new RegExp("\\b\\u0075\\u006c\\u006c\\u006d\\u0061\\u006e\\b", "i")],
    ["banned title F", new RegExp("\\b\\u0066\\u006f\\u0075\\u006e\\u0064\\u0065\\u0072\\b", "i")],
    ["exclusive", /\bexclusive\b/i],
    ["House ad", /house[\s_-]*ad/i],
    ["House partner", /house\s+partner/i],
    ["Our brand", /our\s+brand/i],
    ["Four good addresses", /four\s+good\s+addresses/i],
    ["Winter citrus, fennel", /winter\s+citrus,\s*fennel/i],
    ["AI-generated", /ai-generated/i],
    ["Quiet Intel", /quiet\s*intel/i],
    ["5,000 houses", /5,000\s+houses/i],
    ["Rosedale won't say", /rosedale\s+won'?t\s+say/i],
    ["em/en dash", /[\u2014\u2013]|&mdash;|&ndash;/i],
  ];

  const files = walk(bundleDir).filter((f) => textExts.has(path.extname(f).toLowerCase()));
  assert.ok(files.length >= 13, "expected all HTML, CSS, and JS files in rosedale/01");

  for (const rel of files) {
    const raw = fs.readFileSync(path.join(bundleDir, rel), "utf8");
    const visible = rel.endsWith(".html")
      ? raw.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, " ")
      : raw;

    for (const [label, re] of bannedPatterns) {
      if (label === "Align (non-CSS)" || label === "CHI") {
        if (!rel.endsWith(".css")) {
          assert.doesNotMatch(visible, re, `${rel} matched banned pattern: ${label}`);
        }
      } else {
        assert.doesNotMatch(raw, re, `${rel} matched banned pattern: ${label}`);
      }
    }
  }
});

test("verified expert quotes, stats, and source backlinks integrity across survey.html, survey.js, and the-split-after-nine.html", () => {
  const bundleDir = path.resolve(process.cwd(), "src/editions/rosedale/01");
  const surveyHtml = fs.readFileSync(path.join(bundleDir, "survey.html"), "utf8");
  const surveyJs = fs.readFileSync(path.join(bundleDir, "survey.js"), "utf8");
  const splitHtml = fs.readFileSync(path.join(bundleDir, "the-split-after-nine.html"), "utf8");

  const requiredUrls = [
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
  ];

  // Every verified URL appears on both the landing reading list and inside Chapter 06 data
  for (const url of requiredUrls) {
    assert.ok(surveyHtml.includes(`href="${url}"`), `survey.html must link verified source: ${url}`);
    assert.ok(surveyJs.includes(url), `survey.js Chapter 06 must link verified source: ${url}`);
  }

  // Every expert link in survey.html must open in a new tab with noopener noreferrer and carry data-expert-link
  const expertAnchors = [...surveyHtml.matchAll(/<a\b[^>]*data-expert-link="[^"]+"[^>]*>/gi)].map((m) => m[0]!);
  assert.equal(expertAnchors.length, requiredUrls.length, "survey.html must tag all 12 verified expert links");
  for (const tag of expertAnchors) {
    assert.match(tag, /target="_blank"/i, `expert anchor must open in new tab: ${tag}`);
    assert.match(tag, /rel="noopener noreferrer"/i, `expert anchor must set rel="noopener noreferrer": ${tag}`);
  }

  // Verbatim quotes and verified stats present cleanly
  const verbatimSnippets = [
    "Because I work primarily with couples in their 40s, the most common complaint is that they have stopped having sex or they're not having enough... It's evenly split. Men lose interest in sex, too.",
    "Can you reconcile the domestic and the erotic in one relationship?",
    "Desire needs space.",
    "In reality, it's perfectly normal to start a sexual encounter with no desire at all. Desire can emerge after or in response to arousal, rather than being there at the outset.",
    "Explains responsive desire and notes that desire often arises in response to context and intentional intimacy rather than arriving out of the blue like in the movies.",
  ];
  for (const quote of verbatimSnippets) {
    assert.ok(surveyHtml.includes(quote), `survey.html missing verified quote/paraphrase: ${quote}`);
    assert.ok(surveyJs.includes(quote), `survey.js missing verified quote/paraphrase: ${quote}`);
  }
  assert.ok(
    surveyJs.includes("Building anticipation is the key to pleasure. This has to do with this dopamine release."),
    "survey.js must include verified Dr. Jessica O'Reilly anticipation quote",
  );
  assert.match(surveyHtml, /4,175 adults.*97%.*86%.*91%/);
  assert.match(surveyHtml, /3,878 adults.*72%.*47%.*45%.*27%/);
  assert.match(surveyHtml, /none wrote for or endorsed The Birch, Rosedale/i);

  // Subtle cross-link from Love & Polls page into #voices and #intimacy
  assert.ok(splitHtml.includes('href="/editions/rosedale/01/survey.html#voices"'));
  assert.ok(splitHtml.includes('href="/editions/rosedale/01/survey.html#intimacy"'));
});

test("POST /event & GET /analytics: cookieless privacy-first beacons, strict validation, zero PII storage, and admin-gated summary", async () => {
  const pg = await freshSurveyDb(false);
  await store.db();
  await withEnv(
    {
      EDITIONS_PREVIEW_TOKEN: "analytics-preview-tok",
      EDITIONS_PUBLIC_ENABLED: undefined,
      ADS_ADMIN_KEY: "super-secret-admin-key-at-least-24-chars",
      ADS_ADMIN_EMAILS: "owner@birchreserve.net",
      ANALYTICS_LINK_VERSION: "1",
    },
    async () => {
      await withServer(async (baseUrl) => {
        const eventUrl = `${baseUrl}/editions/rosedale/01/event`;
        const summaryUrl = `${baseUrl}/editions/rosedale/01/analytics`;
        const previewHdr = { "x-editions-preview": "analytics-preview-tok", "content-type": "application/json" };

        // 1) /event is open without preview token (noindex + zero cookies); unknown edition returns 404
        const rUnknownEvent = await fetch(`${baseUrl}/editions/unknown!/01/event`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ event_name: "page_view" }),
        });
        assert.equal(rUnknownEvent.status, 404);
        assert.equal(rUnknownEvent.headers.get("x-robots-tag"), "noindex, nofollow");
        assert.equal(rUnknownEvent.headers.get("set-cookie"), null);

        // 2) Reject unsupported event_name and invalid chapter
        const rBadEvent = await fetch(eventUrl, {
          method: "POST",
          headers: previewHdr,
          body: JSON.stringify({ event_name: "custom_pii_dump" }),
        });
        assert.equal(rBadEvent.status, 400);

        const rBadChapter = await fetch(eventUrl, {
          method: "POST",
          headers: previewHdr,
          body: JSON.stringify({ event_name: "chapter_view", chapter: 9 }),
        });
        assert.equal(rBadChapter.status, 400);

        const rMissingChapter = await fetch(eventUrl, {
          method: "POST",
          headers: previewHdr,
          body: JSON.stringify({ event_name: "chapter_view" }),
        });
        assert.equal(rMissingChapter.status, 400);

        const rBadSponsorChapter = await fetch(eventUrl, {
          method: "POST",
          headers: previewHdr,
          body: JSON.stringify({ event_name: "sponsor_click", target_key: "calm_joints", chapter_num: 9 }),
        });
        assert.equal(rBadSponsorChapter.status, 400);

        // 3) Accept all valid events (including text/plain sendBeacon body), zero cookies, strip PII-like fields
        const events = [
          { event_name: "page_view", page_slug: "survey", ref_source: "utm:print", email: "secret@example.com", name: "Alice", ip: "1.2.3.4", answers: { q17: "weekly" } },
          { event_name: "page_view", page_slug: "the-split-after-nine", ref_source: "email@leak.com" },
          { event_name: "survey_start", page_slug: "survey", ref_source: "qr:lp-rosedale-01-survey" },
          { event_name: "chapter_view", page_slug: "survey", chapter: 6 },
          { event_name: "expert_link_click", page_slug: "survey", target_key: "oreilly_global_40s" },
          { event_name: "sponsor_click", page_slug: "survey", target_key: "calm_joints" },
          { event_name: "sponsor_click", page_slug: "survey", target_key: "calm_joints", chapter_num: 3 },
          { event_name: "share_click", page_slug: "survey", target_key: "hero_share" },
          { event_name: "survey_submit", page_slug: "survey" },
          { event_name: "survey_unlock", page_slug: "survey" },
          { event_name: "page_view", page_slug: "index", is_test: true },
        ];

        for (let i = 0; i < events.length; i++) {
          const r = await fetch(eventUrl, {
            method: "POST",
            headers: {
              "content-type": i === 0 ? "text/plain" : "application/json",
            },
            body: JSON.stringify(events[i]),
          });
          assert.equal(r.status, 202, `event #${i} should return 202`);
          assert.equal(r.headers.get("x-robots-tag"), "noindex, nofollow");
          assert.equal(r.headers.get("set-cookie"), null, "/event must never set cookies");
        }

        // Verify raw table stores ZERO PII (only aggregate columns, email-like ref_source nulled out)
        const schema = store.adSchema();
        const cols = await pg.query<{ column_name: string }>(
          `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'edition_analytics_events'`,
          [schema],
        );
        const colNames = new Set(cols.rows.map((r) => r.column_name));
        for (const forbidden of ["ip", "email", "name", "user_agent", "ua", "answers", "cookie", "visitor_hash"]) {
          assert.equal(colNames.has(forbidden), false, `edition_analytics_events must not have column ${forbidden}`);
        }
        const stored = await pg.query<{ ref_source: string | null; page_slug: string | null }>(
          `SELECT ref_source, page_slug FROM ${schema}.edition_analytics_events`,
        );
        assert.equal(stored.rows.length, events.length);
        assert.equal(
          stored.rows.some((r) => (r.ref_source ?? "").includes("@") || (r.page_slug ?? "").includes("@")),
          false,
          "email-like values must never be stored in edition_analytics_events",
        );

        // 4) GET /analytics requires admin auth (401 when unauthenticated)
        const rNoAuth = await fetch(summaryUrl);
        assert.equal(rNoAuth.status, 401);
        assert.equal(rNoAuth.headers.get("x-robots-tag"), "noindex, nofollow");

        // 5) GET /analytics succeeds with Bearer ADS_ADMIN_KEY (excludes is_test by default)
        const rKey = await fetch(summaryUrl, {
          headers: { authorization: "Bearer super-secret-admin-key-at-least-24-chars" },
        });
        assert.equal(rKey.status, 200);
        assert.equal(rKey.headers.get("x-robots-tag"), "noindex, nofollow");
        const keyBody = (await rKey.json()) as {
          ok: boolean;
          summary: {
            totalEvents: number;
            byEvent: Record<string, number>;
            byPage: Array<{ pageSlug: string; count: number }>;
            byChapter: Array<{ chapter: number; count: number }>;
            byExpertLink: Array<{ targetKey: string; count: number }>;
            bySponsorLink: Array<{ targetKey: string; count: number }>;
            byRefSource: Array<{ refSource: string; count: number }>;
          };
        };
        assert.equal(keyBody.ok, true);
        assert.equal(keyBody.summary.totalEvents, 10, "is_test row must be excluded by default");
        assert.equal(keyBody.summary.byEvent.page_view, 2);
        assert.equal(keyBody.summary.byEvent.survey_start, 1);
        assert.equal(keyBody.summary.byEvent.chapter_view, 1);
        assert.equal(keyBody.summary.byEvent.expert_link_click, 1);
        assert.equal(keyBody.summary.byEvent.sponsor_click, 2);
        assert.equal(keyBody.summary.byEvent.share_click, 1);
        assert.equal(keyBody.summary.byEvent.survey_submit, 1);
        assert.equal(keyBody.summary.byEvent.survey_unlock, 1);
        assert.deepEqual(keyBody.summary.byChapter, [{ chapter: 6, count: 1 }]);
        assert.deepEqual(keyBody.summary.byExpertLink, [{ targetKey: "oreilly_global_40s", count: 1 }]);
        assert.deepEqual(keyBody.summary.bySponsorLink, [{ targetKey: "calm_joints", count: 2 }]);
        assert.ok(keyBody.summary.byRefSource.some((r) => r.refSource === "utm:print" && r.count === 1));
        assert.ok(keyBody.summary.byRefSource.some((r) => r.refSource === "qr:lp-rosedale-01-survey" && r.count === 1));

        // 6) GET /analytics also succeeds with signed br_ads_adm cookie and ?include_test=true
        const admCookie = `br_ads_adm=${encodeURIComponent(sign("adm", { e: "owner@birchreserve.net" }, 3600_000))}`;
        const rCookie = await fetch(`${summaryUrl}?include_test=true`, {
          headers: { cookie: admCookie },
        });
        assert.equal(rCookie.status, 200);
        const cookieBody = (await rCookie.json()) as { summary: { totalEvents: number } };
        assert.equal(cookieBody.summary.totalEvents, 11);

        // 7) GET /analytics also succeeds with signed Friday ?k= link token
        const kTok = sign("ana", { v: "1", by: "owner@birchreserve.net" }, 3600_000);
        const rLink = await fetch(`${summaryUrl}?k=${encodeURIComponent(kTok)}`);
        assert.equal(rLink.status, 200);
      });
    },
  );
});

test("question_skip allow-list, zero PII storage, and < 10 withholding gate on 'Questions left blank' in both /results and /analytics", async () => {
  const pg = await freshSurveyDb(false);
  await store.db();
  const surveyJs = fs.readFileSync(
    path.resolve(process.cwd(), "src/editions/rosedale/01/survey.js"),
    "utf8",
  );
  assert.ok(
    surveyJs.includes("Skipping any question is completely fine. We only count aggregate skip rates, so your answers stay anonymous."),
    "Chapter 06 header must note anonymous aggregate skip rates",
  );
  assert.doesNotMatch(surveyJs, /rosedale\s+won'?t\s+say/i, "survey.js must not contain literal 'Rosedale won't say'");
  assert.ok(
    surveyJs.includes("The questions the neighbourhood skipped most will unlock here once enough neighbours weigh in."),
    "Unlocked results must include the < 10 placeholder copy for Questions left blank",
  );

  await withEnv(
    {
      EDITIONS_PREVIEW_TOKEN: "wontsay-preview-tok",
      EDITIONS_PUBLIC_ENABLED: undefined,
      ADS_ADMIN_KEY: "wontsay-admin-key-with-at-least-24-chars",
      ADS_ADMIN_EMAILS: "owner@birchreserve.net",
    },
    async () => {
      await withServer(async (baseUrl) => {
        const eventUrl = `${baseUrl}/editions/rosedale/01/event`;
        const analyticsUrl = `${baseUrl}/editions/rosedale/01/analytics`;
        const apiBase = `${baseUrl}/editions/rosedale/01/survey/api`;
        const previewHdr = { "x-editions-preview": "wontsay-preview-tok", "content-type": "application/json" };
        const adminHdr = { authorization: "Bearer wontsay-admin-key-with-at-least-24-chars" };

        // 1) Invalid question_id / mismatched chapter_num / missing fields rejected with 400
        for (const bad of [
          { event_name: "question_skip", question_id: "q99", chapter_num: 6 },
          { event_name: "question_skip", question_id: "email", chapter_num: 1 },
          { event_name: "question_skip", chapter_num: 6 },
          { event_name: "question_skip", question_id: "q17", chapter_num: 1 },
          { event_name: "question_skip", question_id: "q17", chapter_num: 9 },
          { event_name: "question_skip", question_id: "q17" },
        ]) {
          const r = await fetch(eventUrl, { method: "POST", headers: previewHdr, body: JSON.stringify(bad) });
          assert.equal(r.status, 400, `expected 400 for ${JSON.stringify(bad)}`);
          assert.equal(r.headers.get("set-cookie"), null);
        }

        // 2) Valid question_skip events (< 10 starts/views) are accepted (202, zero PII), but withheld in /analytics
        for (let i = 0; i < 9; i++) {
          const rStart = await fetch(eventUrl, {
            method: "POST",
            headers: previewHdr,
            body: JSON.stringify({ event_name: "chapter_view", chapter_num: 4 }),
          });
          assert.equal(rStart.status, 202);
          if (i < 6) {
            const rSkip = await fetch(eventUrl, {
              method: "POST",
              headers: previewHdr,
              body: JSON.stringify({
                event_name: "question_skip",
                question_id: "q17",
                chapter_num: 4,
                user_id: "u123",
                session_id: "s456",
                email: "leak@example.com",
                ip: "9.9.9.9",
                answer: "secret",
              }),
            });
            assert.equal(rSkip.status, 202);
            assert.equal(rSkip.headers.get("x-robots-tag"), "noindex, nofollow");
            assert.equal(rSkip.headers.get("set-cookie"), null);
          }
        }

        // Confirm zero PII columns in edition_analytics_events
        const schema = store.adSchema();
        const cols = await pg.query<{ column_name: string }>(
          `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'edition_analytics_events'`,
          [schema],
        );
        const colNames = new Set(cols.rows.map((r) => r.column_name));
        for (const forbidden of ["user_id", "session_id", "ip", "email", "name", "answers", "answer"]) {
          assert.equal(colNames.has(forbidden), false, `must not have PII column ${forbidden}`);
        }

        // Under 10 -> analytics wontSay MUST be withheld
        const rAna9 = await fetch(analyticsUrl, { headers: adminHdr });
        assert.equal(rAna9.status, 200);
        const ana9 = (await rAna9.json()) as {
          summary: {
            wontSay: {
              minResponses: number;
              sampleCount: number;
              withheld: boolean;
              questions: Array<{ questionId: string; chapter: number; skipCount: number; skipRate: number }>;
            };
          };
        };
        assert.equal(ana9.summary.wontSay.withheld, true);
        assert.equal(ana9.summary.wontSay.sampleCount, 9);
        assert.deepEqual(ana9.summary.wontSay.questions, []);

        // 10th chapter_view unlocks analytics wontSay with accurate skipCount & skipRate
        const r10 = await fetch(eventUrl, {
          method: "POST",
          headers: previewHdr,
          body: JSON.stringify({ event_name: "chapter_view", chapter_num: 4 }),
        });
        assert.equal(r10.status, 202);
        const rSkip2 = await fetch(eventUrl, {
          method: "POST",
          headers: previewHdr,
          body: JSON.stringify({ event_name: "question_skip", question_id: "q18", chapter_num: 4 }),
        });
        assert.equal(rSkip2.status, 202);

        const rAna10 = await fetch(analyticsUrl, { headers: adminHdr });
        assert.equal(rAna10.status, 200);
        const ana10 = (await rAna10.json()) as typeof ana9;
        assert.equal(ana10.summary.wontSay.withheld, false);
        assert.equal(ana10.summary.wontSay.sampleCount, 10);
        assert.deepEqual(ana10.summary.wontSay.questions, [
          { questionId: "q17", chapter: 4, skipCount: 6, skipRate: 60 },
          { questionId: "q18", chapter: 4, skipCount: 1, skipRate: 10 },
        ]);

        // 3) Verify /survey/api/results wontSay < 10 withholding gate and unlock at n = 10
        const rUnlock = await fetch(`${apiBase}/unlock`, {
          method: "POST",
          headers: previewHdr,
          body: JSON.stringify({
            surveyId: "rosedale-01",
            firstName: "Claire",
            email: "claire@example.com",
            postalCode: "M4W 1A1",
            optIn: false,
          }),
        });
        assert.equal(rUnlock.status, 200);
        const { resultsToken } = (await rUnlock.json()) as { resultsToken: string };
        const resHdr = { "x-editions-preview": "wontsay-preview-tok", authorization: `Bearer ${resultsToken}` };

        // Insert 9 v2 responses (q17 skipped by 7 of 9, q22 written by 3 of 9) -> wontSay MUST be withheld
        for (let i = 0; i < 9; i++) {
          const rSub = await fetch(`${apiBase}/submit`, {
            method: "POST",
            headers: previewHdr,
            body: JSON.stringify({
              surveyId: "rosedale-01",
              version: 2,
              submissionId: `ws-sub-000${i}`,
              postalPrefix: "M4W",
              profile: "woman",
              answers: {
                q1: "35_44",
                ...(i < 2 ? { q17: "weekly" } : {}),
                ...(i < 5 ? { q18: "exhaustion_phones" } : {}),
              },
              writeIns: i < 3 ? { q22: "top secret street gossip never leak" } : {},
            }),
          });
          assert.equal(rSub.status, 200);
        }

        const rRes9 = await fetch(`${apiBase}/results`, { headers: resHdr });
        assert.equal(rRes9.status, 200);
        const rawRes9 = await rRes9.text();
        assert.doesNotMatch(rawRes9, /top secret street gossip never leak/i);
        const res9 = JSON.parse(rawRes9) as {
          wontSay: {
            minResponses: number;
            sampleCount: number;
            withheld: boolean;
            questions: Array<{ questionId: string; chapter: number; skipCount: number; skipRate: number }>;
          };
        };
        assert.equal(res9.wontSay.withheld, true);
        assert.equal(res9.wontSay.sampleCount, 9);
        assert.deepEqual(res9.wontSay.questions, []);

        // 10th response unlocks wontSay with exact skip counts & rates (q17: 8/10 = 80%, q22: 7/10 = 70%, q1: 0/10 = 0%)
        const rSub10 = await fetch(`${apiBase}/submit`, {
          method: "POST",
          headers: previewHdr,
          body: JSON.stringify({
            surveyId: "rosedale-01",
            version: 2,
            submissionId: "ws-sub-0010",
            postalPrefix: "M4T",
            profile: "man",
            answers: { q1: "45_54", q18: "same_routine" },
            writeIns: {},
          }),
        });
        assert.equal(rSub10.status, 200);

        const rRes10 = await fetch(`${apiBase}/results`, { headers: resHdr });
        assert.equal(rRes10.status, 200);
        const rawRes10 = await rRes10.text();
        assert.doesNotMatch(rawRes10, /top secret street gossip never leak/i, "q22 write-in text must never leak in /results");
        const res10 = JSON.parse(rawRes10) as typeof res9;
        assert.equal(res10.wontSay.withheld, false);
        assert.equal(res10.wontSay.sampleCount, 10);
        const byQ = new Map(res10.wontSay.questions.map((q) => [q.questionId, q]));
        assert.deepEqual(byQ.get("q1"), { questionId: "q1", chapter: 6, skipCount: 0, skipRate: 0 });
        assert.deepEqual(byQ.get("q17"), { questionId: "q17", chapter: 4, skipCount: 8, skipRate: 80 });
        assert.deepEqual(byQ.get("q18"), { questionId: "q18", chapter: 4, skipCount: 4, skipRate: 40 });
        assert.deepEqual(byQ.get("q22"), { questionId: "q22", chapter: 5, skipCount: 7, skipRate: 70 });
      });
    },
  );
});

test("Calm Joints survey sponsor placements: wordmark asset, UTM/rel/tracking attributes, and zero banned copy/dashes", () => {
  const bundleDir = path.resolve(process.cwd(), "src/editions/rosedale/01");
  const logoPath = path.join(bundleDir, "assets/img/calm-joints-wordmark.png");
  assert.ok(fs.existsSync(logoPath), "calm-joints-wordmark.png must exist in rosedale/01/assets/img");

  // Verify PNG header and exact 1600x437 dimensions
  const png = fs.readFileSync(logoPath);
  assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", "calm-joints-wordmark.png must be a valid PNG");
  assert.equal(png.readUInt32BE(16), 1600, "calm-joints-wordmark.png width must be 1600");
  assert.equal(png.readUInt32BE(20), 437, "calm-joints-wordmark.png height must be 437");

  const surveyHtml = fs.readFileSync(path.join(bundleDir, "survey.html"), "utf8");
  const surveyJs = fs.readFileSync(path.join(bundleDir, "survey.js"), "utf8");
  const surveyCss = fs.readFileSync(path.join(bundleDir, "survey.css"), "utf8");

  // 1) Landing page sponsor band in survey.html
  assert.ok(
    surveyHtml.includes('src="/editions/rosedale/01/assets/img/calm-joints-wordmark.png"'),
    "survey.html must render calm-joints-wordmark.png",
  );
  assert.ok(surveyHtml.includes("Sponsored · Health &amp; Fitness"), "survey.html must label Sponsored · Health & Fitness");
  assert.ok(surveyHtml.includes("Visit calmjoints.org"), "survey.html must include Visit calmjoints.org link");
  const htmlSponsorAnchors = [...surveyHtml.matchAll(/<a\b[^>]*data-sponsor-link="calm_joints"[^>]*>/gi)].map((m) => m[0]!);
  assert.equal(htmlSponsorAnchors.length, 1, "survey.html must include one Calm Joints sponsor anchor");
  for (const tag of htmlSponsorAnchors) {
    assert.ok(
      tag.includes('href="https://calmjoints.org/?utm_source=thebirch&amp;utm_medium=survey&amp;utm_campaign=rosedale-01"'),
      `survey.html sponsor anchor must use exact UTM URL: ${tag}`,
    );
    assert.match(tag, /target="_blank"/i);
    assert.match(tag, /rel="noopener noreferrer"/i);
  }

  // 2) Chapter 03 & Unlocked Results placements + sponsor_click tracking in survey.js
  assert.ok(
    surveyJs.includes("https://calmjoints.org/?utm_source=thebirch&utm_medium=survey&utm_campaign=rosedale-01"),
    "survey.js must use exact Calm Joints UTM URL",
  );
  assert.ok(
    surveyJs.includes("/editions/rosedale/01/assets/img/calm-joints-wordmark.png"),
    "survey.js must reference calm-joints-wordmark.png",
  );
  assert.ok(surveyJs.includes("'data-sponsor-link':'calm_joints'"), "survey.js must tag sponsor links with data-sponsor-link=calm_joints");
  assert.ok(surveyJs.includes("'data-sponsor-chapter':'2'"), "survey.js must tag Chapter 02 / Health sponsor links with chapter 2");
  assert.ok(surveyJs.includes("trackEvent('sponsor_click'"), "survey.js must log sponsor_click events");
  assert.ok(surveyJs.includes("renderSponsor('chapter')"), "survey.js must render sponsor card in Chapter 02");
  assert.ok(surveyJs.includes("renderSponsor('results')"), "survey.js must render sponsor strip in Exercise & Health results");

  // 3) Zero em/en dashes across survey.html, survey.js, and survey.css
  for (const [name, content] of [
    ["survey.html", surveyHtml],
    ["survey.js", surveyJs],
    ["survey.css", surveyCss],
  ] as const) {
    assert.doesNotMatch(content, /[\u2014\u2013]|&mdash;|&ndash;/i, `${name} must contain zero em/en dashes`);
  }

  // 4) Age question q1 includes Under 25 while keeping all existing keys intact
  assert.ok(surveyJs.includes('["under_25","Under 25"]'), "survey.js q1 must include Under 25");
  for (const key of ['"25_34"', '"35_44"', '"45_54"', '"55_64"', '"65_plus"']) {
    assert.ok(surveyJs.includes(key), `survey.js q1 must preserve backward-compatible key ${key}`);
  }
});

test("POST /submit accepts q1=under_25 and stores it cleanly without breaking existing brackets", async () => {
  const pg = await freshSurveyDb(true);
  await withEnv(
    { EDITIONS_PREVIEW_TOKEN: "under25-tok", EDITIONS_PUBLIC_ENABLED: undefined },
    async () => {
      await withServer(async (baseUrl) => {
        const url = `${baseUrl}/editions/rosedale/01/survey/api/submit`;
        const r = await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json", "x-editions-preview": "under25-tok" },
          body: JSON.stringify({
            surveyId: "rosedale-01",
            version: 2,
            submissionId: "sub-under25-0001",
            postalPrefix: "M4W",
            profile: "woman",
            answers: { q1: "under_25", q7: "4_5", q23: "auto_theft_crime", q24: "M4W", q25: "woman" },
            writeIns: {},
          }),
        });
        assert.equal(r.status, 200);
        assert.equal(r.headers.get("set-cookie"), null);
        const schema = store.adSchema();
        const rows = await pg.query<{ answers: Record<string, unknown> }>(
          `SELECT answers FROM ${schema}.edition_survey_responses WHERE submission_id = 'sub-under25-0001'`,
        );
        assert.equal(rows.rows.length, 1);
        assert.equal(rows.rows[0]!.answers.q1, "under_25");
      });
    },
  );
});

test("Editorial Results Preview: explicit Example/Illustrative labeling in HTML/JS, zero fake numbers in /survey/api/results, and 401 when locked", async () => {
  await freshSurveyDb(true);
  const bundleDir = path.resolve(process.cwd(), "src/editions/rosedale/01");
  const surveyHtml = fs.readFileSync(path.join(bundleDir, "survey.html"), "utf8");
  const surveyJs = fs.readFileSync(path.join(bundleDir, "survey.js"), "utf8");

  // 1) Explicit Example / Illustrative preview labeling in survey.html and survey.js
  assert.match(surveyHtml, /Illustrative preview · Example data/i);
  assert.match(surveyHtml, /Example preview/i);
  assert.match(surveyHtml, /Example figures showing the layout only\. Real Rosedale results replace this automatically once enough neighbours weigh in\./);
  assert.match(surveyHtml, /<meta name="robots" content="noindex, nofollow">/i);
  assert.doesNotMatch(surveyHtml, /rosedale\s+won'?t\s+say/i);

  assert.ok(surveyJs.includes("Illustrative preview \\u00b7 Example data"), "survey.js must carry Illustrative preview label");
  assert.ok(
    surveyJs.includes("Example figures showing the layout only. Real Rosedale results replace this automatically once enough neighbours weigh in."),
    "survey.js must carry calm illustrative disclaimer",
  );
  assert.ok(surveyJs.includes("All (Example)"), "survey.js split switcher must label All (Example) during preview mode");
  assert.ok(surveyJs.includes("Real answers collected so far: "), "survey.js must show real answer count honestly");
  assert.ok(surveyJs.includes("Questions ") && surveyJs.includes("'left blank'"), "survey.js must title skip module 'Questions left blank'");
  assert.doesNotMatch(surveyJs, /rosedale\s+won'?t\s+say/i);

  // 2) /survey/api/results remains 401 when locked and NEVER returns fake numbers when real n < 10
  await withEnv(
    { EDITIONS_PREVIEW_TOKEN: "preview-check-tok", EDITIONS_PUBLIC_ENABLED: undefined },
    async () => {
      await withServer(async (baseUrl) => {
        const apiBase = `${baseUrl}/editions/rosedale/01/survey/api`;
        const previewHdr = { "x-editions-preview": "preview-check-tok", "content-type": "application/json" };

        const rLocked = await fetch(`${apiBase}/results`, { headers: previewHdr });
        assert.equal(rLocked.status, 401);
        assert.equal(rLocked.headers.get("x-robots-tag"), "noindex, nofollow");

        const rUnlock = await fetch(`${apiBase}/unlock`, {
          method: "POST",
          headers: previewHdr,
          body: JSON.stringify({
            surveyId: "rosedale-01",
            firstName: "Nora",
            email: "nora@example.com",
            postalCode: "M4W 1A1",
            optIn: false,
          }),
        });
        assert.equal(rUnlock.status, 200);
        const { resultsToken } = (await rUnlock.json()) as { resultsToken: string };

        const rReal = await fetch(`${apiBase}/results`, {
          headers: { "x-editions-preview": "preview-check-tok", authorization: `Bearer ${resultsToken}` },
        });
        assert.equal(rReal.status, 200);
        assert.equal(rReal.headers.get("x-robots-tag"), "noindex, nofollow");
        const realBody = (await rReal.json()) as {
          questions: Record<string, { all: { n: number; withheld?: boolean; options?: Record<string, number> } }>;
          wontSay: { sampleCount: number; withheld: boolean; questions: unknown[] };
        };
        assert.equal(realBody.wontSay.sampleCount, 0);
        assert.equal(realBody.wontSay.withheld, true);
        assert.deepEqual(realBody.wontSay.questions, []);
        for (const qId of ["q1", "q4", "q7", "q17"]) {
          assert.equal(realBody.questions[qId]!.all.n, 0);
          assert.equal(realBody.questions[qId]!.all.withheld, true);
          assert.equal(realBody.questions[qId]!.all.options, undefined);
        }
      });
    },
  );
});
