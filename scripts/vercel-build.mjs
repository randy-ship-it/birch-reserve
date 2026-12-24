/**
 * Produce a Vercel Build Output API v3 directory at .vercel/output.
 *
 * static/  Vite client (artifacts/clinichub-media/dist/public)
 * functions/api.func/  one Node function that runs the Express app
 *
 * Routing lives in .vercel/output/config.json. A request keeps its original
 * path, so Express still sees /api/launch/randy-chat, /v1/checkout, and the
 * public pages. The function does not parse the body before Express, so the
 * Stripe webhook still receives the raw bytes.
 */
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputRoot = path.join(repoRoot, ".vercel", "output");
const staticDir = path.join(outputRoot, "static");
const funcDir = path.join(outputRoot, "functions", "api.func");
const clientDist = path.join(repoRoot, "artifacts", "clinichub-media", "dist", "public");

const requireFromApi = createRequire(
  new URL("../artifacts/api-server/package.json", import.meta.url),
);
const { build } = requireFromApi("esbuild");
const esbuildPluginPino = requireFromApi("esbuild-plugin-pino");

const API_PATHS = [
  "/api(?:/.*)?",
  "/v1(?:/.*)?",
  "/ucp(?:/.*)?",
  "/\\.well-known/ucp",
  "/\\.well-known/agent\\.json",
  "/\\.well-known/search",
  "/llms\\.txt",
  "/llms-full\\.txt",
  "/vs-google-ads/?",
  "/how-fast/?",
  "/openapi\\.yaml",
  "/buycalc/?",
  "/oatmeal/?",
  "/advertise/?",
  "/availability\\.json",
  "/kit/?",
  "/kit/r/[^/]+/?",
  "/brand-kit/?",
  "/sponsor/?",
  "/exclusive/?",
  // Overhaul routes: the function serves the SPA shell with per-route head + JSON-LD.
  "/advertise/(?:brands|local)/?",
  "/publish(?:/(?:brands|studios))?/?",
  "/match/?",
  "/hubs/?",
  "/media-kit/?",
  "/for(?:/.*)?",
  "/mediakit/?",
  "/agencies/?",
  "/media-buyers/?",
  "/intake(?:/(?:publisher|supplier|sponsor|gtm|street-team|report|reel))?/?",
  "/street-team/?",
  "/partners/?",
  "/ai-buyers/?",
  "/terms/?",
  "/privacy/?",
  "/sample-io/?",
  "/insights(?:/.*)?",
  "/ops(?:/.*)?",
  "/sitemap\\.xml",
  "/about/?",
  "/sell-ads/?",
  "/list-inventory/?",
  "/sellads/?",
  "/buy-ads/?",
  "/buyads/?",
  "/marketplace/?",
  "/success/?",
  "/splash/activation/?",
  "/ad-examples/?",
  // Advertiser guides (server-rendered).
  "/advertiser-guides/?",
  "/glp-1-brand-advertising/?",
  "/advertise-supplements-canada/?",
  "/recovery-device-advertising/?",
  "/post-purchase-ads-health-brands/?",
  "/health-wellness-retail-media-canada/?",
  // Buyer answers + category pages (Nov 22 2026), with Markdown mirrors.
  "/advertise-to-recovery-patients-canada(?:/|\\.md)?",
  "/clinic-waiting-room-advertising(?:/|\\.md)?",
  "/meta-ads-alternatives-health-brands(?:/|\\.md)?",
  "/advertise-recovery-brands(?:/|\\.md)?",
  "/advertise-longevity-brands(?:/|\\.md)?",
  "/advertise-sleep-brands(?:/|\\.md)?",
  "/advertise-food-nutrition-brands(?:/|\\.md)?",
  "/advertise-medi-spa-brands(?:/|\\.md)?",
  "/advertise-pet-wellness-brands(?:/|\\.md)?",
  "/(?:glp-1-brand-advertising|advertise-supplements-canada|recovery-device-advertising|post-purchase-ads-health-brands|health-wellness-retail-media-canada)\\.md",
  // Audience search pages (Dec 5 2026), with Markdown mirrors.
  "/physio-clinic-advertising-canada(?:/|\\.md)?",
  "/gym-advertising-canada(?:/|\\.md)?",
  "/advertise-to-new-moms-canada(?:/|\\.md)?",
  "/menopause-brand-advertising-canada(?:/|\\.md)?",
  "/mens-health-advertising-canada(?:/|\\.md)?",
  // Self-serve buy (server-rendered).
  "/buy/?",
  "/hub-proof/?",
  "/intake/hub-proof/?",
  // Permanent print QR alias and isolated draft-gated editions.
  "/q(?:/.*)?",
  "/editions(?:/.*)?",
  "/thebirch(?:/.*)?",
  // Blog (server-rendered).
  "/blog(?:/[a-z0-9-]+)?/?",
];

