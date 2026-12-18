/**
 * ONE canonical Birch Reserve offer sheet (Randy, Nov 13 2026 9:53 PM ET): the site chat,
 * the Hear Randy voice agent and the 647 phone agent all get exactly this text, built from
 * the same constants the public pages render, so no channel can drift.
 * Public-safe: modelled numbers labelled, no CTR, no impression guarantees, no ad-matching method.
 */
import { AGENCY_CASH_PCT, MEDIA_KIT_CPM, MEDIA_KIT_OFFERS, agencyCash, kitExample, millions } from "./overhaul/mediaKit";
import { AREA_LOCK } from "./overhaul/model";
import { PREPAY_REFUND_CUTOFF_DAYS } from "./reserveOffers";
import { ladderLine, liveLine, activatingLine, ladderMarkdown, MORE_LAUNCHING } from "./hubLadder";

export const BIRCH_FACTS_VERSION = "2026-12-18-v3-current" as const;
export const BIRCH_SALES_PHONE = "(647) 931-6278" as const;
export const BIRCH_SALES_EMAIL = "randy@scalehealth.ca" as const;
export const SELF_SERVE_LIMIT_USD = 10_000 as const;
export const CALLBACK_ENDPOINT = "https://birchreserve.net/v1/callback-request" as const;

