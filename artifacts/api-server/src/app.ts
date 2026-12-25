import { securityHeaders, CSP_REPORT_PATH } from "./middlewares/securityHeaders";
import { cspReportRouter } from "./routes/cspReport";
import { mirrorHost } from "./middlewares/mirrorHost";
import { ioExplain } from "./middlewares/ioExplain";
import express, { type Express } from "express";
import { clerkMiddleware } from "@clerk/express";
import { shareEventsRouter } from "./routes/shareEvents";
import { activityPulseRouter } from "./routes/activityPulse";
import { publishableKeyFromHost } from "@clerk/shared/keys";
import pinoHttp from "pino-http";
import router from "./routes/index";
import { randyChatJsonParser } from "./routes/randyChat";
import publicBuyingRouter from "./routes/publicBuying";
import publicPagesRouter from "./routes/publicPages";
import advertiserGuidesRouter from "./routes/advertiserGuides";
import seoLandingRouter from "./routes/seoLanding";
import blogRouter from "./routes/blog";
import aiDiscoveryRouter from "./routes/aiDiscovery";
import aiMarkdownRouter from "./routes/aiMarkdown";
import agentSearchRouter from "./routes/agentSearch";
import { agentDiscovery } from "./middlewares/agentDiscovery";
import { aiBotLog } from "./middlewares/aiBotLog";
import buyRouter, { buyStaffRouter } from "./routes/buy";
import exclusiveReserveRouter from "./routes/exclusiveReserve";
import adserverRouter from "./routes/adserver";
import editionsRouter from "./routes/editions";
import siteAnalyticsRouter from "./routes/siteAnalytics";
import promoRouter from "./routes/promo";
import hubProofRouter from "./routes/hubProof";
import { promoContext, withPromoMetadata } from "./lib/adserver/promoContext";
import sponsorPageRouter from "./routes/sponsorPage";
import { createOverhaulRouter } from "./routes/overhaul";
import { createBrandIntakeProxy } from "./routes/brandIntakeProxy";
import { createPulseCheckRouter } from "./routes/pulseCheck";
import { createKitEmailRouter } from "./routes/kitEmail";
import { createAgentRouter } from "./routes/agent";
import { getStripeClient } from "./lib/stripeClient";
import publicSeoRouter, { unknownDocument } from "./routes/publicSeo";
import { indexNowKeyRouter } from "./routes/indexNow";
import { opsBulletinRouter } from "./routes/opsBulletin";
import splashExpiryCronRouter from "./routes/splashExpiryCron";
import { pulseIngestRouter } from "./routes/pulseIngest";
import { logger } from "./lib/logger";
import { uiEventsJsonParser } from "./lib/uiEvents";
import { handleStripeWebhook } from "./routes/splashAdReservations";
import { publicPostGuards, voiceStartGuards } from "./lib/publicGuards";
import { requireHuman } from "./lib/humanGate";
import {
  CLERK_PROXY_PATH,
  clerkProxyMiddleware,
  getClerkProxyHost,
} from "./middlewares/clerkProxyMiddleware";

const app: Express = express();
// No framework banner (Express sends X-Powered-By by default).
app.disable("x-powered-by");

// Replit terminates public traffic at one proxy hop. Trust only that immediate
// hop so req.ip uses the rightmost forwarded address and ignores caller-added
// entries farther to the left.
app.set("trust proxy", (_address: string, hop: number) => hop === 0);

// Security headers on every function response (HSTS, nosniff, frame-ancestors, CSP + report-only, etc.).
// frame-ancestors already includes the Scale hosts and MIRROR_FRAME_HOSTS, so it replaces the old mirrorFrame().
app.use(securityHeaders());
// AI crawler visit log (bot family + path only, no PII). CrowdReply playbook, Nov 21 2026.
app.use(aiBotLog());
app.use(CSP_REPORT_PATH, cspReportRouter);

// Scale mirror (scalehealth.ca/intake): strip /intake/_m and shape the mirror shell. No-op on birchreserve.net.
app.use(mirrorHost());
app.use(ioExplain());
app.use(promoContext());
// Markdown mirrors (/index.md, /media-kit.md, ...) + Accept: text/markdown + Link header. Public, no cloaking.
app.use(aiMarkdownRouter);
// Search for agents (Nov 26 2026): GET/QUERY /.well-known/search + /api/search over public page copy; agent:* meta on public HTML.
app.use(agentSearchRouter);
app.use(agentDiscovery());

