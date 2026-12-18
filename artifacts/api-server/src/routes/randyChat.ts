/**
 * Chat Randy — xAI Grok wire (draft-safe with disabled / missing-key 503).
 *
 * Mirrors concierge.ts patterns (origin check, rate limit, short caps) but uses
 * xAI Chat Completions (https://api.x.ai/v1) instead of OpenAI.
 *
 * Model: GROK_MODEL env, default `grok-4.7` (xAI flagship, Nov 17 2026).
 * Override to `grok-4` when quality > latency.
 *
 * Auth: XAI_API_KEY (alias GROK_API_KEY). Never log or echo the key.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import express, { Router, type IRouter, type Request, type RequestHandler } from "express";
import { buildBirchChatSystemPrompt, findBannedContent, softenReply } from "../lib/birchChatPrompt";
import { siteCheckoutState } from "../lib/checkoutState";
import {
  ensureTranscriptSweepTimer,
  logIntakeForSession,
  maybeSweepTranscripts,
  sendTestTranscript,
  recordTranscript,
  sweepTranscripts,
  type ContactInfo,
  type QualifyAnswers,
} from "../lib/randyChatTranscripts";
import { captureChatLead } from "../lib/leadCapture";
import { hasValidQaHeader, isQaMarked } from "../lib/testTraffic";
import { FRIENDLY_429, LIMITS, limiter } from "../lib/rateLimit";
import { attributionFrom } from "../lib/publicGuards";
import { MIRROR_ORIGIN_HOSTS } from "../middlewares/mirrorHost";
import { birchFaqAnswer } from "../lib/birchFaq";
import { BRAND_NAMES, chatBrandFor, swapForBrand, type ChatBrand } from "../lib/chatOnboarding";
import { sendSalesAlert, alertSiteOf } from "../lib/salesAlert";
import { isTestIdentity } from "../lib/testTraffic";
import { chatTopic, coarseRegion, currentPulseThemes, recordPulse } from "../lib/activityPulse";

type ChatRole = "user" | "assistant";

type IncomingMessage = {
  role: ChatRole;
  content: string;
};

/**
 * Client ↔ server contract (keep in sync with clinichub-media randy-model-client.ts):
 *   POST /api/launch/randy-chat
 *     { messages: [{role:"user"|"assistant", content}], mode?: "chat"|"hear",
 *       chipId?: string, sessionId?: string, pagePath?: string }
 *   POST /api/launch/randy-chat/event
 *     { sessionId, type, messages?, qualify?, contact?, pagePath? }
 */
type RandyChatBody = {
  messages: IncomingMessage[];
  mode?: "chat" | "hear";
  chipId?: string;
  sessionId?: string;
  pagePath?: string;
  /** Widget skin: "scale" on the scalehealth.ca/intake mirror (chat name Scale Squirrel). Same module, swapped name and links. */
  skin?: ChatBrand;
  /** Visitor display currency (the page shows prices in it). */
  currency?: "usd" | "cad";
};

type RandyChatSuccess = {
  text: string;
  source: "grok" | "faq";
  offerHandoff?: boolean;
};

type DisabledReason = "disabled" | "missing_key" | "knowledge" | "provider_error";

type RandyChatDisabled = {
  error: string;
  disabled: true;
  source: "disabled";
  reason: DisabledReason;
};

const router: IRouter = Router();

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 20;
const EVENT_RATE_LIMIT_MAX = 60;
/** Grok can take 5–15s on long threads; client waits 25s. */
const PROVIDER_TIMEOUT_MS = 22_000;
/** Accept the whole thread (for transcripts); only the recent window goes to Grok. */
const MAX_INCOMING_MESSAGES = 80;
const MAX_CONTENT_CHARS = 1_500;
const MAX_RAW_CONTENT_CHARS = 8_000;
const MODEL_WINDOW_MESSAGES = 20;
const MODEL_WINDOW_CHARS = 9_000;
const XAI_BASE = "https://api.x.ai/v1";
/** Default model. GROK_MODEL still overrides this on the host. */
const DEFAULT_GROK_MODEL = "grok-4.7";
/**
 * Body limit for the chat routes. The widget may send the whole thread (up to 80
 * turns x 1,500 chars, ~125kb of JSON); the app-wide 32kb parser would 413 long
 * chats. Mounted in app.ts ahead of the global parser.
 */
export const RANDY_CHAT_BODY_LIMIT = "256kb";
/** Never hold a finished reply hostage to the transcript DB write. */
export const TRANSCRIPT_AWAIT_MS = 2_500;

/**
 * JSON parser for /api/launch/randy-chat*: bigger limit, and parse / size errors
 * come back as small JSON (never Express's HTML error page).
 */
export function randyChatJsonParser(): RequestHandler {
  const parse = express.json({ limit: RANDY_CHAT_BODY_LIMIT });
  return (req, res, next) => {
    parse(req, res, (err?: unknown) => {
      if (!err) return next();
      const status = (err as { status?: number }).status === 413 ? 413 : 400;
      res.status(status).json({ error: status === 413 ? "Thread too long." : "Invalid JSON." });
    });
  };
}