// Real client routes that stay on the static shell. Anything else that misses
// the filesystem is the function, which answers unknown pages with 404.
const SPA_INDEX_PATHS = [
  "/sales(?:/.*)?",
  "/sign-in(?:/.*)?",
  "/sign-up(?:/.*)?",
  "/editorial(?:/.*)?",
];

function run(command, args, env) {
  const result = spawnSync(command, args, {
    cwd: repoRoot,
    env,
    stdio: "inherit",
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

const buildEnv = {
  ...process.env,
  PORT: process.env.PORT || "3000",
  BASE_PATH: process.env.BASE_PATH || "/",
};

run("pnpm", ["--filter", "@workspace/clinichub-media", "run", "build"], buildEnv);

await rm(outputRoot, { recursive: true, force: true });
await mkdir(funcDir, { recursive: true });
await cp(clientDist, staticDir, { recursive: true });
await cp(path.join(clientDist, "index.html"), path.join(funcDir, "spa-index.html"));

await build({
  entryPoints: {
    index: path.join(repoRoot, "artifacts", "api-server", "src", "vercel.ts"),
  },
  platform: "node",
  bundle: true,
  format: "esm",
  outdir: funcDir,
  entryNames: "[name]",
  outExtension: { ".js": ".mjs" },
  logLevel: "info",
  external: [
    "*.node",
    "sharp",
    "better-sqlite3",
    "sqlite3",
    "canvas",
    "bcrypt",
    "argon2",
    "fsevents",
    "re2",
    "pg-native",
    "bufferutil",
    "utf-8-validate",
  ],
  sourcemap: "linked",
  plugins: [esbuildPluginPino({ transports: ["pino-pretty"] })],
  banner: {
    js: `import { createRequire as __bannerCrReq } from 'node:module';
import __bannerPath from 'node:path';
import __bannerUrl from 'node:url';

globalThis.require = __bannerCrReq(import.meta.url);
globalThis.__filename = __bannerUrl.fileURLToPath(import.meta.url);
globalThis.__dirname = __bannerPath.dirname(globalThis.__filename);
`,
  },
});

await cp(
  path.join(repoRoot, "artifacts", "api-server", "src", "knowledge"),
  path.join(funcDir, "knowledge"),
  { recursive: true },
);
await cp(
  path.join(repoRoot, "artifacts", "api-server", "src", "editions"),
  path.join(funcDir, "editions"),
  { recursive: true },
);
await mkdir(path.join(funcDir, "lib", "api-spec"), { recursive: true });
await cp(
  path.join(repoRoot, "lib", "api-spec", "openapi.yaml"),
  path.join(funcDir, "lib", "api-spec", "openapi.yaml"),
);
await mkdir(path.join(funcDir, "artifacts", "clinichub-media", "public", "ops"), {
  recursive: true,
});
await cp(
  path.join(repoRoot, "artifacts", "clinichub-media", "public", "ops", "rdgd-bulletin.html"),
  path.join(funcDir, "artifacts", "clinichub-media", "public", "ops", "rdgd-bulletin.html"),
);

await writeFile(
  path.join(funcDir, "package.json"),
  JSON.stringify({ type: "module", private: true }, null, 2),
);
await writeFile(
  path.join(funcDir, ".vc-config.json"),
  JSON.stringify(
    {
      runtime: "nodejs22.x",
      handler: "index.mjs",
      launcherType: "Nodejs",
      shouldAddHelpers: false,
      maxDuration: 60,
    },
    null,
    2,
  ),
);

// Security headers for static files too (the function sets the same set itself: middlewares/securityHeaders.ts).
// Bundled from the TS source so there is one list. MIRROR_FRAME_HOSTS is read at build time here.
const secBundle = await build({
  entryPoints: [path.join(repoRoot, "artifacts", "api-server", "src", "middlewares", "securityHeaders.ts")],
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  external: ["express"],
  logLevel: "silent",
});
const { securityHeaderSet } = await import(
  `data:text/javascript;base64,${Buffer.from(secBundle.outputFiles[0].text).toString("base64")}`
);
const SECURITY_HEADERS = securityHeaderSet(process.env);

const routes = [
  // Every path gets the security headers at the edge EXCEPT the Friday analytics embed (/analytics/live, also under the
  // Scale mirror prefix): its X-Frame-Options / frame-ancestors would stack on the function's and block fridayapp.org.
  // The function (middlewares/securityHeaders.ts + routes/siteAnalytics.ts) sets that page's headers itself.
  { src: "^/(?!(?:intake/_m/)?analytics/live/?$).*$", headers: SECURITY_HEADERS, continue: true },
  // Scale mirror (artifacts/api-server/src/middlewares/mirrorHost.ts): every path is also served at /intake/_m/<path>,
  // so scalehealth.ca can forward only its /intake namespace. Static files resolve through the filesystem check;
  // everything else falls through to the function, which strips the same prefix.
  // v3 (Randy, Dec 4 2026 "publish v3"): the starter placement is retired. /starter and /exclusive (any query string,
  // also under the Scale mirror prefix) land on /intake. Return trips from an older paid checkout (?reserve=) still reach
  // the function, which shows their receipt (routes/exclusiveReserve.ts).
  { src: "^/(?:intake/_m/)?(?:starter|exclusive)/?$", status: 308, headers: { Location: "/intake" }, missing: [{ type: "query", key: "reserve" }] },
  { src: "^/intake/_m/?$", dest: "/api" },
  { src: "^/intake/_m/(.+)$", dest: "/$1", check: true },
  // PostHog first-party reverse proxy (/ingest -> US PostHog cloud).
  { src: "^/ingest/static/(.*)$", dest: "https://us-assets.i.posthog.com/static/$1" },
  { src: "^/ingest/array/(.*)$", dest: "https://us-assets.i.posthog.com/array/$1" },
  { src: "^/ingest/(.*)$", dest: "https://us.i.posthog.com/$1" },
  { src: "^/ingest$", dest: "https://us.i.posthog.com/" },
  // The home page is served by the function so its Offer JSON-LD matches the visitor's currency.
  { src: "^/$", dest: "/api" },
  // Public reel page (static): Scale Health ad system walkthrough.
  { src: "^/reel/?$", dest: "/reel/index.html", check: true },
  // Unlisted build spec for the brand onboarding form (static, noindex via meta + header, not linked anywhere).
  { src: "^/dev/brand-onboarding/?$", dest: "/dev/brand-onboarding/index.html", headers: { "X-Robots-Tag": "noindex, nofollow, noarchive", "Cache-Control": "public, max-age=0, must-revalidate" }, check: true },
  // Unlisted pilot buy share page (static, Randy Dec 10 2026): example PDFs under /pilot/. Not in the nav or sitemap;
  // noindex via meta on the page and X-Robots-Tag on the page and every file under /pilot/.
  { src: "^/pilot(?:/.*)?$", headers: { "X-Robots-Tag": "noindex, nofollow, noarchive" }, continue: true },
  { src: "^/pilot/?$", dest: "/pilot/index.html", headers: { "Cache-Control": "public, max-age=0, must-revalidate" }, check: true },
  { handle: "filesystem" },
  ...API_PATHS.map((src) => ({ src, dest: "/api" })),
  ...SPA_INDEX_PATHS.map((src) => ({ src, dest: "/index.html" })),
  { src: "/(.*)", dest: "/api" },
];

// Crons live in vercel.json only. Copying them here as well makes Vercel
// reject the deploy with duplicated_cron_job.
await writeFile(
  path.join(outputRoot, "config.json"),
  JSON.stringify({ version: 3, routes }, null, 2),
);

console.log("Vercel Build Output API written to .vercel/output");
