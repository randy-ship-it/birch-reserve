import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_POSTHOG_KEY,
  POSTHOG_API_HOST,
  POSTHOG_SITE,
  POSTHOG_UI_HOST,
  buildPostHogConfig,
  capturePostHogPageview,
  initPostHog,
  isPostHogInitialized,
  resetPostHogForTests,
  resolvePostHogKey,
  shouldSkipPostHogHost,
  type PostHogClientLike,
} from "../src/lib/posthog.ts";

const here = dirname(fileURLToPath(import.meta.url));

function makeFakeClient() {
  const initCalls: Array<{ key: string; config: unknown }> = [];
  const registerCalls: Array<Record<string, unknown>> = [];
  const captureCalls: Array<{ event: string; props: unknown }> = [];

  const client: PostHogClientLike = {
    init(key: string, config?: unknown) {
      initCalls.push({ key, config });
      return undefined as never;
    },
    register(props: Record<string, unknown>) {
      registerCalls.push(props);
    },
    capture(event: string, props?: unknown) {
      captureCalls.push({ event, props });
      return undefined as never;
    },
  };

  return { client, initCalls, registerCalls, captureCalls };
}

test("shouldSkipPostHogHost skips local dev and Vercel preview domains and allows production hosts", () => {
  for (const host of [
    "",
    "localhost",
    "LOCALHOST",
    "sub.localhost",
    "127.0.0.1",
    "::1",
    "[::1]",
    "birch-reserve.vercel.app",
    "birch-reserve-git-feature-sbg.vercel.app",
    "BIRCH-PREVIEW.VERCEL.APP",
  ]) {
    assert.equal(shouldSkipPostHogHost(host), true, `expected skip for ${host || "<empty>"}`);
  }

  for (const host of [
    "birchreserve.net",
    "www.birchreserve.net",
    "scalehealth.ca",
    "www.scalehealth.ca",
  ]) {
    assert.equal(shouldSkipPostHogHost(host), false, `expected allow for ${host}`);
  }
});

test("resolvePostHogKey prefers VITE_POSTHOG_KEY and falls back to Scale Health's shared token", () => {
  assert.equal(resolvePostHogKey({}), DEFAULT_POSTHOG_KEY);
  assert.equal(resolvePostHogKey({ VITE_POSTHOG_KEY: "   " }), DEFAULT_POSTHOG_KEY);
  assert.equal(
    resolvePostHogKey({ VITE_POSTHOG_KEY: " phc_custom_token_123 " }),
    "phc_custom_token_123",
  );
  assert.equal(DEFAULT_POSTHOG_KEY, "phc_mR3KuQJdPDNKt9BCfcSvMqxg486v2qNpVjGaVydkU7kD");
});

test("buildPostHogConfig enables click insights, heatmaps, session replay with input masking, and /ingest proxy", () => {
  const cfg = buildPostHogConfig();
  assert.equal(cfg.api_host, POSTHOG_API_HOST);
  assert.equal(cfg.api_host, "/ingest");
  assert.equal(cfg.ui_host, POSTHOG_UI_HOST);
  assert.equal(cfg.ui_host, "https://us.posthog.com");
  assert.equal(cfg.autocapture, true);
  assert.equal(cfg.capture_pageview, true);
  assert.equal(cfg.capture_pageleave, true);
  assert.equal(cfg.enable_heatmaps, true);
  assert.equal(cfg.capture_heatmaps, true);
  assert.equal(cfg.disable_session_recording, false);
  assert.deepEqual(cfg.session_recording, { maskAllInputs: true });
  assert.equal(cfg.person_profiles, "identified_only");
});

test("initPostHog skips local/preview hosts and no-ops capturePostHogPageview", () => {
  resetPostHogForTests();
  const fake = makeFakeClient();

  assert.equal(initPostHog({ hostname: "localhost", client: fake.client }), false);
  assert.equal(initPostHog({ hostname: "127.0.0.1", client: fake.client }), false);
  assert.equal(
    initPostHog({ hostname: "birch-reserve-preview.vercel.app", client: fake.client }),
    false,
  );
  assert.equal(isPostHogInitialized(), false);
  assert.equal(fake.initCalls.length, 0);
  assert.equal(fake.registerCalls.length, 0);

  capturePostHogPageview("https://birchreserve.net/intake");
  assert.equal(fake.captureCalls.length, 0);
});

