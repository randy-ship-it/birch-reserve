/**
 * Birch Reserve sponsorship page + marketing kit (PREVIEW).
 *
 * GET  /sponsor              sponsorship, quote-only (v3) + SMB activation incentive
 * GET  /kit                  per-hub display inventory and rate card (replaces the creative-brief-only kit)
 * POST /v1/sponsor/deposit   410 since v3: packs are quoted through /intake (buildDepositSession kept for reference)
 *
 * Deposits stay off unless SPONSOR_DEPOSITS_ENABLED=true. Even then, a live key
 * is refused unless SPONSOR_DEPOSITS_LIVE=true, so a preview can only ever
 * create test-mode sessions. All impression figures are modelled.
 */
import { hubTier, tierLabel } from "../lib/hubLadder";
import { hubLadderHtml } from "../lib/hubLadderHtml";
import { BUYER_HEADER_CSS, TOKENS_CSS, buyerHeaderHtml } from "../lib/brandTokens";
import { PROMO_SCRIPT_TAG } from "../lib/adserver/promoBoxJs";
import { withPromoMetadata, withScaleReturn } from "../lib/adserver/promoContext";
import { MODELLED_FOOTER } from "../lib/overhaul/pilotPath";
import { SPONSOR_TERMS_VERSION, customLineItem, packLineItem } from "../lib/sponsorTerms";
import { openPrefill } from "../lib/buyFlow";
import { birchPaymentIntentBrand } from "../lib/checkoutCopy";
import express, { Router, type IRouter, type Request, type Response } from "express";
import { getStripeClient } from "../lib/stripeClient";
import { logger } from "../lib/logger";
import { coarseRegion, recordPulse } from "../lib/activityPulse";
import { hasValidQaHeader, isTestIdentity } from "../lib/testTraffic";
import { decideCurrency, pageCurrency } from "../lib/currency";
import { PRICE_LADDER_CSS, currencyHref, currencyToggleHtml, priceLadder, priceLadderHtml } from "../lib/priceLadder";
import { payoutAmount, payoutRegionForCountry, payoutUsNote, type PayoutRegion } from "../lib/payoutCurrency";
import { sendIntake } from "../lib/overhaul/fridayIntake";
import { sendSalesAlert, alertSiteOf } from "../lib/salesAlert";
import {
  CUSTOM_MAX,
  CUSTOM_MIN,
  DEPOSIT_TIERS,
  HUBS,
  SLOTS,
  SMB_LADDER,
  corePackageUsd,
  money,
  slotPriceUsd,
  sponsorImpressions,
  toCad,
  type Currency,
} from "../lib/sponsorKit";

const router: IRouter = Router();
/** v3 (Dec 2026): no card prepay for sponsorship packs; bigger buys are quoted agency blocks through /intake. */
export const SPONSOR_PACKS_RETIRED = true;
const SELLER = "Silver Birch Growth Inc. · Toronto, Ontario";