/** Resolve after `p` or `ms`, whichever is first (p keeps running; it never throws). */
async function settleWithin(p: Promise<unknown>, ms: number): Promise<void> {
  let t: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([p, new Promise<void>((resolve) => { t = setTimeout(resolve, ms); })]);
  if (t) clearTimeout(t);
}

const VALID_ROLES = new Set<string>(["user", "assistant", "system"]);
/** Birch Reserve site chips (HARD 2026-09-24 3:31pm ET: BR only, no portfolio menu). */
const VALID_CHIPS = new Set([
  "how_seats",
  "hold_190",
  "live_hub",
  "asking_now",
  "talk_human",
]);
/**
 * Pre-#11 chip ids. Accepted (and ignored) so a browser tab still running the
 * old bundle during a publish does not 400 and fall into a dead chat.
 */
const LEGACY_CHIPS = new Set([
  "birch_seat",
  "scale_providers",
  "align_care",
  "not_sure",
]);
const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
const PAGE_PATH_PATTERN = /^\/[A-Za-z0-9._~/?=&%-]{0,199}$/;

const LIVE_HUB_PROOF_URL = "https://physio.drhonow.com/dr-ho/portal";

/**
 * LEGACY (kept for the older rule tests): the site chat no longer sends this or the
 * vendored sales-brain pack. The live chat prompt is buildBirchChatSystemPrompt()
 * in ../lib/birchChatPrompt.ts (Randy, Nov 17 2026).
 *
 * Thin birchreserve.net wrapper. The brain (identity, qualify flow, routing, Scale
 * answers, NEVER-SAY) lives in src/knowledge/birch-chat.prompt.txt, vendored from
 * /workspace/sales-brain/dist. Only widget-specific rules live here.
 */
export const BIRCH_SITE_SCOPE_PROMPT = [
  "WIDGET RULES (birchreserve.net chat, Randy Nov 13 2026; these and the CANONICAL OFFER FACTS override anything older): You are the Birch Q&A Squirrel, the Birch Reserve site-chat guide (an AI guide, never Randy himself). Lead with Birch Reserve category seats; never open with a menu of brands.",
  `Live proof hubs: ${LIVE_HUB_PROOF_URL} (DR-HO'S physio), https://www.scalehealth.ca/sole (SOLE), and https://www.scalehealth.ca/calmjoints (Calm Joints) (share when they ask to see a live hub or who sees the ads).`,
  "Do not promote Randy's calendar; only if the visitor insists on a set time may you give https://cal.com/randy-gilling/30min.",
  "Answer the visitor's actual question first, in 2 to 5 short sentences, using only the CANONICAL OFFER FACTS for prices, terms, seats, categories and routing. Never pitch the portfolio or other companies unprompted.",
  "When the visitor raises Scale Health, clinics, providers, or care, answer properly from the brain and give the ONE routing URL that fits.",
  "Links: write each as a full https:// URL on its own line; the widget makes it clickable. At most one link per reply.",
  `Buying under $10,000 ($190 look, $490 seat): walk them to https://birchreserve.net/buy step by step (pick offer, category, brand and work email, tick terms, pay on Stripe). Checkout is live. Never claim a payment went through unless they say they paid. If they are not ready, offer the intake form https://birchreserve.net/intake.`,
  `$10,000+ / premium ($25,000 to $1.5M USD, inquire only) / agency blocks / partnership / serious prospects: point them to the intake form https://birchreserve.net/intake or the media kit; they get a written reply by email. HARD (Randy, Nov 23 2026): never offer, push or schedule a phone call, call-back, or talk with a person; never give a phone number; never mention a voice agent. Every next step is Buy ads now (https://birchreserve.net/buy), lock in a slot or take a 7-day look, or get the media kit. Do not emit [[CALLBACK]] lines.`,
  "Never promise per-seat impressions, CTR, or view guarantees (no reach or click promises either). Modelled numbers must be called modelled. Never use the words exclusive or exclusivity for any offer. Never quote category lists or seat counts.",
].join(" ");


/** 6:50pm: per-session 20 msgs/min and per-IP 60 per 10 min on the Grok route. */
const chatSessionLimiter = limiter(LIMITS.chatPerSession);
const chatIpLimiter = limiter(LIMITS.chatPerIp);

const requestBuckets = new Map<
  string,
  { count: number; windowStartedAt: number }
>();

function getXaiApiKey(): string | undefined {
  const key =
    process.env["XAI_API_KEY"]?.trim() ||
    process.env["GROK_API_KEY"]?.trim() ||
    "";
  return key || undefined;
}

function getGrokModel(): string {
  return process.env["GROK_MODEL"]?.trim() || DEFAULT_GROK_MODEL;
}

function isAiDisabled(): boolean {
  return process.env["RANDY_CHAT_AI_DISABLED"] === "true";
}