test("initPostHog initializes once on production hosts, registers site super-property, and captures SPA pageviews", () => {
  resetPostHogForTests();
  const fake = makeFakeClient();

  assert.equal(
    initPostHog({ hostname: "birchreserve.net", env: {}, client: fake.client }),
    true,
  );
  assert.equal(isPostHogInitialized(), true);
  assert.equal(fake.initCalls.length, 1);
  assert.equal(fake.initCalls[0]!.key, DEFAULT_POSTHOG_KEY);
  assert.deepEqual(fake.registerCalls, [{ site: POSTHOG_SITE }]);

  // Subsequent init calls are idempotent.
  assert.equal(
    initPostHog({ hostname: "birchreserve.net", env: {}, client: fake.client }),
    true,
  );
  assert.equal(fake.initCalls.length, 1);
  assert.equal(fake.registerCalls.length, 1);

  capturePostHogPageview("https://birchreserve.net/intake?qr=card1");
  assert.deepEqual(fake.captureCalls, [
    { event: "$pageview", props: { $current_url: "https://birchreserve.net/intake?qr=card1" } },
  ]);

  resetPostHogForTests();
});

test("Vercel Build Output routes proxy /ingest/* cleanly without affecting /api, /intake, /ads, or /v1", () => {
  const buildScript = readFileSync(join(here, "../../../scripts/vercel-build.mjs"), "utf8");
  const mirrorRewriteIdx = buildScript.indexOf('src: "^/intake/_m/(.+)$"');
  const staticIdx = buildScript.indexOf(
    'src: "^/ingest/static/(.*)$", dest: "https://us-assets.i.posthog.com/static/$1"',
  );
  const arrayIdx = buildScript.indexOf(
    'src: "^/ingest/array/(.*)$", dest: "https://us-assets.i.posthog.com/array/$1"',
  );
  const ingestIdx = buildScript.indexOf(
    'src: "^/ingest/(.*)$", dest: "https://us.i.posthog.com/$1"',
  );
  const filesystemIdx = buildScript.indexOf('{ handle: "filesystem" }');

  assert.ok(mirrorRewriteIdx > 0, "mirror rewrite exists");
  assert.ok(staticIdx > mirrorRewriteIdx, "/ingest/static comes after mirror prefix strip");
  assert.ok(arrayIdx > staticIdx, "/ingest/array comes after /ingest/static");
  assert.ok(ingestIdx > arrayIdx, "/ingest catch-all comes after static and array");
  assert.ok(filesystemIdx > ingestIdx, "/ingest proxies sit ahead of filesystem/API fallback");

  const reStatic = /^\/ingest\/static\/(.*)$/;
  const reArray = /^\/ingest\/array\/(.*)$/;
  const reIngest = /^\/ingest\/(.*)$/;

  assert.equal(reStatic.test("/ingest/static/recorder.js"), true);
  assert.equal(reArray.test("/ingest/array/phc_abc/config.js"), true);
  assert.equal(reIngest.test("/ingest/e/"), true);

  for (const existing of ["/api/health", "/intake", "/intake/supplier", "/ads/admin", "/v1/ui-events"]) {
    assert.equal(reStatic.test(existing), false, `static proxy must not match ${existing}`);
    assert.equal(reArray.test(existing), false, `array proxy must not match ${existing}`);
    assert.equal(reIngest.test(existing), false, `ingest proxy must not match ${existing}`);
  }
});

test("existing /br-t.js, Plausible, /v1/ui-events, and ?qr= tracking remain wired", () => {
  const indexHtml = readFileSync(join(here, "../index.html"), "utf8");
  const mainTsx = readFileSync(join(here, "../src/main.tsx"), "utf8");
  const appTsx = readFileSync(join(here, "../src/App.tsx"), "utf8");

  assert.match(indexHtml, /<script defer src="\/br-t\.js"><\/script>/);
  assert.match(mainTsx, /captureIntakeQr\(\)/);
  assert.match(mainTsx, /initAnalytics\(\)/);
  assert.match(mainTsx, /initPostHog\(\)/);
  assert.match(mainTsx, /initSiteAnalytics\(\)/);
  assert.match(appTsx, /<PostHogPageview\s*\/>/);
});