export function birchCanonicalFacts(): string {
  const { look, seat, premium } = MEDIA_KIT_OFFERS;
  const seatEx = kitExample(seat.spendUsd, 0);
  return [
    `BIRCH RESERVE CANONICAL OFFER FACTS (version ${BIRCH_FACTS_VERSION}). These override anything else in your instructions that conflicts.`,
    "",
    "WHAT IT IS",
    `- Birch Reserve sells a share of display space across a growing network of private, members-only health and wellness clinic layers (${ladderLine()}) Scale Health is the business name, not a clinic layer. Placements are curated as each clinic layer launches.`,
    "- Four placements in every clinic layer: the post-purchase thank-you page, the clinic layer home page, product and services pages, and the logged-in member dashboard.",
    "- Placements are curated clinic layer by clinic layer inside a private experience members chose. Not a social feed, not an auction. Do not describe how ads are selected or matched beyond that.",
    "- Run by Silver Birch Growth Inc., Toronto, Ontario. Founder: Randy Gilling. Business address (if referenced): Unit 777, 2255B Queen St E, Toronto ON M4E 1G3.",
    "",
    "HOW THE INVENTORY IS SOLD",
    "- Buyers reserve a share of display space across the clinic layer network, locking in a slot before the minimum goes up. Never call Birch Reserve exclusive outside /terms and /sample-io. We do not sell a fixed list of categories or a fixed number of seats, and exactly where a brand shows is curated as clinic layers launch and set on the insertion order.",
    "- Placements are curated clinic layer by clinic layer. Do not quote category lists, seat counts or 'seats open' numbers. Never say a clinic layer or category is open, available, not taken or unclaimed, and never cite zero holds, purchases, sales, bookings or signings.",
    "",
    `SELF-SERVE (under $${SELF_SERVE_LIMIT_USD.toLocaleString("en-US")}; card checkout, no login)`,
    `- 7-day look: $${look.spendUsd} CAD ($133 USD for US buyers). See your placement for 7 days. Converts 100% to the category placement if they take it within 7 days, otherwise a cash refund.`,
    `- Category placement: $${seat.spendUsd} CAD ($344 USD for US buyers). Locks in a slot before the minimum goes up across the network. 100% media credit until the insertion order (IO). Fully refundable until ${PREPAY_REFUND_CUTOFF_DAYS} days before the launch date on the IO; after that not refundable but usable for 12 months. Cash refund also if no approved surface is named within 60 days.`,
    `- Modelled estimate only: at about $${MEDIA_KIT_CPM.lo} to $${MEDIA_KIT_CPM.hi} CPM, $${seat.spendUsd} CAD of credit is roughly ${millions(seatEx.imprLo)} to ${millions(seatEx.imprHi)} impressions. Always say it is a modelled estimate, never a guarantee.`,
    "- How to buy (walk them through it): open https://birchreserve.net/buy (7-day look: https://birchreserve.net/buy?plan=hold-190, category placement: https://birchreserve.net/buy?plan=reserve-490), add name, work email and website, pick where it shows (upload creative now or send it later), tick the terms box, then pay on the secure Stripe checkout. Prices are $190 / $490 CAD, or $133 / $344 USD for US buyers.",
    "- Not ready, or want an agency block or custom quote: https://birchreserve.net/intake (no card needed). The team replies within 1 business day.",
    "",
    `AGENCY BLOCKS AND PREMIUM ($${SELF_SERVE_LIMIT_USD.toLocaleString("en-US")} and up)`,
    `- Agency blocks: start at $25,000 CAD minimum (8 weeks), with $50,000 CAD committed (12 weeks) and $100,000+ multi-brand or annual blocks, quoted on an insertion order via https://birchreserve.net/intake.`,
    `- Premium slots: $${premium.spendLo.toLocaleString("en-US")} to $${premium.spendHi.toLocaleString("en-US")} USD. Inquire only, never a card purchase. A larger display share and priority placement. Term and price are set on the IO.`,
    "",
    "AGENCIES",
    `- Agencies earn the standard ${AGENCY_CASH_PCT}% agency commission off the published rate card, included in the total and earned on delivered spend only. You set your own resale price and handle your own client disclosure. Direct buyers pay the rate card. We do not undercut an agency's client. Illustrative: on a $25,000 USD premium slot, net $${(25_000 - agencyCash(25_000)).toLocaleString("en-US")} USD. Page: https://birchreserve.net/agencies`,
    "",
    "LOCAL BUSINESSES",
    `- Get my area placement: a $${AREA_LOCK.priceUsd.toLocaleString("en-US")} USD launch price (launch rate until ${AREA_LOCK.launchRateUntil}), never call it a deposit. It holds up to ${AREA_LOCK.standardSharePct}% of clinic layer display within ${AREA_LOCK.radiusKm} km of their postal code for 1 to 6 months. Details at https://birchreserve.net/advertise/local.`,
    "",
    "NETWORK AND STANDING FIGURE RULES",
    "- Any view or impression figure is a modelled estimate and must be called modelled. Never invent stats or quote savings versus Meta.",
    "- If referencing scale figures: show 8.7M, never 9M+; 56M keeps its est. tag everywhere (56M est.); 100M+ always reads '100M+ purchase orders a year (2027 projection) est.'; 20M+ always carries an est. tag (20M+ est.).",
    "",
    "RULES",
    "- Media credit until IO: nothing runs until an insertion order names the clinic layer and surface.",
    "- Never call Birch Reserve exclusive outside /terms and /sample-io; frame the offer as locking in a slot before the minimum goes up.",
    "- No impression, reach, click or sales guarantees. Never quote a CTR.",
    "- Aggregate reporting only (UTM links and promo codes, per clinic layer and surface). No personal data is shared.",
    "- Never name any managed-services partner, portfolio company, or internal team label. Business address (if referenced): Unit 777, 2255B Queen St E, Toronto ON M4E 1G3 only.",
    "- Naked plain-text URLs only, no wrapped tracking links, no em dashes.",
    "",
    "PROOF",
    "- See the face before the flight: live clinic layers anyone can open now, https://physio.drhonow.com (DR-HO'S physio), https://www.scalehealth.ca/sole (SOLE), and https://www.scalehealth.ca/calmjoints (Calm Joints).",
    "- Media kit, one link: https://birchreserve.net/media-kit",
    "",
    "ROUTING",
    `- Under $${SELF_SERVE_LIMIT_USD.toLocaleString("en-US")} (the $190 CAD / $133 USD look, the $490 CAD / $344 USD category placement): walk them through buying on the site at https://birchreserve.net/buy, or https://birchreserve.net/intake if they're not ready. Don't push a call for these.`,
    `- $${SELF_SERVE_LIMIT_USD.toLocaleString("en-US")}+ / agency blocks / premium / partnership / serious prospect: no calls. Point them to https://birchreserve.net/intake or https://birchreserve.net/media-kit. The team replies in writing by email.`,
    `- Contact: ${BIRCH_SALES_EMAIL}. Do not offer a phone call or a call-back.`,
  ].join("\n");
}
