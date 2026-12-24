/**
 * Rosedale Issue 01 anonymous survey API, /thebirch/rosedale/survey redirect,
 * static survey/edition asset serving, withholding thresholds, and copy hygiene.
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
    const surveySql = fs.readFileSync(
      path.resolve(process.cwd(), "../../scripts/sql/2026-12-24-edition-survey.sql"),
      "utf8",
    );
    await pg.exec(subSql);
    await pg.exec(surveySql);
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

test("static survey and updated edition assets serve with correct MIME types, X-Robots-Tag: noindex, nofollow, and updated masthead/config", async () => {
  await freshSurveyDb(false);
  await withEnv(
    { EDITIONS_PREVIEW_TOKEN: "survey-preview-tok", EDITIONS_PUBLIC_ENABLED: undefined },
    async () => {
      await withServer(async (baseUrl) => {
        // Gate closed without preview token
        const rClosed = await fetch(`${baseUrl}/editions/rosedale/01/survey.html`);
        assert.equal(rClosed.status, 404);
        assert.equal(rClosed.headers.get("x-robots-tag"), "noindex, nofollow");

        const hdrs = { "x-editions-preview": "survey-preview-tok" };
        const assets: Array<[string, RegExp]> = [
          ["survey.html", /text\/html/i],
          ["survey.js", /javascript/i],
          ["survey.css", /text\/css/i],
          ["survey-config.js", /javascript/i],
          ["assets/img/calm-joints-card.jpg", /image\/jpeg/i],
          ["assets/img/salmon-centerpiece.jpg", /image\/jpeg/i],
        ];

        for (const [rel, mimeRe] of assets) {
          const r = await fetch(`${baseUrl}/editions/rosedale/01/${rel}`, { headers: hdrs });
          assert.equal(r.status, 200, `${rel} must return 200`);
          assert.match(r.headers.get("content-type") ?? "", mimeRe, `${rel} MIME mismatch`);
          assert.equal(r.headers.get("x-robots-tag"), "noindex, nofollow", `${rel} must send noindex, nofollow`);
          const bytes = await r.arrayBuffer();
          assert.ok(bytes.byteLength > 20, `${rel} must be non-empty`);
        }

        // Verify survey.html masthead, external config script order, and footer links
        const surveyHtml = await (
          await fetch(`${baseUrl}/editions/rosedale/01/survey.html`, { headers: hdrs })
        ).text();
        assert.ok(
          surveyHtml.includes('<span class="conf">Issue 01 · February 2027</span>'),
          "survey.html top-right masthead must read Issue 01 · February 2027",
        );
        assert.doesNotMatch(surveyHtml, /Issue 01 · Confidential/i);
        const cfgIdx = surveyHtml.indexOf('<script src="/editions/rosedale/01/survey-config.js"></script>');
        const jsIdx = surveyHtml.indexOf('<script src="/editions/rosedale/01/survey.js"></script>');
        assert.ok(cfgIdx > 0 && jsIdx > cfgIdx, "survey-config.js must load right before survey.js");
        assert.ok(surveyHtml.includes('<span class="draft">Issue 01 · Digital edition</span>'));
        assert.ok(surveyHtml.includes('href="/editions/rosedale/request"'));

        const cfgJs = await (
          await fetch(`${baseUrl}/editions/rosedale/01/survey-config.js`, { headers: hdrs })
        ).text();
        assert.match(cfgJs, /window\.BIRCH_SURVEY_API\s*=\s*"\/editions\/rosedale\/01\/survey\/api"/);

        // Verify key synced editorial updates
        const tableHtml = await (
          await fetch(`${baseUrl}/editions/rosedale/01/the-table.html`, { headers: hdrs })
        ).text();
        assert.match(tableHtml, /Slow-Roasted Wild Salmon/i);
        assert.ok(tableHtml.includes("/editions/rosedale/01/assets/img/salmon-centerpiece.jpg"));

        const exchangeHtml = await (
          await fetch(`${baseUrl}/editions/rosedale/01/the-exchange-data-nuts.html`, { headers: hdrs })
        ).text();
        assert.match(exchangeHtml, /Coming Soon/i);
        assert.match(exchangeHtml, /Personalized Health &amp;\s*(?:<i>)?Longevity Dashboard/i);

        const indexHtml = await (
          await fetch(`${baseUrl}/editions/rosedale/01/index.html`, { headers: hdrs })
        ).text();
        assert.match(indexHtml, /class="cover-photo rot"/, "index.html must keep 4-photo rotating hero");
        assert.equal((indexHtml.match(/class="rs\s+/g) ?? []).length, 4);
      });
    },
  );
});

test("/thebirch/rosedale/survey redirect: gated 404 when off, 302 to /editions/rosedale/01/survey.html preserving query params", async () => {
  await freshSurveyDb(false);
  await withEnv(
    { EDITIONS_PREVIEW_TOKEN: "survey-alias-tok", EDITIONS_PUBLIC_ENABLED: undefined },
    async () => {
      await withServer(async (baseUrl) => {
        const rDenied = await fetch(`${baseUrl}/thebirch/rosedale/survey`, { redirect: "manual" });
        assert.equal(rDenied.status, 404);
        assert.equal(rDenied.headers.get("x-robots-tag"), "noindex, nofollow");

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

test("POST /submit: validation, HTML stripping, idempotent dedupe, invalid question/option rejection, and zero cookies", async () => {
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

        // Gated without token
        const rGate = await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({}),
        });
        assert.equal(rGate.status, 404);
        assert.equal(rGate.headers.get("x-robots-tag"), "noindex, nofollow");
        assert.equal(rGate.headers.get("set-cookie"), null);

        // Invalid question ID rejected
        const rBadQ = await fetch(url, {
          method: "POST",
          headers: hdrs,
          body: JSON.stringify({
            surveyId: "rosedale-01",
            version: 1,
            submissionId: "sub-bad-q-1",
            postalPrefix: "M4W",
            profile: "woman",
            answers: { q99: "yes" },
          }),
        });
        assert.equal(rBadQ.status, 400);

        // Invalid option ID rejected
        const rBadOpt = await fetch(url, {
          method: "POST",
          headers: hdrs,
          body: JSON.stringify({
            surveyId: "rosedale-01",
            version: 1,
            submissionId: "sub-bad-opt-1",
            postalPrefix: "M4W",
            profile: "woman",
            answers: { q1: "not-an-option" },
          }),
        });
        assert.equal(rBadOpt.status, 400);

        // Invalid postalPrefix rejected
        const rBadPrefix = await fetch(url, {
          method: "POST",
          headers: hdrs,
          body: JSON.stringify({
            surveyId: "rosedale-01",
            version: 1,
            submissionId: "sub-bad-prefix-1",
            postalPrefix: "M5R",
            profile: "woman",
            answers: { q1: "25k_75k" },
          }),
        });
        assert.equal(rBadPrefix.status, 400);

        // Invalid write-in key rejected
        const rBadWriteIn = await fetch(url, {
          method: "POST",
          headers: hdrs,
          body: JSON.stringify({
            surveyId: "rosedale-01",
            version: 1,
            submissionId: "sub-bad-wi-1",
            postalPrefix: "M4W",
            profile: "man",
            answers: { q1: "25k_75k" },
            writeIns: { secretKey: "hello" },
          }),
        });
        assert.equal(rBadWriteIn.status, 400);

        // Valid submission with HTML in write-ins -> 200 { ok: true }, zero Set-Cookie
        const validPayload = {
          surveyId: "rosedale-01",
          version: 1,
          submissionId: "11111111-2222-4333-8444-555555555555",
          postalPrefix: "M4W",
          profile: "woman",
          answers: { q1: "25k_75k", q2: "yes_zero_regrets", q18: "eyeing" },
          writeIns: {
            q9: "  <b>The ravine bridge</b> at 6 a.m.  ",
            confession: "<script>alert(1)</script>Still order takeout on Sunday.",
          },
        };
        const rOk1 = await fetch(`${url}?preview=submit-tok`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(validPayload),
        });
        assert.equal(rOk1.status, 200);
        assert.equal(rOk1.headers.get("x-robots-tag"), "noindex, nofollow");
        assert.equal(rOk1.headers.get("set-cookie"), null, "/submit must never set cookies");
        assert.deepEqual(await rOk1.json(), { ok: true });

        // Duplicate submissionId -> idempotent 200, row count stays 1
        const rOk2 = await fetch(url, {
          method: "POST",
          headers: hdrs,
          body: JSON.stringify({
            ...validPayload,
            answers: { q1: "under_25k" },
          }),
        });
        assert.equal(rOk2.status, 200);
        assert.deepEqual(await rOk2.json(), { ok: true });

        const rows = await pg.query<{
          submission_id: string;
          answers: Record<string, string>;
          write_ins: Record<string, string>;
        }>(`SELECT submission_id, answers, write_ins FROM edition_survey_responses`);
        assert.equal(rows.rows.length, 1);
        assert.equal(rows.rows[0]!.answers.q1, "25k_75k");
        assert.equal(rows.rows[0]!.write_ins.q9, "The ravine bridge at 6 a.m.");
        assert.equal(rows.rows[0]!.write_ins.confession, "alert(1)Still order takeout on Sunday.");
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

test("GET /results: 401 without valid Bearer token, <10 question withholding, <25-a-side segment withholding, and live counts once thresholds pass", async () => {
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

        // Helper to seed responses directly into DB
        const insertRow = async (
          idx: number,
          postalPrefix: "M4W" | "M4T" | "Other",
          profile: "woman" | "man" | "undisclosed",
          q1: string,
          isTest = false,
        ) => {
          await pg.query(
            `INSERT INTO edition_survey_responses (survey_id, version, submission_id, postal_prefix, profile, answers, write_ins, is_test)
             VALUES ($1, 1, $2, $3, $4, $5::jsonb, $6::jsonb, $7)`,
            [
              "rosedale-01",
              `seed-${idx}`,
              postalPrefix,
              profile,
              JSON.stringify({ q1 }),
              JSON.stringify({ confession: `private note ${idx}` }),
              isTest,
            ],
          );
        };

        // 2) Seed 9 live rows + 5 test rows -> live n = 9 (< 10), so ALL option breakdowns must be withheld
        for (let i = 1; i <= 9; i++) await insertRow(i, "M4W", "woman", "25k_75k", false);
        for (let i = 100; i <= 104; i++) await insertRow(i, "M4W", "woman", "25k_75k", true);

        const rUnder10 = await fetch(`${apiBase}/results`, { headers: authHdrs });
        assert.equal(rUnder10.status, 200);
        const textUnder10 = await rUnder10.text();
        assert.doesNotMatch(textUnder10, /private note/i, "write-ins must never be returned by /results");
        const dataUnder10 = JSON.parse(textUnder10) as {
          questions: Record<
            string,
            {
              all: { n: number; withheld?: boolean; options?: Record<string, number> };
              segments: Record<string, { n?: number; withheld?: boolean; options?: Record<string, number> }>;
            }
          >;
        };
        assert.equal(dataUnder10.questions.q1!.all.n, 9);
        assert.equal(dataUnder10.questions.q1!.all.withheld, true);
        assert.equal(dataUnder10.questions.q1!.all.options, undefined);
        assert.deepEqual(dataUnder10.questions.q1!.segments.M4W, { withheld: true });
        assert.deepEqual(dataUnder10.questions.q1!.segments.M4T, { withheld: true });

        // 3) Seed up to 25 M4W + 24 M4T (49 total, 25 woman + 24 man):
        //    - all (n=49 >= 10) IS shown
        //    - BOTH M4W/M4T and woman/man pairs remain withheld because the smaller side is 24 (< 25)
        for (let i = 10; i <= 25; i++) await insertRow(i, "M4W", "woman", "25k_75k", false);
        for (let i = 26; i <= 49; i++) await insertRow(i, "M4T", "man", "under_25k", false);

        const data49 = (await (await fetch(`${apiBase}/results`, { headers: authHdrs })).json()) as typeof dataUnder10;
        assert.equal(data49.questions.q1!.all.n, 49);
        assert.equal(data49.questions.q1!.all.withheld, undefined);
        assert.deepEqual(data49.questions.q1!.all.options, {
          under_25k: 24,
          "25k_75k": 25,
          "75k_200k": 0,
          "200k_plus": 0,
          no_comment: 0,
        });
        assert.deepEqual(data49.questions.q1!.segments.M4W, { withheld: true });
        assert.deepEqual(data49.questions.q1!.segments.M4T, { withheld: true });
        assert.deepEqual(data49.questions.q1!.segments.woman, { withheld: true });
        assert.deepEqual(data49.questions.q1!.segments.man, { withheld: true });

        // 4) Add 1 more M4T + man row -> 25 M4W, 25 M4T, 25 woman, 25 man -> segments unlock!
        await insertRow(50, "M4T", "man", "no_comment", false);

        const data50 = (await (await fetch(`${apiBase}/results`, { headers: authHdrs })).json()) as typeof dataUnder10;
        assert.equal(data50.questions.q1!.all.n, 50);
        assert.deepEqual(data50.questions.q1!.all.options, {
          under_25k: 24,
          "25k_75k": 25,
          "75k_200k": 0,
          "200k_plus": 0,
          no_comment: 1,
        });
        assert.deepEqual(data50.questions.q1!.segments.M4W, {
          n: 25,
          options: { under_25k: 0, "25k_75k": 25, "75k_200k": 0, "200k_plus": 0, no_comment: 0 },
        });
        assert.deepEqual(data50.questions.q1!.segments.M4T, {
          n: 25,
          options: { under_25k: 24, "25k_75k": 0, "75k_200k": 0, "200k_plus": 0, no_comment: 1 },
        });
        assert.deepEqual(data50.questions.q1!.segments.woman, {
          n: 25,
          options: { under_25k: 0, "25k_75k": 25, "75k_200k": 0, "200k_plus": 0, no_comment: 0 },
        });
        assert.deepEqual(data50.questions.q1!.segments.man, {
          n: 25,
          options: { under_25k: 24, "25k_75k": 0, "75k_200k": 0, "200k_plus": 0, no_comment: 1 },
        });
      });
    },
  );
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
            version: 1,
            submissionId: "missing-table-sub-1",
            postalPrefix: "M4W",
            profile: "woman",
            answers: { q1: "25k_75k" },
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
      if (label === "Align (non-CSS)") {
        if (!rel.endsWith(".css")) {
          assert.doesNotMatch(visible, re, `${rel} matched banned pattern: ${label}`);
        }
      } else {
        assert.doesNotMatch(raw, re, `${rel} matched banned pattern: ${label}`);
      }
    }
  }
});
