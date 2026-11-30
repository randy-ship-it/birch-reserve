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

export const BIRCH_FACTS_VERSION = "2026-11-17-usd-only" as const;
export const BIRCH_SALES_PHONE = "(647) 931-6278" as const;
export const BIRCH_SALES_EMAIL = "randy@scalehealth.ca" as const;
export const SELF_SERVE_LIMIT_USD = 10_000 as const;
export const CALLBACK_ENDPOINT = "https://birchreserve.net/v1/callback-request" as const;

export function birchCanonicalFacts(): string {
  const { look, seat, premium } = MEDIA_KIT_OFFERS;
  const seatEx = kitExample(seat.spendUsd, 0);
  return [
    `BIRCH RESERVE CANONICAL OFFER FACTS (version ${BIRCH_FACTS_VERSION}, Randy Nov 14 2026). These override anything else in your instructions that conflicts.`,
    "",
    "WHAT IT IS",
    "- Birch Reserve sells a share of display space across a growing network of private, members-only health and wellness hubs (${ladderLine()}) Scale Health is the business name, not a hub. Placements are curated as each hub launches.",
    "- Four placements in every hub: the post-purchase thank-you page, the hub home page, product and services pages, and the logged-in member dashboard.",
    "- Placements are curated hub by hub inside a private experience members chose. Not a social feed, not an auction. Do not describe how ads are selected or matched beyond that.",
    "- Run by Silver Birch Growth Inc., Toronto. Founder: Randy Gilling.",
    "",
    "HOW THE INVENTORY IS SOLD (Randy, Nov 14 2026: keep it broad)",
    "- Buyers reserve a share of display space across the hub network. We do not sell a fixed list of categories or a fixed number of seats, and exactly where a brand shows is curated as hubs launch and set on the insertion order.",
    "- Placements are curated hub by hub. Do not quote category lists, seat counts or 'seats open' numbers. Never say a hub or category is open, available, not taken or unclaimed, and never cite zero holds, purchases, sales, bookings or signings.",
    "",
    `SELF-SERVE (under $${SELF_SERVE_LIMIT_USD.toLocaleString("en-US")}; card checkout, no login)`,
    `- 7-day look: $${look.spendUsd} USD. See your placement for 7 days. Converts 100% to the category placement if they take it within 7 days, otherwise a cash refund.`,
    `- Reserve: $${seat.spendUsd} USD. Reserves a share of display space across the network. 100% media credit until the insertion order (IO). Fully refundable until ${PREPAY_REFUND_CUTOFF_DAYS} days before the launch date on the IO; after that not refundable but usable for 12 months. Cash refund also if no approved surface is named within 60 days.`,
    `- Modelled estimate only: at about $${MEDIA_KIT_CPM.lo} to $${MEDIA_KIT_CPM.hi} CPM, $${seat.spendUsd} of credit is roughly ${millions(seatEx.imprLo)} to ${millions(seatEx.imprHi)} impressions. Always say it is a modelled estimate, never a guarantee.`,
    "- How to buy (walk them through it): open https://birchreserve.net/buycalc, pick the $490 category placement or the $190 look, add brand name and work email, tick the terms box, then pay on the secure Stripe checkout. The look and the category placement are $190 / $490 CAD, or $133 / $344 USD for US buyers.",
    "- Not ready, or want something custom: the Ask about a placement form at https://birchreserve.net/buycalc#request (brand, email, what they sell). No card needed. The team gets it instantly.",
    "",
    `PREMIUM ($${SELF_SERVE_LIMIT_USD.toLocaleString("en-US")} and up)`,
    `- Premium slots: $${premium.spendLo.toLocaleString("en-US")} to $${premium.spendHi.toLocaleString("en-US")} USD. Inquire only, never a card purchase. A larger display share and priority placement. Term and scope are set on the IO. Price is set on the IO.`,
    "",
    "AGENCIES",
    `- Agencies buy at a standard written ${AGENCY_CASH_PCT}% discount off the published rate card. You set your own resale price and handle your own client disclosure. Direct buyers pay the rate card. We do not undercut an agency's client. Illustrative: on a $${seat.spendUsd} USD reserve the agency pays $${seat.spendUsd - agencyCash(seat.spendUsd)}; on a $25,000 USD premium slot, $${(25_000 - agencyCash(25_000)).toLocaleString("en-US")}.`,
    "",
    "LOCAL BUSINESSES",
    `- Get my area placement: a $${AREA_LOCK.priceUsd.toLocaleString("en-US")} USD launch price (launch rate until ${AREA_LOCK.launchRateUntil}), never call it a deposit. It holds up to ${AREA_LOCK.standardSharePct}% of hub display within ${AREA_LOCK.radiusKm} km of their postal code for 1 to 6 months. Details at https://birchreserve.net/advertise/local.`,
    "",
    "NETWORK",
    "- Do not quote audience size, order counts, partner counts or savings versus Meta. Any view or impression figure is a modelled estimate and must be called modelled. Never say 8.7MM.",
    "",
    "RULES",
    "- Media credit until IO: nothing runs until an insertion order names the hub and surface.",
    "- No impression, reach, click or sales guarantees. Never quote a CTR.",
    "- Aggregate reporting only (UTM links and promo codes, per hub and surface). No personal data is shared.",
    "- Never name the managed-services partner, its legal company or its team members. Never give a home or street address.",
    "",
    "PROOF",
    "- See the face before the flight: live hubs anyone can open now, https://physio.drhonow.com (DR-HO'S), https://www.scalehealth.ca/sole (SOLE); also Calm Joints and Dima-lates (scalehealth.ca/calmjoints, /dima-lates-ajax-review).",
    "- Media kit, one link: https://birchreserve.net/media-kit",
    "",
    "ROUTING",
    `- Under $${SELF_SERVE_LIMIT_USD.toLocaleString("en-US")} (the $190 look, the $490 category placement, anything self-serve): walk them through buying on the site at https://birchreserve.net/buycalc, or the request form if they're not ready. Don't push a call for these.`,
    `- $${SELF_SERVE_LIMIT_USD.toLocaleString("en-US")}+ / premium / partnership / serious prospect: no calls. Point them to the request form (a bid or interest, no card) at https://birchreserve.net/buycalc#request or the media kit. The team replies in writing by email (randy@scalehealth.ca and randy@silverbirchgrowth.com are alerted).`,
    `- Contact: ${BIRCH_SALES_EMAIL}. Do not offer a phone call or a call-back.`,
  ].join("\n");
}