function allowedVercelHosts(env: NodeJS.ProcessEnv = process.env): Set<string> {
  const hosts = new Set<string>();
  for (const key of ["VERCEL_URL", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL", "PUBLIC_BASE_URL"]) {
    const raw = env[key]?.trim();
    if (!raw) continue;
    try {
      const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
      hosts.add(url.host);
    } catch {
      /* ignore */
    }
  }
  return hosts;
}

/**
 * Same-site check for the chat routes. Nov 20 2026: the scalehealth.ca/intake mirror (#170) sends Origin
 * https://www.scalehealth.ca while the proxied Host is birchreserve.net, so mirror visitors got 403 "Origin not
 * allowed." and the widget showed "Sorry, I couldn't get a reply just now". Mirror and Vercel hosts are allowed explicitly.
 */
export function requestIsAllowed(req: Pick<Request, "get">): boolean {
  const origin = req.get("origin");
  if (!origin) return true;

  try {
    const originHost = new URL(origin).host;
    const requestHost = req.get("host");
    const forwardedHost = req.get("x-forwarded-host")?.split(",")[0]?.trim();
    return (
      originHost === requestHost ||
      (Boolean(forwardedHost) && originHost === forwardedHost) ||
      originHost === "birchreserve.net" ||
      originHost === "www.birchreserve.net" ||
      MIRROR_ORIGIN_HOSTS.has(originHost) ||
      allowedVercelHosts().has(originHost)
    );
  } catch {
    return false;
  }
}

function isRateLimited(key: string, max = RATE_LIMIT_MAX): boolean {
  const now = Date.now();
  const current = requestBuckets.get(key);

  if (!current || now - current.windowStartedAt >= RATE_LIMIT_WINDOW_MS) {
    requestBuckets.set(key, { count: 1, windowStartedAt: now });
    return false;
  }

  current.count += 1;
  return current.count > max;
}

type ParseOk<T> = { ok: true; body: T };
type ParseErr = { ok: false; error: string };

const WHO_ASK =
  /\b(who (are|r) (you|u)|who('s| is) this|who am i (talking|speaking|chatting)( to| with)?|what('s| is) your name|your name|introduce yourself|are (you|u) (a |an )?(ai|bot|robot|human|real|person)|is this (a |an )?(bot|ai|robot|real person|human))\b/i;
const LINK_ASK = /\b(link|url|website|site|page|send( me)?|where can i|show me|see (it|a|the|an)|kit|portal|calendar|book)\b/i;
const REINTRO = /^\s*(hi|hey|hello)?[,!.\s]*(?:i'?\s*a?m (?:randy(?: gilling)?(?: from (?:birch reserve|scale health))?|the (?:birch q&a|scale) squirrel(?: from (?:birch reserve|scale health))?)|(?:the )?(?:birch q&a|scale) squirrel here)[.!,:;]?\s*/i;
/** If the model slips back into the old phone persona, rename it to the squirrel. */
function squirrelIdentity(text: string, brand: ChatBrand = "birch"): string {
  const n = BRAND_NAMES[brand];
  return text
    .replace(/\b(?:I'm|I am|I’m) Randy(?: Gilling)?(?: from (?:Birch Reserve|Scale Health))?\b/g, `I'm the ${n.squirrel}`)
    .replace(/\ban AI version of Randy(?: from (?:Birch Reserve|Scale Health|the brand|that brand))?\b/gi, `an AI guide for ${n.site}`);
}

/**
 * Safety net on every Grok reply: no em/en dashes, and never a leading
 * "I'm the Birch Q&A Squirrel." intro unless the visitor's last message asks
 * who he is or whether he's a bot (5:18pm rule; the widget opener already says hi).
 */
export function polishReply(text: string, history: ReadonlyArray<{ role: string; content: string }>, brand: ChatBrand = "birch"): string {
  let out = text
    .replace(/\s+[\u2014\u2013]\s+/g, ", ")
    .replace(/[\u2014\u2013](?=\s*$)/gm, ".")
    .replace(/[\u2014\u2013]/g, ", ")
    // Standing rule: naked plain-text URLs only (strip markdown link wrappers).
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, label: string, url: string) =>
      /^https?:\/\//i.test(label.trim()) ? url : `${label.trim()}: ${url}`,
    );
  out = squirrelIdentity(out, brand);
  const lastUser = [...history].reverse().find((m) => m.role === "user")?.content ?? "";
  if (!WHO_ASK.test(lastUser)) {
    const stripped = out.replace(REINTRO, "");
    if (stripped.trim()) out = stripped.charAt(0).toUpperCase() + stripped.slice(1);
  }
  // Link spam guard: drop a trailing bare URL line if Randy linked in either of his
  // last two replies, unless the visitor asked for a link.
  const recentAssistant = history.filter((m) => m.role === "assistant").slice(-2);
  const linkedRecently = recentAssistant.some((m) => /https?:\/\//i.test(m.content));
  if (linkedRecently && !LINK_ASK.test(lastUser)) {
    const withoutTail = out.replace(/\n+\s*https?:\/\/\S+\s*$/i, "");
    if (withoutTail.trim()) out = withoutTail;
  }
  return out.trim();
}

function clip(text: string): string {
  return text.length > MAX_CONTENT_CHARS ? `${text.slice(0, MAX_CONTENT_CHARS - 1)}…` : text;
}

/**
 * Parse a thread. Long assistant replies and long threads are clipped/trimmed,
 * never rejected: before this, one >1200-char Grok reply or a 13th turn made
 * every later request 400 and the widget silently fell back to canned replies.
 * Client-sent "system" messages are dropped (no prompt injection via role).
 */
export function parseMessages(raw: unknown, required: boolean): ParseOk<IncomingMessage[]> | ParseErr {
  if (raw === undefined && !required) return { ok: true, body: [] };
  if (!Array.isArray(raw) || (required && raw.length === 0)) {
    return { ok: false, error: "messages required." };
  }
  const items = raw.length > MAX_INCOMING_MESSAGES ? raw.slice(-MAX_INCOMING_MESSAGES) : raw;
  const messages: IncomingMessage[] = [];
  for (const item of items) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { ok: false, error: "Invalid message." };
    }
    const m = item as Record<string, unknown>;
    if (typeof m.role !== "string" || !VALID_ROLES.has(m.role)) {
      return { ok: false, error: "Invalid role." };
    }
    if (typeof m.content !== "string") {
      return { ok: false, error: "Invalid content." };
    }
    const trimmed = m.content.trim();
    if (trimmed.length > MAX_RAW_CONTENT_CHARS) {
      return { ok: false, error: "Message length out of bounds." };
    }
    if (!trimmed || m.role === "system") continue;
    messages.push({ role: m.role as ChatRole, content: clip(trimmed) });
  }
  if (required && !messages.some((m) => m.role === "user")) {
    return { ok: false, error: "messages required." };
  }
  return { ok: true, body: messages };
}

/** Most recent turns that fit the model window (always ends with the latest turn). */
export function modelWindow(messages: IncomingMessage[]): IncomingMessage[] {
  const out: IncomingMessage[] = [];
  let total = 0;
  for (let i = messages.length - 1; i >= 0 && out.length < MODEL_WINDOW_MESSAGES; i -= 1) {
    const m = messages[i]!;
    if (total + m.content.length > MODEL_WINDOW_CHARS && out.length > 0) break;
    total += m.content.length;
    out.unshift(m);
  }
  // Chat APIs expect the first non-system turn to be a user turn or the opener; fine either way.
  return out;
}

function parseOptionalSessionId(v: unknown): ParseOk<string | undefined> | ParseErr {
  if (v === undefined) return { ok: true, body: undefined };
  if (typeof v !== "string" || !SESSION_ID_PATTERN.test(v)) return { ok: false, error: "Invalid sessionId." };
  return { ok: true, body: v };
}

function parseOptionalPagePath(v: unknown): ParseOk<string | undefined> | ParseErr {
  if (v === undefined) return { ok: true, body: undefined };
  if (typeof v !== "string" || !PAGE_PATH_PATTERN.test(v)) return { ok: false, error: "Invalid pagePath." };
  return { ok: true, body: v };
}

export function parseBody(raw: unknown): ParseOk<RandyChatBody> | ParseErr {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Invalid body." };
  }

  const obj = raw as Record<string, unknown>;
  const allowedKeys = new Set(["messages", "mode", "chipId", "sessionId", "pagePath", "skin", "currency"]);
  for (const key of Object.keys(obj)) {
    if (!allowedKeys.has(key)) {
      return { ok: false, error: "Unknown field." };
    }
  }

  const parsedMessages = parseMessages(obj.messages, true);
  if (!parsedMessages.ok) return parsedMessages;

  let mode: "chat" | "hear" | undefined;
  if (obj.mode !== undefined) {
    if (obj.mode !== "chat" && obj.mode !== "hear") {
      return { ok: false, error: "Invalid mode." };
    }
    mode = obj.mode;
  }

  let chipId: string | undefined;
  if (obj.chipId !== undefined) {
    if (typeof obj.chipId !== "string" || !(VALID_CHIPS.has(obj.chipId) || LEGACY_CHIPS.has(obj.chipId))) {
      return { ok: false, error: "Invalid chipId." };
    }
    // Legacy chips are accepted but carry no intent note.
    chipId = VALID_CHIPS.has(obj.chipId) ? obj.chipId : undefined;
  }

  const sessionId = parseOptionalSessionId(obj.sessionId);
  if (!sessionId.ok) return sessionId;
  const pagePath = parseOptionalPagePath(obj.pagePath);
  if (!pagePath.ok) return pagePath;
  if (obj.skin !== undefined && obj.skin !== "birch" && obj.skin !== "scale") return { ok: false, error: "Invalid skin." };
  const skin = obj.skin as ChatBrand | undefined;
  if (obj.currency !== undefined && obj.currency !== "usd" && obj.currency !== "cad") return { ok: false, error: "Invalid currency." };
  const currency = obj.currency as "usd" | "cad" | undefined;

  return {
    ok: true,
    body: {
      ...(skin ? { skin } : {}),
      ...(currency ? { currency } : {}),
      messages: parsedMessages.body,
      ...(mode ? { mode } : {}),
      ...(chipId ? { chipId } : {}),
      ...(sessionId.body ? { sessionId: sessionId.body } : {}),
      ...(pagePath.body ? { pagePath: pagePath.body } : {}),
    },
  };
}

const EVENT_TYPES = new Set(["tel_click", "callback_request", "cal_shown", "qualified", "close", "activity"]);
const QUALIFY_KEYS = ["company", "category", "reach", "timing", "need", "size"] as const;
const EMAIL_PATTERN = /^[^\s@]{1,64}@[^\s@]{1,190}\.[A-Za-z]{2,24}$/;

export type RandyChatEventBody = {
  sessionId: string;
  type: string;
  messages: IncomingMessage[];
  qualify?: QualifyAnswers;
  contact?: ContactInfo;
  pagePath?: string;
};

export function parseEventBody(raw: unknown): ParseOk<RandyChatEventBody> | ParseErr {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "Invalid body." };
  const obj = raw as Record<string, unknown>;
  const allowed = new Set(["sessionId", "type", "messages", "qualify", "contact", "pagePath"]);
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) return { ok: false, error: "Unknown field." };
  }
  if (typeof obj.sessionId !== "string" || !SESSION_ID_PATTERN.test(obj.sessionId)) {
    return { ok: false, error: "Invalid sessionId." };
  }
  if (typeof obj.type !== "string" || !EVENT_TYPES.has(obj.type)) return { ok: false, error: "Invalid type." };
  const messages = parseMessages(obj.messages, false);
  if (!messages.ok) return messages;

  let qualify: QualifyAnswers | undefined;
  if (obj.qualify !== undefined) {
    if (!obj.qualify || typeof obj.qualify !== "object" || Array.isArray(obj.qualify)) {
      return { ok: false, error: "Invalid qualify." };
    }
    qualify = {};
    for (const [k, v] of Object.entries(obj.qualify as Record<string, unknown>)) {
      if (!(QUALIFY_KEYS as readonly string[]).includes(k)) return { ok: false, error: "Invalid qualify." };
      if (typeof v !== "string" || v.length > 300) return { ok: false, error: "Invalid qualify." };
      qualify[k as (typeof QUALIFY_KEYS)[number]] = v.trim();
    }
  }

  let contact: ContactInfo | undefined;
  if (obj.contact !== undefined) {
    if (!obj.contact || typeof obj.contact !== "object" || Array.isArray(obj.contact)) {
      return { ok: false, error: "Invalid contact." };
    }
    const c = obj.contact as Record<string, unknown>;
    for (const k of Object.keys(c)) {
      if (!["phone", "email", "name", "role"].includes(k)) return { ok: false, error: "Invalid contact." };
    }
    contact = {};
    if (c.phone !== undefined) {
      const digits = typeof c.phone === "string" ? c.phone.replace(/\D/g, "") : "";
      if (typeof c.phone !== "string" || c.phone.length > 32 || digits.length < 10 || digits.length > 15) {
        return { ok: false, error: "Invalid phone." };
      }
      contact.phone = c.phone.trim();
    }
    if (c.email !== undefined) {
      if (typeof c.email !== "string" || !EMAIL_PATTERN.test(c.email.trim())) return { ok: false, error: "Invalid email." };
      contact.email = c.email.trim();
    }
    if (c.name !== undefined) {
      if (typeof c.name !== "string" || c.name.length > 80) return { ok: false, error: "Invalid name." };
      contact.name = c.name.trim();
    }
    if (c.role !== undefined) {
      if (typeof c.role !== "string" || c.role.length > 80) return { ok: false, error: "Invalid role." };
      contact.role = c.role.trim();
    }
  }
  if (obj.type === "callback_request" && !contact?.phone) {
    return { ok: false, error: "Phone required for a callback." };
  }
  const pagePath = parseOptionalPagePath(obj.pagePath);
  if (!pagePath.ok) return pagePath;

  return {
    ok: true,
    body: {
      sessionId: obj.sessionId,
      type: obj.type,
      messages: messages.body,
      ...(qualify ? { qualify } : {}),
      ...(contact ? { contact } : {}),
      ...(pagePath.body ? { pagePath: pagePath.body } : {}),
    },
  };
}

const BUY_OR_HUMAN =
  /\b(buy|purchase|checkout|pay|card|hold\s*\$?190|reserve\s*\$?490|human|call\s+me|phone|talk\s+to)\b/i;

function inferOfferHandoff(body: RandyChatBody): boolean {
  if (body.chipId === "talk_human") return true;
  const lastUser = [...body.messages].reverse().find((m) => m.role === "user");
  if (lastUser && BUY_OR_HUMAN.test(lastUser.content)) return true;
  const userTurns = body.messages.filter((m) => m.role === "user").length;
  return userTurns >= 2;
}

/** Sampling for the sales concierge: steady facts, natural tone, short replies. */
export const GROK_TEMPERATURE = 0.4;
/** Reasoning models spend part of this on thinking; the prompt keeps replies to 2-4 sentences. */
export const GROK_MAX_TOKENS = 1_500;

/** Exactly what goes to xAI for one turn (exported for tests; no network). */
export function buildGrokRequest(body: RandyChatBody, model = getGrokModel(), pulseThemes?: string[], brand: ChatBrand = chatBrandFor(body.skin, null)) {
  const systemPrompt = buildBirchChatSystemPrompt({
    brand,
    mode: body.mode,
    chipId: body.chipId,
    pagePath: body.pagePath,
    checkout: siteCheckoutState(),
    pulseThemes,
    currency: body.currency,
  });
  return {
    model,
    max_tokens: GROK_MAX_TOKENS,
    temperature: GROK_TEMPERATURE,
    ...(model.startsWith("grok-3-mini") ? { reasoning_effort: "low" } : {}),
    messages: [
      { role: "system", content: systemPrompt },
      // Full recent thread (both sides) so the model keeps context across turns.
      ...modelWindow(body.messages).map((m) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: m.content,
      })),
    ],
  };
}

const PULSE_THEMES_TIMEOUT_MS = 500;
const RETRYABLE_XAI_STATUSES = new Set([429, 502, 503, 504]);

async function callGrok(body: RandyChatBody, apiKey: string, brand: ChatBrand): Promise<string> {
  // Bound DB-backed pulse lookup tightly so a slow or failing Postgres never steals budget from xAI.
  const themes = await Promise.race([
    currentPulseThemes().catch(() => [] as string[]),
    new Promise<string[]>((resolve) => setTimeout(() => resolve([]), PULSE_THEMES_TIMEOUT_MS).unref?.()),
  ]);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);

  try {
    const send = (model: string) =>
      fetch(`${XAI_BASE}/chat/completions`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(buildGrokRequest(body, model, themes, brand)),
        signal: controller.signal,
      });

    let activeModel = getGrokModel();
    let response = await send(activeModel);

    // If GROK_MODEL is pinned to a deprecated or unknown model, fall back once to DEFAULT_GROK_MODEL.
    if (
      (response.status === 400 || response.status === 404) &&
      activeModel !== DEFAULT_GROK_MODEL
    ) {
      console.warn(
        `[randy-chat] configured GROK_MODEL "${activeModel}" rejected (${response.status}); retrying with ${DEFAULT_GROK_MODEL}`,
      );
      activeModel = DEFAULT_GROK_MODEL;
      response = await send(activeModel);
    }

    // Transient provider throttling or 5xx: one quiet retry keeps the live answer instead of falling back to FAQ.
    if (RETRYABLE_XAI_STATUSES.has(response.status)) {
      await new Promise((r) => setTimeout(r, response.status === 429 ? 1200 : 600));
      response = await send(activeModel);
    }

    if (!response.ok) {
      // Do not include response body in thrown message if it might echo auth errors with tokens.
      throw new Error(`xAI HTTP ${response.status}`);
    }

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string | null } }>;
    };
    const text = payload.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new Error("xAI returned empty content.");
    }
    return text;
  } finally {
    clearTimeout(timeout);
  }
}

/** Pull the hidden [[CALLBACK]]{json} line the model adds once a call-back is confirmed. */
export function extractCallbackMarker(raw: string): { text: string; callback: Record<string, string> | null } {
  const m = raw.match(/\[\[CALLBACK\]\]\s*(\{[^\n]*\})/);
  if (!m) return { text: raw.replace(/\[\[CALLBACK\]\][^\n]*/g, "").trim(), callback: null };
  let callback: Record<string, string> | null = null;
  try {
    const o = JSON.parse(m[1]!) as Record<string, unknown>;
    callback = Object.fromEntries(Object.entries(o).slice(0, 12).map(([k, v]) => [k.slice(0, 40), String(v ?? "").slice(0, 500)]));
  } catch {
    callback = null;
  }
  const text = raw.replace(m[0], "").replace(/\[\[CALLBACK\]\][^\n]*/g, "").trim();
  if (callback && !callback.phone && !callback.email) callback = null;
  return { text, callback };
}

async function sendChatCallbackAlert(c: Record<string, string>, body: RandyChatBody, qa: boolean, req: { get: (n: string) => string | undefined }) {
  const label = c.company || c.name || c.email || c.phone || "visitor";
  const isTest = qa || /\bTEST\b/.test(`${c.name ?? ""} ${c.company ?? ""}`) || isTestIdentity({ email: c.email, name: c.name });
  const transcript = body.messages.slice(-8).map((m) => `${m.role === "assistant" ? "Bot" : "Visitor"}: ${m.content}`).join("\n");
  return sendSalesAlert({
    via: alertSiteOf(req, { skin: body.skin }),
    event: "inquiry",
    title: `CALL-BACK: ${label} (site chat)${c.budget ? ` · ${c.budget}` : ""}`,
    rows: [
      ["Name", c.name],
      ["Company", c.company],
      ["Phone", c.phone],
      ["Email", c.email],
      ["Best time", c.best_time],
      ["Interest", c.interest],
      ["Budget", c.budget],
      ["Channel", "site chat"],
      ["Page", body.pagePath],
      ["Recent chat", transcript.slice(0, 1800)],
    ],
    replyTo: c.email,
    isTest,
  });
}

function disabledPayload(reason: DisabledReason, error: string): RandyChatDisabled {
  return { error, disabled: true, source: "disabled", reason };
}

router.post("/launch/randy-chat", async (req, res): Promise<void> => {
  if (!requestIsAllowed(req)) {
    res.status(403).json({ error: "Origin not allowed." });
    return;
  }

  const parsed = parseBody(req.body);
  if (!parsed.ok) {
    req.log?.warn({ error: parsed.error }, "Randy chat request rejected");
    res.status(400).json({ error: parsed.error });
    return;
  }
  const body = parsed.body;
  // X-Birch-QA → the session is stored as is_test (never emailed / pushed).
  const qa = hasValidQaHeader(req);
  // QA-marked (secret header or BirchQA/1 UA): never writes the pulse, transcripts, leads or alerts. Rate limits still apply to the UA token.
  const qaMarked = isQaMarked(req);
  const testFlag = qa ? { isTest: true } : {};

  if (!qa) {
    const ipHit = chatIpLimiter.hit(req.ip || "unknown");
    const sessionHit = body.sessionId ? chatSessionLimiter.hit(body.sessionId) : { limited: false, retryAfterSec: 0 };
    if (ipHit.limited || sessionHit.limited) {
      res.setHeader("Retry-After", String(Math.max(ipHit.retryAfterSec, sessionHit.retryAfterSec)));
      res.status(429).json({ error: FRIENDLY_429, rateLimited: true });
      return;
    }
  }

  ensureTranscriptSweepTimer();
  maybeSweepTranscripts();
  // Activity pulse: one event per chat, on the visitor's first message. Topic key only; the text is never stored.
  {
    const users = body.messages.filter((m) => m.role === "user");
    if (!qaMarked && users.length === 1 && typeof users[0]!.content === "string") void recordPulse(chatTopic(users[0]!.content), null, { region: coarseRegion((h) => req.get(h)) });
  }

  if (isAiDisabled()) {
    if (body.sessionId && !qaMarked) {
      void recordTranscript({ id: body.sessionId, messages: body.messages, ...testFlag, ...(body.pagePath ? { pagePath: body.pagePath } : {}) });
    }
    res.status(503).json(disabledPayload("disabled", "Randy chat AI disabled (RANDY_CHAT_AI_DISABLED)."));
    return;
  }

  const apiKey = getXaiApiKey();
  if (!apiKey) {
    if (body.sessionId && !qaMarked) {
      void recordTranscript({ id: body.sessionId, messages: body.messages, ...testFlag, ...(body.pagePath ? { pagePath: body.pagePath } : {}) });
    }
    res.status(503).json(disabledPayload("missing_key", "Randy chat AI unavailable (missing XAI_API_KEY)."));
    return;
  }

  const startedAt = Date.now();
  const brand = chatBrandFor(body.skin, req.get("origin"));
  try {
    const raw = await callGrok(body, apiKey, brand);
    const { text: withoutMarker, callback } = extractCallbackMarker(raw);
    let text = swapForBrand(softenReply(polishReply(withoutMarker, body.messages, brand)), brand);
    const banned = findBannedContent(text);
    if (banned) {
      // Hard content rule tripped: send the deterministic answer instead (never the slip).
      req.log?.warn({ kind: "chat_guard", rule: banned }, "Randy chat reply replaced by FAQ (guard)");
      text = swapForBrand(birchFaqAnswer(body.messages).text, brand);
    }
    if (callback) {
      const alert = await sendChatCallbackAlert(callback, body, qaMarked, req);
      req.log?.info({ kind: "chat_callback", alert: alert.status }, "Randy chat call-back submitted");
      if (alert.status !== "sent") text = `${text}\n\nIf the request didn't go through, email randy@scalehealth.ca.`;
    }
    const offerHandoff = inferOfferHandoff(body);
    const success: RandyChatSuccess = {
      text,
      source: "grok",
      ...(offerHandoff ? { offerHandoff: true } : {}),
    };

    if (body.sessionId && !qaMarked) {
      // recordTranscript never throws; bound it so a slow DB can't push the reply
      // past the widget's 25s timeout.
      await settleWithin(
        recordTranscript({
          id: body.sessionId,
          messages: [...body.messages, { role: "assistant", content: text }],
          ...testFlag,
          ...(body.pagePath ? { pagePath: body.pagePath } : {}),
        }),
        TRANSCRIPT_AWAIT_MS,
      );
    }

    req.log?.info(
      {
        source: "grok",
        model: getGrokModel(),
        mode: body.mode ?? "chat",
        chipId: body.chipId ?? null,
        offerHandoff,
        ms: Date.now() - startedAt,
        // Never log API key or full message bodies.
        messageCount: body.messages.length,
      },
      "Randy chat Grok reply",
    );

    res.status(200).json(success);
  } catch (error) {
    req.log?.warn(
      {
        err: error instanceof Error ? error.message : "grok_failed",
        model: getGrokModel(),
        ms: Date.now() - startedAt,
      },
      "Randy chat Grok call failed",
    );
    // Randy Nov 13 2026: chat must always answer. Fall back to the canonical FAQ.
    const faq = birchFaqAnswer(body.messages);
    let text = swapForBrand(faq.text, brand);
    if (faq.callback) {
      const alert = await sendChatCallbackAlert(faq.callback, body, qaMarked, req);
      req.log?.info({ kind: "chat_callback", alert: alert.status, source: "faq" }, "Randy chat call-back submitted");
      if (alert.status !== "sent") text = `Sorry, that didn't go through. Please email randy@scalehealth.ca.`;
    }
    if (body.sessionId && !qaMarked) {
      void recordTranscript({ id: body.sessionId, messages: [...body.messages, { role: "assistant", content: text }], ...testFlag, ...(body.pagePath ? { pagePath: body.pagePath } : {}) });
    }
    res.status(200).json({ text, source: "faq" } satisfies RandyChatSuccess);
  }
});

/**
 * Widget events: handoffs (tel click, callback request, Cal shown), qualifying
 * answers, close beacon, and local-only turns. Handoffs email the transcript now.
 */
router.post("/launch/randy-chat/event", async (req, res): Promise<void> => {
  if (!requestIsAllowed(req)) {
    res.status(403).json({ error: "Origin not allowed." });
    return;
  }
  const parsed = parseEventBody(req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  if (isRateLimited(`event:${req.ip || "unknown"}`, EVENT_RATE_LIMIT_MAX)) {
    res.status(429).json({ error: FRIENDLY_429, rateLimited: true });
    return;
  }
  const b = parsed.body;
  if (isQaMarked(req)) {
    // QA-marked: acknowledged, never stored, emailed or pushed (no transcript, lead or alert).
    res.status(200).json({ ok: true, qa: true });
    return;
  }
  ensureTranscriptSweepTimer();
  await recordTranscript({
    id: b.sessionId,
    event: b.type,
    ...(hasValidQaHeader(req) ? { isTest: true } : {}),
    ...(b.messages.length ? { messages: b.messages } : {}),
    ...(b.qualify ? { qualify: b.qualify } : {}),
    ...(b.contact ? { contact: b.contact } : {}),
    ...(b.pagePath ? { pagePath: b.pagePath } : {}),
  });
  if (b.type === "callback_request") {
    // Logged even if email is not configured; response below never echoes contact info.
    await logIntakeForSession(b.sessionId, "callback_request");
  }
  if (b.type === "callback_request" && b.contact && (b.contact.phone || b.contact.email)) {
    // Randy 9:52pm Nov 13: call-backs alert randy@scalehealth.ca + randy@silverbirchgrowth.com too.
    await sendSalesAlert({
      via: alertSiteOf(req, { skin: (b as { skin?: string }).skin }),
      event: "inquiry",
      title: `CALL-BACK: ${b.contact.name || b.contact.email || b.contact.phone} (chat callback form)`,
      rows: [
        ["Name", b.contact.name],
        ["Role", b.contact.role],
        ["Phone", b.contact.phone],
        ["Email", b.contact.email],
        ["Page", b.pagePath],
        ["Recent chat", b.messages.slice(-6).map((m) => `${m.role === "assistant" ? "Bot" : "Visitor"}: ${m.content}`).join("\n").slice(0, 1500)],
      ],
      replyTo: b.contact.email,
      isTest: hasValidQaHeader(req) || isTestIdentity({ email: b.contact.email, name: b.contact.name }),
    });
  }
  // Single system of record (HARD 5:46pm): intake/callback → leads row + Friday push (non-blocking).
  await captureChatLead(b.sessionId, b.type, attributionFrom(res));
  if (b.type === "tel_click" || b.type === "callback_request" || b.type === "cal_shown") {
    // Await (bounded by the mailer's 10s timeout) so Autoscale can't freeze the
    // instance before the handoff email goes out.
    await sweepTranscripts({ onlyId: b.sessionId }).catch((error) =>
      req.log?.warn({ err: error }, "Randy chat handoff transcript send failed"),
    );
  } else {
    maybeSweepTranscripts();
  }
  req.log?.info({ type: b.type, messageCount: b.messages.length }, "Randy chat event");
  res.status(200).json({ ok: true });
});

/**
 * Post-publish smoke test: POST /api/launch/randy-chat/transcript-test with header
 * x-randy-admin-token equal to env RANDY_CHAT_ADMIN_TOKEN. 404 when the env is unset.
 */
router.post("/launch/randy-chat/transcript-test", async (req, res): Promise<void> => {
  const expected = process.env["RANDY_CHAT_ADMIN_TOKEN"]?.trim();
  if (!expected) {
    res.status(404).json({ error: "Not found." });
    return;
  }
  const given = String(req.get("x-randy-admin-token") ?? "");
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  if (!timingSafeEqual(a, b)) {
    res.status(401).json({ error: "Unauthorized." });
    return;
  }
  try {
    const result = await sendTestTranscript();
    res.status(result.sent ? 200 : 503).json(result);
  } catch (error) {
    req.log?.warn({ err: error }, "Randy chat test transcript failed");
    res.status(502).json({ sent: false, reason: "send_failed" });
  }
});

export default router;