// ── Standard middleware ───────────────────────────────────────────────────────
app.use(
  pinoHttp({
    logger,
    autoLogging: {
      ignore: (req) =>
        typeof req.url === "string" &&
        (req.url.includes("/survey/api/") || /\/editions\/[^/]+\/[^/]+\/event\/?(?:\?|$)/.test(req.url)),
    },
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          // Report tokens are bearer links: never in logs (brand-intake-v1 §2).
          url: req.url?.split("?")[0]?.replace(/^\/(v1\/brand-report|kit\/r)\/[^/]+/, "/$1/:token"),
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);

// Public machine-buying and human-buying surfaces never require Clerk.
// Parse only their JSON checkout body here so Stripe's later raw webhook
// middleware remains untouched.
app.use("/v1/ui-events", uiEventsJsonParser());
app.use("/v1/checkout", express.json({ limit: "32kb" }));
app.use("/v1/orders", express.json({ limit: "32kb" }));
app.use(
  "/ucp/v1",
  express.json({
    limit: "32kb",
    verify: (req, _res, body) => {
      (
        req as express.Request & {
          ucpRawBody?: Buffer;
        }
      ).ucpRawBody = Buffer.from(body);
    },
  }),
);
// Overhaul API (match tool, area placement, leads). Own JSON parser + limiter; checkout gated by env.
app.use(
  createOverhaulRouter({
    createSession: async (params) => {
      // Referral attribution (st / st_qr / promo / site) rides on every Checkout Session, like the other session builders.
      const session = await getStripeClient().checkout.sessions.create(withPromoMetadata(params) as never);
      return { url: session.url, livemode: session.livemode };
    },
    log: (msg, extra) => logger.info({ extra }, `overhaul ${msg}`),
  }),
);
// Rapid pulse check (/agencies card + /fit): own JSON parser, honeypot, throttle; team alert + CRM + DB row (no submitter email).
app.use(createPulseCheckRouter());
app.use(
  createAgentRouter({
    createSession: async (params) => {
      const s = await getStripeClient().checkout.sessions.create(withPromoMetadata(params) as never);
      return { url: s.url, livemode: s.livemode };
    },
  }),
);
app.use(createBrandIntakeProxy({ log: (msg, extra) => logger.info(extra ?? {}, msg) }));
// Monetization Kit emails + resume/unsubscribe (flags default OFF; lib/kitEmails.ts).
app.use(createKitEmailRouter());
app.use(sponsorPageRouter);
app.use(exclusiveReserveRouter);
// Ad system (Nov 21 2026): embed + pixel + serving, /account customer dashboard, /ads/admin. Own body parsers.
app.use(promoRouter);
app.use(hubProofRouter);
// Live site analytics dashboard + Friday read-only link (Nov 23 2026).
app.use(siteAnalyticsRouter);
app.use(adserverRouter);
app.use(editionsRouter);
app.use(publicPagesRouter);
app.use(advertiserGuidesRouter);
app.use(seoLandingRouter);
app.use(blogRouter);
app.use(aiDiscoveryRouter);
// Self-serve buy (/buy + /v1/buy/*). Own body parsers (raw image upload); before the global 32kb JSON parser.
app.use(buyRouter);
app.use(publicSeoRouter);
app.use(indexNowKeyRouter);
app.use(opsBulletinRouter);
app.use(publicBuyingRouter);
// Before Clerk so a missing Clerk key cannot block splash expiry.
app.use(splashExpiryCronRouter);
// Activity pulse ingest (t295u): hourly Instantly cron + secret-gated append for the daily inbox routine.
app.use("/v1/activity-pulse/append", express.json({ limit: "64kb" }));
app.use(pulseIngestRouter);
// Unknown public pages 404 with the SPA shell. Must stay ahead of Clerk so a
// missing key cannot turn /reserve into a 500. /api, /v1, and /ucp fall through.
app.use(unknownDocument);

app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());
app.use(
  clerkMiddleware((req) => ({
    publishableKey: publishableKeyFromHost(
      getClerkProxyHost(req) ?? "",
      process.env.CLERK_PUBLISHABLE_KEY,
    ),
  })),
);

// Stripe signs the raw request body. This must be registered before JSON parsing.
app.post(
  "/api/stripe/webhook",
  express.raw({ type: "application/json" }),
  async (req, res): Promise<void> => {
    const signature = req.headers["stripe-signature"];
    if (!signature) {
      res.status(400).json({ error: "Missing Stripe signature." });
      return;
    }

    try {
      await handleStripeWebhook(
        req.body as Buffer,
        Array.isArray(signature) ? signature[0] ?? "" : signature,
      );
      res.status(200).json({ received: true });
    } catch (error) {
      req.log.error({ err: error }, "Stripe webhook processing failed");
      res.status(400).json({ error: "Invalid Stripe webhook." });
    }
  },
);

// Chat Randy sends the whole thread; give it a bigger limit than the 32kb default
// (a long chat used to 413 into the widget's error card).
app.use("/api/launch/randy-chat", randyChatJsonParser());
// Voice call-ended ingest: transcripts can exceed the 32kb default, so parse this
// one route first with a larger cap (the global parser skips parsed bodies).
app.use("/api/voice/call-ended", express.json({ limit: "1mb" }));
app.use(express.json({ limit: "32kb" }));
app.use(express.urlencoded({ extended: true, limit: "32kb" }));

// ── Humans only (Randy 6:50pm) ────────────────────────────────────────────────
// Registered AFTER the Stripe webhook (never guarded) and after body parsing.
// Bot / headless UAs → 403 and honeypot drop on public chat, voice and form POSTs
// (skips /api/voice/call-ended, /v1 + /ucp machine buying, and valid X-Birch-QA).
app.use(publicPostGuards());
// Voice / live-audio start endpoints: Turnstile pass + per-IP / per-session limits.
app.use(voiceStartGuards());
// Turnstile before the chat opens a Grok session (no-op until both TURNSTILE_* keys are set).
app.post("/api/launch/randy-chat", requireHuman());

// ── Application routes ────────────────────────────────────────────────────────
// Machine-buying and human-buying surfaces intentionally live at the origin
// root and must remain ahead of any frontend fallback.
app.use(publicBuyingRouter);
// Share + referral tracking (Nov 19 2026): public POST /v1/share-events, staff-only GET /api/sales/share-events.
app.use(shareEventsRouter);
// Activity pulse (Nov 20 2026): public GET /v1/activity-pulse, real anonymized events only.
app.use(activityPulseRouter);
// /buy staff review (Clerk + sales staff): orders and held creatives.
app.use(buyStaffRouter);
app.use("/api", router);

export default app;
