/**
 * Chat Randy knowledge pointer.
 *
 * HARD: Same SoT as the phone voice closer. Do NOT fork a chat-only knowledge pack.
 * SoT (ops): /workspace/birch-live-ops/voice-closer/knowledge/
 * Runtime snapshot (api-server Autoscale): artifacts/api-server/src/knowledge/voice-closer/
 * Re-sync from SoT before ship — do not invent alternate talk-track in the snapshot.
 *
 * Files (paste / RAG order per SoT README.md):
 *   SYSTEM-PROMPT.md · BIRCH-OFFER.md · NEVER-SAY.md · HANDOFF-CHECKLIST.md
 *   CROSS-PORTFOLIO.md · SCALE.md · ALIGN.md · RDGDH-PORTFOLIO.md · TEAM-ACCESS.md
 *
 * This module only exports path constants + lightweight UI intent helpers.
 * It does not duplicate offer copy from the pack.
 */

/** Absolute ops SoT shared with phone closer. */
export const VOICE_CLOSER_KNOWLEDGE_SOT =
  "/workspace/birch-live-ops/voice-closer/knowledge/" as const;

/** Vendored runtime snapshot inside birch-reserve (Autoscale-readable). */
export const VOICE_CLOSER_KNOWLEDGE_VENDORED =
  "artifacts/api-server/src/knowledge/voice-closer/" as const;

/** Relative map for agent/RAG wiring (same pack, no fork). */
export const VOICE_CLOSER_KNOWLEDGE_FILES = [
  "SYSTEM-PROMPT.md",
  "BIRCH-OFFER.md",
  "NEVER-SAY.md",
  "HANDOFF-CHECKLIST.md",
  "CROSS-PORTFOLIO.md",
  "SCALE.md",
  "ALIGN.md",
  "RDGDH-PORTFOLIO.md",
  "TEAM-ACCESS.md",
  "README.md",
] as const;

/** Public SKUs only — never hero $899 / reserve-899. */
export const PUBLIC_SKU_KEYS = ["hold-190", "reserve-490"] as const;

/** Checkout ON for hold-190 / reserve-490 — steer bots to birchreserve.net pay; never invent SKUs. */
export const CHECKOUT_LIVE = true;

/**
 * The ONE place the live/AI call number lives on the client. Set VITE_RANDY_TEL
 * (E.164, e.g. +14165550123) at build time to swap numbers.
 * Public CTA default is +16479316278 / +1 (647) 931-6278 (Toronto) on Randy clone voice.
 * Still honors VITE_RANDY_TEL override at build time.
 */
const RANDY_TEL_E164 = (() => {
  const raw = String(import.meta.env.VITE_RANDY_TEL ?? "").trim();
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  if (digits.length === 10) return `+1${digits}`;
  return "+16479316278";
})();
export const RANDY_TEL_HREF = `tel:${RANDY_TEL_E164}`;
/** Public tap-to-call. Label and href are the live Toronto line. */
export const TAP_TO_CALL_HREF = "tel:+16479316278" as const;
export const TAP_TO_CALL_LABEL = "Call (647) 931-6278" as const;
/** HARD 3:42pm ET: after qualifying, the next step is an AI call first. */
export const AI_CALL_LABEL = "Get a call from Randy's AI now" as const;
export const RANDY_TEL_DISPLAY = `+1 (${RANDY_TEL_E164.slice(2, 5)}) ${RANDY_TEL_E164.slice(5, 8)}-${RANDY_TEL_E164.slice(8)}`;

export type RandyChatMode = "chat" | "hear" | "call";

/**
 * HARD Randy 2026-09-24 3:31pm ET: birchreserve.net = BIRCH RESERVE ONLY.
 * Greeting + chips are Birch only. Scale / retail-hub / RDGDH knowledge is used
 * only when the visitor raises it mid-dialogue — never a portfolio menu here.
 */
export type DiscoveryChipId =
  | "how_seats"
  | "hold_190"
  | "live_hub"
  | "asking_now"
  | "talk_human";

/** Live proof of a Scale Health hub surface (public). */
export const LIVE_HUB_PROOF_URL = "https://physio.drhonow.com/dr-ho/portal" as const;
export const LIVE_HUB_PROOF_DISPLAY = "the live DR-HO clinic layer" as const;

