/**
 * Deterministic Birch FAQ answers for the site chat when the LLM provider is
 * down (Randy Nov 13 2026: chat must always answer). Same facts as
 * birchCanonicalFacts(); no model call, no invented numbers.
 */
import { BIRCH_SALES_EMAIL } from "./birchFacts";
import { ladderLine, liveLine, activatingLine, ladderMarkdown, MORE_LAUNCHING } from "./hubLadder";

type Msg = { role: "user" | "assistant"; content: string };
export type FaqResult = { text: string; callback: Record<string, string> | null; intent: string };

const BUY = "https://birchreserve.net/buy";
const LOOK = "https://birchreserve.net/buy?plan=hold-190";
const RESERVE = "https://birchreserve.net/buy?plan=reserve-490";
const REQ = "https://birchreserve.net/intake";
const KIT = "https://birchreserve.net/media-kit";
const INTAKE = "https://birchreserve.net/intake";
const ADDRESS = "Unit 777, 2255B Queen St E, Toronto ON M4E 1G3";

const PHONE_RE = /(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const BIG_RE = /premium|exclusiv|\$?\s?\d{2,3}\s?k\b|\$\s?\d{2,3},\d{3}|10,?000|25,?000|50,?000|partnership|national|enterprise|call ?back|call me|talk to (a )?(person|human|someone|randy)|speak (to|with)/i;

function field(text: string, re: RegExp): string {
  const m = text.match(re);
  return (m?.[1] ?? "").trim().replace(/[.,;]+$/, "");
}

export function parseCallbackDetails(text: string): Record<string, string> {
  const phone = text.match(PHONE_RE)?.[0] ?? "";
  const email = text.match(EMAIL_RE)?.[0] ?? "";
  let name = field(text, /(?:my name is|name is|name:|i'm|i am|this is)\s+([A-Z][\w'.-]*(?:\s+[A-Z][\w'.-]*){0,3})/i);
  if (!name) {
    const first = text.split(/[,\n]/)[0]?.replace(/^(sure|yes|ok(ay)?|yeah)[.!,]?\s*/i, "").trim() ?? "";
    if (first && first.length <= 40 && !PHONE_RE.test(first) && !EMAIL_RE.test(first)) name = first;
  }
  const company = field(text, /(?:company|brand|from|at|with)\s*(?:is|:)?\s+([^,\n]+?)(?=,|\n|$| phone| email)/i);
  const best_time = field(text, /(?:best time(?: to call)?|call me|reach me)\s*(?:is|:)?\s*([^,\n]+)/i);
  return Object.fromEntries(Object.entries({ name, company, phone, email, best_time }).filter(([, v]) => v));
}

export function birchFaqAnswer(messages: Msg[]): FaqResult {
  const lastUser = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
  const t = lastUser.toLowerCase();
  const history = messages.map((m) => m.content).join("\n");
  const inCallbackFlow = BIG_RE.test(history) && /name, company, phone|best time to call/i.test(messages.filter((m) => m.role === "assistant").map((m) => m.content).join("\n"));

  if ((PHONE_RE.test(lastUser) || EMAIL_RE.test(lastUser)) && (inCallbackFlow || BIG_RE.test(history))) {
    const c = parseCallbackDetails(lastUser);
    const interest = field(history, /(premium[^.\n]{0,80}|exclusive[^.\n]{0,80}|partnership[^.\n]{0,80})/i);
    const budget = field(history, /(\$\s?\d[\d,.]*\s?k?\b|\b\d{2,3}\s?k\b)/i);
    const callback = { ...c, ...(interest ? { interest } : {}), ...(budget ? { budget } : {}) };
    return {
      intent: "callback_submit",
      callback,
      text: `Thanks${c.name ? `, ${c.name.split(" ")[0]}` : ""}. I've sent your request to the Birch team. They'll reply by email at ${c.email || c.phone}.`,
    };
  }
  if (/get(ting)? started|onboard|how do i (start|sign up|begin|join|apply)|where do i (start|sign up)|what do i do/.test(t)) {
    return { intent: "start", callback: null, text: `Here's the path for a brand:\n1. Get the free Monetization Kit (website and email, no card): ${INTAKE}\n2. Pick your channels: branded clinic layers, the private retail network across Canada and the USA, or Calm Joints with the Street Team\n3. Start small: the $190 CAD 7-day look ($133 USD for US buyers) at ${LOOK}, or lock in a slot before the minimum goes up with the $490 CAD category placement ($344 USD for US buyers) at ${RESERVE}\n4. Scale up with an agency block starting at $25,000 CAD minimum (8 weeks), quoted on an insertion order via ${INTAKE}\nNothing runs until you approve an insertion order.` };
  }
  if (/\buber\b|\bgig\b|on-?demand|taskrabbit|freelanc/.test(t)) {
    return { intent: "positioning", callback: null, text: `No. Scale Health is a distribution platform that started in Recovery, where it is vertically integrated, and it is growing into more health and wellness categories. It is never gig, Uber-type or on-demand. Start with the free kit at ${INTAKE}.` };
  }
  if (/which clients|your clients|client list|who do you work with|case stud|testimonial|\balign\b|\balset\b|clairvoyant|medvibe|\bcim\b|pier\s?39|investor/.test(t)) {
    return { intent: "confidential", callback: null, text: `We keep client and partner details confidential, so I can't share or confirm names. What I can share: ${liveLine()} Use the intake form at ${REQ}.` };
  }
  if (/address|mailing|office|located|where are you/.test(t)) {
    return { intent: "address", callback: null, text: `Birch Reserve is operated by Silver Birch Growth Inc. at ${ADDRESS}. You can reach the team at ${BIRCH_SALES_EMAIL} or start at ${BUY}.` };
  }
  if (/\bcad\b|canadian|canada|currency|us dollars|\busd\b|exchange rate/.test(t)) {
    return { intent: "currency", callback: null, text: `Yes. Canada and non-US buyers pay in CAD ($190 CAD for the 7-day look and $490 CAD for the category placement); US buyers pay in USD ($133 USD / $344 USD). The currency shown at checkout is the currency charged. Start at ${BUY}, or send a question at ${REQ}.` };
  }
  if (/anyone else|who else|other brands?|competitor|already (in|taken|booked)|someone else/.test(t)) {
    return { intent: "competition", callback: null, text: `We don't share who has reserved or how much space is taken. The $490 CAD category placement ($344 USD for US buyers) is shared by more than one brand and locks in a slot before the minimum goes up; bigger agency blocks start at $25,000 CAD minimum and premium slots run $25,000 to $1.5M USD (inquire only). Placements are curated clinic layer by clinic layer: ${RESERVE}` };
  }
  if (/\b(how (long|soon|quickly|fast)|when)\b.*\b(live|run|running|start|launch|show|showing|appear|up)\b|\b(go|goes|going) live\b|turnaround|lead time/.test(t)) {
    return { intent: "timing", callback: null, text: `There's no fixed go-live time. After checkout a person reviews your ad, and we reply within 1 business day with the insertion order naming the clinic layer, placement and launch date. Your ad runs from that launch date once you approve the IO; nothing runs before that. The quickest first step is the $190 CAD 7-day look ($133 USD for US buyers): ${LOOK}` };
  }
  if (/how (does|do|would) (it|this|birch|the reserve)( \w+)? work|how it works|what happens (after|next|when)|the process/.test(t)) {
    return { intent: "how", callback: null, text: `Three steps: pick the $490 CAD category placement ($344 USD for US buyers) to lock in a slot before the minimum goes up, or take the $190 CAD 7-day look ($133 USD for US buyers) first; pay by card on Stripe checkout with no login; then approve the insertion order that names the clinic layer and placement. After you pay you get a receipt, send your ad (specs at https://birchreserve.net/ads/specs), and a person reviews it. Nothing runs before you approve the IO, and the full amount is media credit. Start at ${BUY}` };
  }
  if (/audience|who (will |would )?(see|sees)|who are (the )?members|demographic|who do (you|i) reach|who('s| is) the (audience|customer)/.test(t)) {
    return { intent: "audience", callback: null, text: `Members of private, members-only health and wellness clinic layers, reached right after they book or buy and when they log back in. ${ladderLine()} You can open a live clinic layer now at https://physio.drhonow.com (DR-HO'S physio), https://www.scalehealth.ca/sole (SOLE), or https://www.scalehealth.ca/calmjoints (Calm Joints), or start at ${BUY}.` };
  }
  if (/exclusiv|one brand/.test(t) && /490|seat|slot/.test(t) && !/premium|\d{2,3}\s?k\b/.test(t)) {
    return { intent: "exclusive", callback: null, text: `The $490 CAD category placement ($344 USD for US buyers) is shared by more than one brand and locks in a slot before the minimum goes up. It buys a share of display space across the clinic layer network, curated as clinic layers launch. Bigger agency blocks start at $25,000 CAD minimum and premium slots run $25,000 to $1.5M USD, quoted on an insertion order.` };
  }
  if (BIG_RE.test(t)) {
    return {
      intent: "premium",
      callback: null,
      text: `Agency blocks start at $25,000 CAD minimum (8 weeks), with $50,000 CAD committed (12 weeks) and $100,000+ multi-brand or annual blocks, and premium slots run $25,000 to $1.5M USD (inquire only, set on an insertion order). Send your request at ${REQ} and we reply by email within 1 business day.`,
    };
  }
  if (/guarantee|ctr|click|impression|reach|results|roi/.test(t)) {
    return { intent: "guarantee", callback: null, text: `No. We don't guarantee impressions, clicks, reach or a CTR. Any impression figure we show is a modelled estimate (about $8 to $12 CPM). Reporting is aggregate only: UTM links and promo codes per clinic layer and surface. All spend is media credit until the insertion order names the clinic layer and surface.` };
  }
  if (/agenc|commission|cut|kickback|referral fee/.test(t)) {
    return { intent: "agency", callback: null, text: `Agency blocks start at $25,000 CAD minimum (8 weeks), with $50,000 CAD committed (12 weeks) and $100,000+ multi-brand or annual blocks. Agencies earn the standard 15% agency commission off the gross rate card, included in the total and earned on delivered spend only. You set your own resale price and handle your own client disclosure. Direct buyers pay the rate card. We do not undercut an agency's client. Details at https://birchreserve.net/agencies or start self-serve at ${BUY}.` };
  }
  if (/exclusiv|one brand|competitor|lock (the|my) category/.test(t)) {
    return { intent: "exclusive", callback: null, text: `The $490 CAD category placement ($344 USD for US buyers) is shared by more than one brand and locks in a slot before the minimum goes up. It buys a share of display space across the clinic layer network, curated as clinic layers launch. Bigger agency blocks start at $25,000 CAD minimum and premium slots run $25,000 to $1.5M USD, quoted on an insertion order.` };
  }
  if (/refund|cancel|money back|terms/.test(t)) {
    return { intent: "refund", callback: null, text: `The $490 CAD category placement ($344 USD for US buyers) is 100% media credit until the insertion order. It's fully refundable until 14 days before the launch date on the IO, then usable for 12 months. If no approved surface is named within 60 days, it's a cash refund. The $190 CAD ($133 USD) 7-day look converts in full to the category placement within 7 days, otherwise it's refunded. Terms: https://birchreserve.net/terms` };
  }
  if (/buy|checkout|purchase|sign up|get started|how do i|pay|490|190|seat|look|book/.test(t)) {
    return { intent: "buy", callback: null, text: `Here's how: open ${BUY}, pick the $490 CAD category placement (${RESERVE}) to lock in a slot before the minimum goes up, or the $190 CAD 7-day look (${LOOK}), add your name, work email and website, pick where it shows, tick the terms box, then pay on the secure Stripe checkout. US buyers pay $133 / $344 USD. Not ready, or want an agency block? Use ${REQ}. No card needed.` };
  }
  if (/categor|open|available|left|inventory|spots|slots/.test(t)) {
    return { intent: "categories", callback: null, text: `You get a share of display space across our growing network of private, members-only health and wellness clinic layers, with more launching. Placements are curated by hand as each clinic layer launches. Lock in a slot at ${RESERVE}.` };
  }
  if (/proof|see|example|hub|where|show|who sees/.test(t)) {
    return { intent: "proof", callback: null, text: `See the face before the flight: live clinic layers anyone can open now are https://physio.drhonow.com (DR-HO'S physio), https://www.scalehealth.ca/sole (SOLE), and https://www.scalehealth.ca/calmjoints (Calm Joints). Ads sit on the thank-you page, the clinic layer home page, product and services pages, and the member dashboard. The media kit is ${KIT}.` };
  }
  if (/price|cost|how much|rate|pricing|budget|package/.test(t)) {
    return { intent: "price", callback: null, text: `Three ways in. The 7-day look is $190 CAD ($133 USD for US buyers), converting in full to the category placement within 7 days or refunded. A category placement is $490 CAD ($344 USD for US buyers), 100% media credit until the IO, locking in a slot before the minimum goes up. Agency blocks start at $25,000 CAD minimum (8 weeks) and premium slots run $25,000 to $1.5M USD, quoted on an IO via ${REQ}. Start self-serve at ${BUY}.` };
  }
  if (/phone|call|email|contact|reach/.test(t)) {
    return { intent: "contact", callback: null, text: `Email ${BIRCH_SALES_EMAIL}, or start self-serve at ${BUY}. For agency blocks or a custom quote, use ${REQ}.` };
  }
  return {
    intent: "general",
    callback: null,
    text: `Birch Reserve sells display space inside private, members-only health and wellness clinic layers, right after a member books or buys. Lock in a slot before the minimum goes up with the $490 CAD category placement (${RESERVE}) or take the $190 CAD 7-day look (${LOOK}); US buyers pay $344 / $133 USD. Not ready? Send a quick inquiry with no card at ${REQ}, or email ${BIRCH_SALES_EMAIL}.`,
  };
}