function esc(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

/** Visitor currency (same decision as /buycalc, /buy, /exclusive: ?currency, cookie, Canada → CAD, else USD). */
export function pickCurrency(req: Request): Currency {
  return decideCurrency(req).currency;
}

function price(usd: number, currency: Currency): string {
  return money(currency === "cad" ? toCad(usd) : usd, currency);
}

function fmt(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

function shell(title: string, description: string, path: string, currency: Currency, body: string, query: Record<string, unknown> = {}): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(description)}"><meta name="robots" content="noindex,nofollow">
<link rel="canonical" href="https://birchreserve.net${path}" />
<meta property="og:url" content="https://birchreserve.net${path}" /><meta property="og:type" content="website" />
<meta property="og:title" content="${esc(title)}" /><meta property="og:description" content="${esc(description)}" />
<meta property="og:image" content="https://birchreserve.net/og-birch-reserve.png" /><meta name="twitter:card" content="summary_large_image" />
<link rel="icon" type="image/svg+xml" href="/favicon.svg?v=birch-reserve-3">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:wght@400;600&family=IBM+Plex+Sans:wght@400;500;600&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box}body{margin:0;background:#F9F8F6;color:#071A39;font:16px/1.6 "IBM Plex Sans",sans-serif}
header,main,footer{max-width:1040px;margin:auto;padding:20px 24px}header{display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;align-items:baseline;border-bottom:1px solid #ccd2d8}
h1,h2,h3{font-family:Fraunces,serif;font-weight:400;line-height:1.15}h1{font-size:clamp(2.1rem,5.5vw,3.3rem);margin:.3em 0}h2{font-size:clamp(1.5rem,3.5vw,2rem);margin:1.6em 0 .4em}
a{color:#071A39}nav{display:flex;flex-wrap:wrap;gap:14px;font-size:.92rem}.fine{color:#4d5b6a;font-size:.88rem}
.draft{background:#071A39;color:#F9F8F6;font-size:.85rem;padding:8px 14px;border-radius:8px;margin:12px 0}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin:18px 0}
.stat{border:1px solid #ccd2d8;border-radius:12px;padding:14px;background:#fff}.stat b{display:block;font:600 1.7rem Fraunces,serif}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px}
.card{border:1px solid #ccd2d8;border-radius:14px;padding:18px;background:#fff;display:flex;flex-direction:column;gap:6px}
.card .amt{font:600 2rem Fraunces,serif}.card button,.btn{margin-top:auto;background:#071A39;color:#fff;border:0;border-radius:6px;min-height:44px;padding:12px 18px;font:600 .95rem "IBM Plex Sans";cursor:pointer;text-decoration:none;text-align:center}
.steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;counter-reset:s;padding:0;list-style:none}
.steps li{border-left:3px solid #071A39;padding:4px 12px}
.tw{overflow-x:auto;border:1px solid #ccd2d8;border-radius:12px;background:#fff}table{border-collapse:collapse;width:100%;font-size:.92rem}
th,td{padding:9px 12px;border-bottom:1px solid #e6e9ec;text-align:left;vertical-align:top}th{font-weight:600;background:#f1efe7}td.n,th.n{text-align:right;white-space:nowrap}
tr.hub td{background:#f6f4ec;font-weight:600}
form.dep{display:grid;gap:10px;max-width:520px;border:1px solid #ccd2d8;border-radius:14px;padding:18px;background:#fff}
form.dep input,form.dep select{width:100%;padding:10px;border:1px solid #b9c1c9;border-radius:8px;font:inherit}
.cur{display:inline-flex;gap:8px;font-size:.88rem}
.mc{display:inline-block;margin-right:6px;padding:1px 7px;border-radius:999px;background:#FFF4DB;border:1px solid #F1D58F;color:#8A5A00;font-size:.66rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em;vertical-align:middle}
.mf{font-weight:600;color:#071A39}
.ok{background:#BFF3D6;color:#0B6B43;font-weight:600;padding:8px 14px;border-radius:8px;margin:12px 0}.urg{font-weight:600;color:#3b4a12}
form.dep.wide{max-width:none}.dep .row{display:grid;grid-template-columns:1fr 1fr;gap:10px}@media(max-width:640px){.dep .row{grid-template-columns:1fr}}
.lede{font-size:1.05rem;margin:.2em 0 1em}.boxes{margin-top:18px;border-top:1px solid #ccd2d8}.boxes details{border-bottom:1px solid #ccd2d8;padding:14px 0}.boxes summary{cursor:pointer;font:400 1.25rem Fraunces,serif;list-style:none;display:flex;justify-content:space-between}.boxes summary::-webkit-details-marker{display:none}.boxes summary::after{content:"+";font-size:1.5rem;line-height:1}.boxes details[open] summary::after{content:"\\2212"}.stats.pay .btn{display:inline-block;margin-top:10px}label.pack{cursor:pointer}label.pack.on{border:2px solid #071A39}.amt small{font-size:.9rem}.sr{position:absolute;top:0;left:0;opacity:0;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}label.pack{position:relative;cursor:pointer}label.pack.on{outline:3px solid #9fd13a;outline-offset:-1px}.pack .pick{margin-top:auto;font-weight:700;font-size:.85rem;opacity:.75}.pack.on .pick{opacity:1}.sp-step{font-size:.75rem;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#4d5b6a;margin:4px 0 0}.sp-hint{font-weight:600;color:#24412a;margin:2px 0 6px}.sp-go{width:100%;min-height:54px;font-size:1.05rem!important;margin-top:4px}.sp-err{color:#a12b1f;font-weight:600;font-size:.88rem;display:block;margin-top:2px}.sp-err:empty{display:none}#prepay input[aria-invalid=true]{border-color:#a12b1f}
form.dep>button[type=submit]{justify-self:start;width:auto;max-width:100%}@media(max-width:640px){form.dep>button[type=submit]{justify-self:stretch}}${TOKENS_CSS}${BUYER_HEADER_CSS}${PRICE_LADDER_CSS}</style></head><body>
${buyerHeaderHtml(path === "/sponsor" ? "sponsor" : null, currencyToggleHtml(currency, (c) => currencyHref(path, query, c)))}
<main><div data-promo-box="success"></div>${body}</main>
${PROMO_SCRIPT_TAG}
<footer class="fine">${esc(SELLER)} · <a href="mailto:randy@scalehealth.ca">randy@scalehealth.ca</a></footer>
</body></html>`;
}

/** Status word on this page follows the one hub ladder (Live now / Activating). Ad serving still reads hub.status, untouched. */
function shownStatus(hub: { key: string; status: string }): string {
  const t = hubTier(hub.key);
  return t ? tierLabel(t) : hub.status;
}

function statsStrip(): string {
  return `<div class="stats">
<div class="stat"><b>Private clinic layers</b>members-only health and wellness clinic layers, with more launching</div>
<div class="stat"><b>Media credit</b>until an insertion order (IO) names the clinic layer and surface</div>
</div>
${hubLadderHtml("sponsor-hub-ladder")}
<p class="fine">Aggregate reporting only. No impression guarantees. Any view figure is a modelled estimate, not a delivery promise. Nothing runs until an insertion order names the clinic layer.</p>`;
}

function hubPackageTable(currency: Currency): string {
  const rows = HUBS.map((hub) => {
    const core = SLOTS.filter((s) => s.core);
    const imps = core.reduce((acc, s) => acc + sponsorImpressions(hub, s), 0);
    return `<tr><td><a href="${esc(hub.url)}">${esc(hub.name)}</a><div class="fine">${esc(hub.category)}</div></td><td>${esc(shownStatus(hub))}</td><td class="n"><span class="mc">Modelled</span>${fmt(imps)}</td><td class="n">${price(corePackageUsd(hub), currency)}</td></tr>`;
  }).join("");
  return `<div class="tw"><table><thead><tr><th>Clinic layer</th><th>Status</th><th class="n">Modelled impressions / mo</th><th class="n">Core package / mo</th></tr></thead><tbody>${rows}</tbody></table></div>
<p class="fine">Core package = thank-you after buy or book, member dashboard tile and clinic layer hero banner, as one of five rotating sponsors (20% share of voice) at 75% availability. Impressions are modelled. Full slot-by-slot pricing is in the <a href="/kit?currency=${currency}">marketing kit</a>.</p>
<p class="fine mf">${MODELLED_FOOTER}</p>`;
}

/** Sponsor deposits open a real Checkout only when switched on (and, for a live key, explicitly allowed). */
export function sponsorDepositsOpen(env: NodeJS.ProcessEnv = process.env): boolean {
  const key = env.STRIPE_SECRET_KEY?.trim() ?? "";
  // STRIPE_CHECKOUT_DISABLED=true is the site-wide card kill switch (same as /buy and the home CTAs).
  if (env.SPONSOR_DEPOSITS_ENABLED !== "true" || !key || env.STRIPE_CHECKOUT_DISABLED === "true") return false;
  return !key.startsWith("sk_live_") || env.SPONSOR_DEPOSITS_LIVE === "true";
}

export type SponsorPageOpts = {
  /** Payout display region from x-vercel-ip-country. Default CA (CAD). */
  payout?: PayoutRegion; open?: boolean; pack?: string | null; prefill?: { email?: string; company?: string } | null; status?: string | null; sessionId?: string | null };

/**
 * /sponsor. v3 (Dec 2026, pending Randy's OK): sponsorship packs are quote-only. No public pack prices and no card
 * prepay here; the CTA goes to /intake as a quoted agency block, the same way the home order desk does. The
 * ?deposit=success / cancelled notices stay so buyers of earlier packs still land on the right message.
 */
export function sponsorHtml(visitorCurrency: Currency, opts: SponsorPageOpts = {}): string {
  const payout: PayoutRegion = opts.payout ?? "ca";
  const ladder = SMB_LADDER.map((r) => `<tr><td>${r.customers} activated customers</td><td class="n">${payoutAmount(r.cashCad, payout)} cash</td><td class="n">${payoutAmount(r.creditCad, payout)} ad credit</td></tr>`).join("");
  const status =
    opts.status === "success"
      ? `<p class="ok" data-testid="sponsor-paid">Payment received. We'll email your insertion order to sign within 1 business day. Nothing runs before it.${opts.sessionId ? ` <a href="/account/login?session_id=${esc(opts.sessionId)}" style="font-weight:700">Open your ad dashboard →</a>` : ""}</p>`
      : opts.status === "cancelled"
        ? `<p class="draft" data-testid="sponsor-cancelled">Checkout cancelled. No charge was made.</p>`
        : "";
  const quote = `/intake?ref=sponsor_agency_block${opts.pack ? `&pack=${encodeURIComponent(opts.pack.slice(0, 40))}` : ""}`;
  return `${status}
<h1>Sponsorship, quoted on an insertion order.</h1>
<p class="lede">Bigger buys are agency blocks from $25K, quoted for your plan. There is no card checkout for sponsorship. Nothing runs until you approve the insertion order.</p>
<div class="card" id="prepay" data-testid="sponsor-quote">
<strong>Agency block · quoted on an IO</strong>
<span class="amt">Committed blocks from $25K</span>
<span>Tell us the categories, clinic layers and dates you want. We send an insertion order with the rate. You approve it, then it runs.</span>
<a class="btn sp-go" href="${esc(quote)}" data-testid="sponsor-quote-cta">Request a quote →</a>
</div>
<div class="stats pay" data-testid="payout-key-figures">
<div class="stat"><span class="fine">Clinics and studios earn</span><b>${payoutAmount(SMB_LADDER[0]!.cashCad, payout)}</b>cash, or ${payoutAmount(SMB_LADDER[0]!.creditCad, payout, true)} in ad credit<br><a class="btn" href="https://scalehealth.ca/clinichubs">Open a Clinic layer</a></div>
</div>
${priceLadderHtml(visitorCurrency, { title: "Or start smaller" })}
<div class="boxes">
<details><summary>How it works</summary><ol class="steps">
<li><strong>Request a quote</strong><br>Share your categories, clinic layers and dates.</li>
<li><strong>Get your insertion order</strong><br>It names each clinic layer, placement, date and the rate. Nothing runs before you approve it.</li>
<li><strong>Your ad runs</strong><br>A person approves your ad. Clicks go to your site with your UTMs.</li>
<li><strong>Reporting</strong><br>Aggregate reporting: views, clicks, UTM visits and promo codes.</li>
</ol></details>
<details><summary>Where your ad runs</summary>
<p>Live partner brand clinic layers plus our clinic layer network: physio, mobility, gym and studio members who buy and book through their clinic's clinic layer.</p>
${hubPackageTable(visitorCurrency)}
<p class="fine">Aggregate reporting only. No impression guarantees. Any view figure is a modelled estimate, not a delivery promise. Nothing runs until an insertion order names the clinic layer.</p></details>
<details data-testid="payout-table-box"><summary>Clinic payout table</summary>
<p>Open a Clinic layer at <a href="https://scalehealth.ca/clinichubs">scalehealth.ca/clinichubs</a> and activate your audience: email, text, a link on your website, at checkout and on social media. When they buy or book through your clinic layer, you earn a cash bonus, or a bigger bonus as Birch Reserve ad credit to promote your own business.</p>
<div class="tw"><table><thead><tr><th>Milestone (first 90 days live)</th><th class="n">Cash</th><th class="n">Or ad credit</th></tr></thead><tbody>${ladder}</tbody></table></div>
<p class="fine">Proposal. An activated customer is a unique customer of your business who completes a paid order or booking through your Clinic layer and does not refund or charge back. The 90-day clock starts once we see real traffic or transactions; bonuses are credited when it ends. Self-purchases (you, your staff or your own accounts) are excluded. One bonus per business per year, top milestone only. Refunded or charged-back orders are reversed. Ad credit has no cash value and expires 12 months after it lands.</p></details>
<details><summary>Paid in CAD</summary><p class="fine" data-testid="payout-currency-note">${payout === "us" ? esc(payoutUsNote()) : "Payouts are set and paid in CAD."}</p></details>
<details id="terms-pack"><summary>Earlier sponsorship packs</summary>
<p class="fine" data-testid="sponsor-legacy-terms">A sponsorship pack bought before this change keeps the terms shown at its checkout and in its insertion order. Full terms: <a href="/terms">/terms</a>. Questions: <a href="mailto:randy@scalehealth.ca">randy@scalehealth.ca</a></p></details>
</div>`;
}

function kitHtml(currency: Currency): string {
  const rows = HUBS.map((hub) => {
    const slotRows = SLOTS.map((s) => `<tr><td>${esc(s.label)}${s.core ? "" : ' <span class="fine">(partner approval per send)</span>'}</td><td class="n"><span class="mc">Modelled</span>${fmt(sponsorImpressions(hub, s))}</td><td class="n">${price(s.cpmUsd, currency)}</td><td class="n">${price(slotPriceUsd(hub, s), currency)}</td></tr>`).join("");
    return `<tr class="clinic layer"><td colspan="4"><a href="${esc(hub.url)}">${esc(hub.name)}</a> · ${esc(shownStatus(hub))} · ${esc(hub.category)} <span class="fine">· basis: ${esc(hub.basis)} · core package ${price(corePackageUsd(hub), currency)}/mo</span></td></tr>${slotRows}`;
  }).join("");
  const slotDefs = SLOTS.map((s) => `<tr><td>${esc(s.label)}</td><td>${esc(s.where)}</td><td>${esc(s.size)}</td><td class="n">${price(s.cpmUsd, currency)}</td><td class="fine">${esc(s.comp)}</td></tr>`).join("");
  return `<p class="draft">Every impression figure on this page is modelled, not measured.</p>
<h1>Birch Reserve marketing kit</h1>
<p>Display beside the product they already trust: thank-you pages after someone buys or books, member dashboards and clinic layer home pages across launching partner brand clinic layers and our clinic layer network.</p>
${statsStrip()}
<h2>Placement slots</h2>
<div class="tw"><table><thead><tr><th>Slot</th><th>Where it runs</th><th>Size</th><th class="n">CPM</th><th>Market comp</th></tr></thead><tbody>${slotDefs}</tbody></table></div>
<p class="fine">Comps: retail media onsite display $7–$22 CPM, median about $8.40–$12.50 (CMO Mag Retail Media CPM Benchmark 2026, cmomag.com; Benchmarketing 2026, benchmarketing.org). Post-purchase page revenue $0.25–$0.80 per order (Rokt Thanks, aftersell.com). Health and wellness newsletter sponsorship $40–$100 per 1,000 sends (sponsorships.ai, 2026). Health display $10–$25 CPM (ChannelROIHub).</p>
<h2>Per-hub inventory and pricing</h2>
<div class="tw"><table><thead><tr><th>Slot</th><th class="n">Modelled impressions / mo</th><th class="n">CPM</th><th class="n">Price / mo</th></tr></thead><tbody>${rows}</tbody></table></div>
<p class="fine">Per sponsor: one of five rotating positions (20% share of voice) at 75% availability. Clinic layers without their own feed row use the network median partner until their feed lands. Core package floor is ${price(190, currency)}/mo. Prices draw down from your media credit or your insertion order.</p>
<p class="fine mf">${MODELLED_FOOTER}</p>
<h2>Ways to buy</h2>
<ul>
<li>Sponsorship: agency blocks from $25K, quoted on an insertion order (no public price). <a href="/intake?ref=kit_agency_block">Request a quote</a></li>
<li>${priceLadder(currency).map((s) => `${s.name}: ${s.price}`).join(" · ")} (agency blocks from $25K are quoted on an insertion order). <a href="/buycalc">Calculator</a> · <a href="/intake?ref=sponsor_agency_block">Request a quote</a></li>
<li>Programs across several clinic layers, or annual programs: ask at <a href="mailto:randy@scalehealth.ca">randy@scalehealth.ca</a></li>
</ul>
<h2>What to send</h2>
<ul><li>Square still (primary creative) and optional 15-second silent motion</li><li>Destination URL and one brand category</li><li>Contact email for creative and insertion-order follow-up</li></ul>
<p class="fine">Mock placements are illustrative until an insertion order names the clinic layer. Reporting is aggregate only. No patient data, no clinical pixels. <a href="/sample-io">Sample insertion order</a> · <a href="/terms">Terms</a></p>`;
}

router.get(["/sponsor", "/sponsor/"], (req: Request, res: Response) => {
  const currency = pageCurrency(req, res).currency;
  // The payout table varies by visitor country, so no shared cache may serve one country's copy to another.
  const payout = payoutRegionForCountry(req.headers["x-vercel-ip-country"]);
  res.vary("x-vercel-ip-country");
  // ?pf= carries kit details sealed by POST /v1/buy/prefill (same token as /buy). Never cache a prefilled page.
  const prefill = openPrefill(req.query.pf);
  if (prefill) {
    res.set("Cache-Control", "private, no-store");
    res.set("X-Robots-Tag", "noindex");
    res.set("Referrer-Policy", "no-referrer");
  } else {
    res.set("Cache-Control", "private, no-cache");
  }
  const status = req.query.deposit === "success" ? "success" : req.query.deposit === "cancelled" ? "cancelled" : null;
  const pack = typeof req.query.pack === "string" ? req.query.pack : null;
  res.type("html").send(shell("Sponsorship — Birch Reserve", "Sponsorship is an agency block from $25K, quoted on an insertion order. No card checkout; nothing runs until you approve the IO.", "/sponsor", currency, sponsorHtml(currency, { open: sponsorDepositsOpen(), pack, prefill, status, payout, sessionId: typeof req.query.session_id === "string" && /^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(req.query.session_id) ? req.query.session_id : null }), req.query as Record<string, unknown>));
});

router.get(["/kit", "/kit/"], (req: Request, res: Response) => {
  const currency = pageCurrency(req, res).currency;
  res.set("Cache-Control", "private, no-cache");
  res.type("html").send(shell("Marketing kit — Birch Reserve", "Per-hub display inventory, modelled impressions and pricing for Birch Reserve.", "/kit", currency, kitHtml(currency), req.query as Record<string, unknown>));
});

export type DepositRequest = { tier?: string; amount?: number; currency?: string; brand?: string; email?: string; agree?: boolean };

/** Pure: validate a deposit request and build Stripe Checkout params. */
export function buildDepositSession(body: DepositRequest, origin: string):
  | { ok: false; error: string }
  | { ok: true; amountCents: number; currency: Currency; params: Record<string, unknown> } {
  // Charge the currency the page showed (geo pricing, Randy Nov 21 2026 3:34 PM; replaces the Nov 20 USD-only rule). Default USD.
  const currency: Currency = String(body.currency ?? "").toLowerCase() === "cad" ? "cad" : "usd";
  const brand = String(body.brand ?? "").trim().slice(0, 160);
  const email = String(body.email ?? "").trim().slice(0, 200);
  if (!brand || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, error: "Add your brand and a work email." };
  if (body.agree !== true) return { ok: false, error: "Please agree to the sponsorship terms." };
  let amount: number;
  let bonusPct = 0;
  let tierKey = "custom";
  if (body.tier) {
    const tier = DEPOSIT_TIERS.find((t) => t.key === body.tier);
    if (!tier) return { ok: false, error: "Unknown tier." };
    amount = currency === "cad" ? tier.cad : tier.usd;
    bonusPct = tier.bonusPct;
    tierKey = tier.key;
  } else {
    amount = Math.round(Number(body.amount));
    const min = currency === "cad" ? CUSTOM_MIN.cad : CUSTOM_MIN.usd;
    const max = currency === "cad" ? CUSTOM_MAX.cad : CUSTOM_MAX.usd;
    if (!Number.isFinite(amount) || amount < min || amount > max) return { ok: false, error: `Choose an amount between ${money(min, currency)} and ${money(max, currency)}.` };
  }
  const amountCents = amount * 100;
  const creditCents = Math.round(amountCents * (1 + bonusPct / 100));
  const metadata = {
    kind: "sponsorship_credit",
    currency,
    tier: tierKey,
    bonus_pct: String(bonusPct),
    credit_cents: String(creditCents),
    brand,
    terms_version: SPONSOR_TERMS_VERSION,
  };
  return {
    ok: true,
    amountCents,
    currency,
    params: {
      mode: "payment",
      // Charge exactly the currency the page showed: no Stripe Adaptive Pricing re-pricing at checkout.
      adaptive_pricing: { enabled: false },
      customer_email: email,
      customer_creation: "always",
      line_items: [{ quantity: 1, price_data: { currency, unit_amount: amountCents, product_data: tierKey === "custom" ? customLineItem(amount, currency) : packLineItem({ usd: amount, bonusPct }, currency) } }],
      metadata,
      payment_intent_data: { ...birchPaymentIntentBrand(`Sponsorship pack · ${brand}`), metadata },
      custom_text: { submit: { message: "Card now. Nothing runs until you sign an insertion order. Refundable until 14 days before the IO launch date." } },
      success_url: `${origin}/sponsor?deposit=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/sponsor?deposit=cancelled`,
    },
  };
}

router.post("/v1/sponsor/deposit", express.json({ limit: "8kb" }), async (req: Request, res: Response) => {
  // v3 (Dec 2026, pending Randy's OK): sponsorship packs and custom credit are quote-only, like the retired starter.
  // New card orders are refused here; the Stripe webhook and fulfilment for earlier packs are untouched.
  if (SPONSOR_PACKS_RETIRED) {
    res.status(410).json({ error: "Sponsorship packs are no longer sold by card. Agency blocks are quoted at /intake.", next: "/intake" });
    return;
  }
  if (!sponsorDepositsOpen()) {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const email = typeof b.email === "string" ? b.email.trim().slice(0, 320) : "";
    let stored = "skipped";
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      const friday = await sendIntake({ kind: "deposit_interest", email, company: typeof b.brand === "string" ? b.brand.slice(0, 160) : undefined, path: "/sponsor", meta: { tier: String(b.tier ?? ""), amount: String(b.amount ?? ""), currency: String(b.currency ?? ""), checkout_open: false } }).catch(() => ({ status: "failed" }));
      stored = friday.status;
      // Form audit Nov 26 2026: held requests only reached Friday; the team now also gets the internal email.
      await sendSalesAlert({
      via: alertSiteOf(req), event: "inquiry", tag: "BIRCH SPONSOR", title: `Sponsorship pack request (held): ${String(b.brand ?? "").slice(0, 120) || email}`, rows: [["Form", "Sponsorship pack (/sponsor), checkout not open"], ["Brand", String(b.brand ?? "").slice(0, 160)], ["Email", email], ["Tier", String(b.tier ?? "")], ["Amount", String(b.amount ?? "")], ["Currency", String(b.currency ?? "")]], replyTo: email, isTest: isTestIdentity({ email, name: String(b.brand ?? "") }) || /\bTEST\b/.test(String(b.brand ?? "")) });
    }
    if (stored === "skipped") {
      res.status(400).json({ error: "Add your brand and a work email." });
      return;
    }
    res.status(200).json({ held: true, message: "Got it. We'll confirm by email within 1 business day. No charge today.", stored });
    return;
  }
  const built = buildDepositSession(req.body ?? {}, `https://${req.headers.host ?? "birchreserve.net"}`);
  if (!built.ok) {
    res.status(400).json({ error: built.error });
    return;
  }
  try {
    const session = await getStripeClient().checkout.sessions.create(withPromoMetadata(withScaleReturn(req, built.params)) as never);
    const em = String((req.body as Record<string, unknown> | undefined)?.email ?? "").trim().toLowerCase();
    if (session.livemode) void recordPulse("sponsor_checkout", null, { isTest: hasValidQaHeader(req) || isTestIdentity({ email: em }) || /@(silverbirchgrowth\.com|scalehealth\.ca|birchreserve\.net|example\.(com|org))$/.test(em), region: coarseRegion((h) => req.get(h)) });
    // Form audit Nov 26 2026: a card checkout that opens and is abandoned never reached the team (only PAID did).
    if (session.livemode) {
      const bb = (req.body ?? {}) as Record<string, unknown>;
      await sendSalesAlert({
      via: alertSiteOf(req), event: "seat_hold", tag: "BIRCH SPONSOR", title: `Sponsorship checkout opened: ${String(bb.brand ?? "").slice(0, 120) || em}`, rows: [["Form", "Sponsorship pack (/sponsor)"], ["Brand", String(bb.brand ?? "").slice(0, 160)], ["Email", em], ["Tier", String(bb.tier ?? "")], ["Currency", String(bb.currency ?? "")], ["Status", "Card checkout opened, not paid yet"]], replyTo: em, isTest: hasValidQaHeader(req) || isTestIdentity({ email: em, name: String(bb.brand ?? "") }) || /\bTEST\b/.test(String(bb.brand ?? "")) });
    }
    res.json({ url: session.url, livemode: session.livemode });
  } catch (err) {
    logger.warn({ err }, "sponsor deposit session failed");
    res.status(502).json({ error: "Checkout could not open. Email randy@scalehealth.ca." });
  }
});

export default router;