/** Quiet display placement example (not hero; no reach claim). */
export const WEPRIZE_EXAMPLE_URL = "https://weprize.net" as const;

export const SMART_OPENER =
  "Hey! Birch Q&A Squirrel here. Want to see what a $490 category placement gets you across our clinic layer network?" as const;

/** Teaser bubble shown beside the full-body figure (closed state). */
export const TEASER_TEXT = "Got a brand to place? Ask me." as const;

export const SUGGESTION_CHIPS: ReadonlyArray<{
  id: DiscoveryChipId;
  label: string;
  /** What is sent to the model as the visitor turn (label stays in the bubble). */
  message: string;
}> = [
  {
    id: "how_seats",
    label: "How it works",
    message: "How does reserving display space with Birch Reserve work?",
  },
  {
    id: "hold_190",
    label: "Reserve space",
    message: "I want to reserve display space. How do I buy?",
  },
  {
    id: "live_hub",
    label: "See a live clinic layer",
    message: "Can I see a live clinic layer?",
  },
  {
    id: "asking_now",
    label: "What are brands asking?",
    message: "What are the most common questions people are asking right now?",
  },
  {
    id: "talk_human",
    label: "Buy ads now",
    message: "I want to buy ads now. How do I place a bid?",
  },
] as const;

const BUY_INTENT =
  /\b(buy|purchase|checkout|pay|card|hold\s*\$?190|reserve\s*\$?490|lock\s+(the\s+)?seat|get\s+(the\s+)?seat)\b/i;
const HUMAN_ASK =
  /\b(human|real\s+person|talk\s+to\s+(randy|someone|a\s+person|you)|call\s+me|phone|speak\s+to|live\s+agent)\b/i;

export function detectsBuyIntent(text: string): boolean {
  return BUY_INTENT.test(text);
}

export function detectsHumanAsk(text: string): boolean {
  return HUMAN_ASK.test(text);
}

/** After 2–3 discovery turns, or buy/human intent → surface tel; Cal only once qualified. */
export function shouldOfferLiveHandoff(opts: {
  discoveryTurns: number;
  lastUserText: string;
  chipId?: DiscoveryChipId;
}): boolean {
  if (opts.chipId === "talk_human") return true;
  if (detectsBuyIntent(opts.lastUserText) || detectsHumanAsk(opts.lastUserText)) {
    return true;
  }
  return opts.discoveryTurns >= 2;
}

/**
 * Book a call qualifying questions (HARD 2026-09-24 3:42pm ET). Book a call opens the chat
 * and asks these first; next step is the AI call (tel) or a callback intake.
 * HARD 5:28pm: no calendar CTA in the UI; the team calls back from the intake.
 */
export type QualifyKey = "company" | "category" | "timing";

export const QUALIFY_QUESTIONS: ReadonlyArray<{ key: QualifyKey; prompt: string }> = [
  {
    key: "company",
    prompt:
      "Happy to get you set up to buy. Three quick questions so I match you right. First, what's your brand or company?",
  },
  {
    key: "category",
    prompt: "Thanks. What do you sell, and who do you want to reach?",
  },
  {
    key: "timing",
    prompt:
      "Last one: what's your timing, and a rough budget range? (For reference, reserving is $490 and a 7-day look is $190; premium slots are $25,000 to $1.5M USD, inquire only.)",
  },
] as const;

export function qualifyDoneMessage(company?: string): string {
  const who = company?.trim() ? `Perfect, ${company.trim()}.` : "Perfect.";
  return `${who} Fastest next step: lock in a slot before the minimum goes up at https://birchreserve.net/buy?plan=reserve-490 ($490 CAD / $344 USD, 100% media credit until the IO) or take the $190 CAD ($133 USD) 7-day look at https://birchreserve.net/buy?plan=hold-190.`;
}

export const TALK_HUMAN_REPLY =
  "Easiest is to buy ads now: lock in a slot before the minimum goes up with a $490 CAD ($344 USD) category placement at https://birchreserve.net/buy?plan=reserve-490 or take the $190 CAD ($133 USD) 7-day look at https://birchreserve.net/buy?plan=hold-190. For agency blocks, use https://birchreserve.net/intake." as const;
