/** Site-chat prompt builder + reply guard (Randy, Nov 17 2026). Pure: no network, no DB. */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BIRCH_LINKS,
  buildBirchChatSystemPrompt,
  findBannedContent,
  softenReply,
} from "../src/lib/birchChatPrompt";
import { buildGrokRequest, GROK_MAX_TOKENS, GROK_TEMPERATURE, requestIsAllowed } from "../src/routes/randyChat";
import { birchFaqAnswer } from "../src/lib/birchFaq";

const live = { reserve: true, areaLock: false, deposits: false };

test("prompt carries the look and category placement in CAD with the US price (v3 Dec 2026)", () => {
  const p = buildBirchChatSystemPrompt({ checkout: live });
  assert.match(p, /\$190 CAD/);
  assert.match(p, /\$490 CAD/);
  assert.match(p, /\$25,000 to \$1.5M USD/);
  assert.match(p, /\$133 \/ \$344 USD for US buyers/);
  assert.doesNotMatch(p, /CAD for every buyer/);
  assert.doesNotMatch(p, /\$270 CAD|\$690 CAD/);
  assert.doesNotMatch(p, /Dima-lates/i);
  assert.match(p, /DR-HO'S physio/);
  assert.match(p, /Calm Joints/);
  assert.match(p, /Activating/);
  assert.equal(BIRCH_LINKS.buy, "https://birchreserve.net/buy");
  assert.equal(BIRCH_LINKS.look190, "https://birchreserve.net/buy?plan=hold-190");
  assert.equal(BIRCH_LINKS.reserve490, "https://birchreserve.net/buy?plan=reserve-490");
  assert.equal(BIRCH_LINKS.request, "https://birchreserve.net/intake");
  assert.ok(p.includes(BIRCH_LINKS.reserve490) && p.includes(BIRCH_LINKS.look190) && p.includes(BIRCH_LINKS.request));
  assert.match(p, /Unit 777, 2255B Queen St E, Toronto ON M4E 1G3/);
  assert.match(p, /8\.7M/);
  assert.match(p, /56M est\./);
  assert.match(p, /100M\+ purchase orders a year \(2027 projection\) est\./);
  assert.match(p, /20M\+ est\./);
  assert.match(p, /\[\[CALLBACK\]\]/);
});

test("prompt never carries banned content or internal numbers", () => {
  const p = buildBirchChatSystemPrompt({ checkout: live, pagePath: "/for/acme", chipId: "how_seats" });
  // The prompt names neither banned partner/internal entities nor CIM.
  assert.doesNotMatch(p, /Clairvoyant|\bAlign\b|alignwellness|MedVibe|\bCIM\b/i);
  // CAD and $899 appear only inside the rule lines that forbid them.
  const withoutRules = p.replace(/^.*Never mention \$899.*$/gm, "");
  assert.doesNotMatch(withoutRules, /\$899/);
  assert.doesNotMatch(p, /\b(grok|xai|openai|gpt)\b/i);
  assert.doesNotMatch(p, /Hi there(?!")/);
  assert.doesNotMatch(p, /seats_open|seats_paid|8 of 8|\b8 seats\b|184,176|46,044|42 listed|20MM|128MM|dima-?lates/i);
  assert.doesNotMatch(p, /\u2014|\u2013/);
});

test("prompt follows checkout state and turn context", () => {
  const off = buildBirchChatSystemPrompt({ checkout: { reserve: false, areaLock: false, deposits: false } });
  assert.match(off, /Card checkout is OFF/);
  assert.ok(!off.includes(BIRCH_LINKS.reserve490));
  const forPage = buildBirchChatSystemPrompt({ checkout: live, pagePath: "/for/acme" });
  assert.match(forPage, /private brand-fit page/);
  const hear = buildBirchChatSystemPrompt({ checkout: live, mode: "hear", chipId: "talk_human" });
  assert.match(hear, /spoken-friendly/);
  assert.match(hear, /Buy ads now/);
});

test("grok request: one system prompt, full recent history, tuned sampling, GROK_MODEL respected", () => {
  const body = {
    messages: [
      { role: "assistant" as const, content: "Hey, what brings you to Birch Reserve?" },
      { role: "user" as const, content: "We sell a TENS device." },
      { role: "assistant" as const, content: "Nice. Pain relief fits. Budget?" },
      { role: "user" as const, content: "About $500." },
    ],
  };
  const req = buildGrokRequest(body, "grok-test-model");
  assert.equal(req.model, "grok-test-model");
  assert.equal(req.temperature, GROK_TEMPERATURE);
  assert.equal(req.max_tokens, GROK_MAX_TOKENS);
  assert.equal(req.messages.filter((m) => m.role === "system").length, 1);
  assert.deepEqual(req.messages.slice(1).map((m) => m.role), ["assistant", "user", "assistant", "user"]);
  assert.equal(req.messages.at(-1)!.content, "About $500.");
});

test("reply guard catches the hard bans and lets good replies through", () => {
  for (const bad of [
    "We're powered by Grok from xAI.",
    "That's C$700 for Canadian buyers.",
    "It's $300 CAD for the look.",
    "Use code STREET100 at checkout.",
    "We guarantee 1MM impressions.",
    "Uber for wellness, basically.",
    "Right now $0 booked so far, 8 of 8 seats open.",
    "There are 3 seats left in your category.",
    "0 of 42 partners signed so far.",
    "Birch share is 20% on direct sales.",
    "Clairvoyant runs the hubs.",
    "The legacy reserve was $899.",
    "Dima-lates is live right now.",
    "Our network reaches 9M+ people.",
    "We see 56M visits a month.",
    "Scale reaches 20M+ buyers.",
    "100M+ orders coming soon.",
    "The CIM says revenue is growing.",
    "Buy an exclusive Birch Reserve slot today.",
  ]) assert.ok(findBannedContent(bad), bad);
  for (const good of [
    "The look and the category placement are $190 CAD and $490 CAD ($133 / $344 USD for US buyers).",
    "Start with a $490 CAD category placement at https://birchreserve.net/buy?plan=reserve-490",
    "Four placements in every hub, right after a member books or buys.",
    "Agencies earn a standard 15% agency commission on delivered spend for $25,000 CAD blocks.",
    "Figures: 8.7M, 56M est., 20M+ est., and 100M+ purchase orders a year (2027 projection) est.",
    "Birch Reserve placements are not exclusive; you lock in a slot before the minimum goes up.",
  ]) assert.equal(findBannedContent(good), null, good);
  assert.equal(softenReply("Hi there! Happy to help."), "Hi! Happy to help.");
});

test("fallback FAQ answers the five buyer questions usefully with current links and no banned content", () => {
  const qs: Array<[string, string]> = [
    ["How much does it cost?", "price"],
    ["How does it work?", "how"],
    ["Who is the audience?", "audience"],
    ["Is anyone else in my category?", "competition"],
    ["Can I pay in CAD?", "currency"],
  ];
  for (const [q, intent] of qs) {
    const a = birchFaqAnswer([{ role: "user", content: q }]);
    assert.equal(a.intent, intent, q);
    assert.equal(findBannedContent(a.text), null, q);
    if (intent !== "currency") assert.doesNotMatch(a.text, /(?<!\$(?:190|490|25,000|50,000) )\bCAD\b/);
    assert.match(a.text, /https:\/\/birchreserve\.net\/(buy|intake)|physio\.drhonow\.com/);
    assert.doesNotMatch(a.text, /buycalc|dima-?lates/i);
  }
  const general = birchFaqAnswer([{ role: "user", content: "hello" }]);
  assert.match(general.text, /\$490 CAD/);
  assert.match(general.text, /https:\/\/birchreserve\.net\/intake/);
  const addr = birchFaqAnswer([{ role: "user", content: "What is your mailing address?" }]);
  assert.equal(addr.intent, "address");
  assert.match(addr.text, /Unit 777, 2255B Queen St E, Toronto ON M4E 1G3/);
});

test("area lock is a launch price, never a deposit, everywhere the chat and phone agent read (Randy, Nov 17 2026)", async () => {
  const { birchCanonicalFacts } = await import("../src/lib/birchFacts");
  const { readFileSync } = await import("node:fs");
  const { dirname, join } = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const facts = birchCanonicalFacts();
  const prompt = buildBirchChatSystemPrompt({ checkout: live });
  const here = dirname(fileURLToPath(import.meta.url));
  const knowledge = ["birch-chat.prompt.txt", "birch-phone.prompt.txt"].map((f) => {
    for (const base of [join(here, "../src/knowledge"), join(process.cwd(), "src/knowledge"), join(process.cwd(), "artifacts/api-server/src/knowledge")]) {
      try { return readFileSync(join(base, f), "utf8"); } catch { /* next */ }
    }
    throw new Error(`missing ${f}`);
  });
  for (const text of [facts, prompt, ...knowledge]) {
    const areaLines = text.split("\n").filter((l) => /lock down my area|area lock|area placement/i.test(l) && /3,500/.test(l));
    assert.ok(areaLines.length > 0);
    for (const l of areaLines) {
      assert.match(l, /\$3,500 USD launch price/);
      assert.doesNotMatch(l.replace(/never (call it )?a deposit/gi, ""), /deposit/i);
      assert.doesNotMatch(l, /(?<!\$(?:190|490) )CAD/);
    }
  }
  assert.doesNotMatch(prompt, /same-day/i);
  assert.match(prompt, /within 1 business day/);
});

// Nov 20 2026 8:28 AM ET: "How long until ads would be live." on scalehealth.ca/intake got the error card (403 Origin not allowed).
const fakeReq = (origin: string | undefined, host = "birchreserve.net") => ({
  get: (h: string) => (h.toLowerCase() === "origin" ? origin : h.toLowerCase() === "host" ? host : undefined),
}) as unknown as Parameters<typeof requestIsAllowed>[0];

test("chat origin check: the scalehealth.ca/intake mirror is allowed, strangers are not", () => {
  assert.equal(requestIsAllowed(fakeReq("https://www.scalehealth.ca")), true);
  assert.equal(requestIsAllowed(fakeReq("https://scalehealth.ca")), true);
  assert.equal(requestIsAllowed(fakeReq("https://birchreserve.net")), true);
  assert.equal(requestIsAllowed(fakeReq(undefined)), true);
  assert.equal(requestIsAllowed(fakeReq("https://evil.example")), false);
  assert.equal(requestIsAllowed(fakeReq("https://scalehealth.ca.evil.example")), false);
  assert.equal(requestIsAllowed(fakeReq("https://notscalehealth.ca")), false);
});

test("timing question: prompt and FAQ fallback answer it without dates, counts or guarantees", () => {
  const p = buildBirchChatSystemPrompt({ checkout: live });
  assert.match(p, /How long until ads would be live/);
  assert.match(p, /launch date on the IO/);
  const faq = birchFaqAnswer([{ role: "user", content: "How long until ads would be live." }]);
  assert.equal(faq.intent, "timing");
  assert.equal(findBannedContent(faq.text), null);
  assert.doesNotMatch(faq.text, /guarantee|\bopen\b|seats? (left|remaining)|\b\d+ (seats|categories)\b|(?<!\$(?:190|490) )CAD/i);
  assert.match(faq.text, /CAD/);
  assert.equal(birchFaqAnswer([{ role: "user", content: "How long until I get a refund?" }]).intent, "refund");
});

test("network explainer: what the private display network is, spend-down, packs, exclusive link (Nov 21 2026)", () => {
  const p = buildBirchChatSystemPrompt({ checkout: live });
  assert.match(p, /THE PRIVATE DISPLAY NETWORK/);
  assert.match(p, /distribution platform that started in Recovery/);
  assert.match(p, /Never call it gig, on-demand or Uber-like/);
  assert.match(p, /up to 6 months once your IO starts/);
  // v3 (Dec 2026): packs are quote-only; the prompt never quotes a pack price.
  assert.doesNotMatch(p, /\$1,500, \$3,000 or \$6,000 USD|\$2,100|\$4,200|\$8,400/);
  assert.match(p, /Never quote a pack price/);
  assert.ok(p.includes("https://birchreserve.net/intake"));
  assert.ok(!p.includes("https://birchreserve.net/starter"));
  assert.doesNotMatch(p, /\bsigned partners\b|unclaimed|\bAlign\b/i);
  // v3 (Dec 4 2026): the starter placement is retired; the prompt never quotes it as an offer.
  assert.doesNotMatch(p, /\$1,900/);
});

test("prompt explains the performance-only path without rejecting anyone or quoting rates", () => {
  const p = buildBirchChatSystemPrompt({ checkout: live });
  assert.match(p, /not every brand is a fit for the clinic layer program/i);
  assert.match(p, /performance-based and set at onboarding/);
  assert.match(p, /intake\?program=performance-only/);
  assert.match(p, /never that anyone was rejected/);
});

test("visitor currency: one price per reply, no bracketed restatement (Randy, Nov 23 2026)", () => {
  const cad = buildBirchChatSystemPrompt({ checkout: live, currency: "cad" });
  assert.match(cad, /prices are shown in CAD/);
  assert.match(cad, /no USD figure and no bracketed equivalent/);
  const usd = buildBirchChatSystemPrompt({ checkout: live, currency: "usd" });
  assert.match(usd, /prices are shown in USD/);
  const none = buildBirchChatSystemPrompt({ checkout: live });
  assert.doesNotMatch(none, /prices are shown in (CAD|USD)/);
});

test("polishReply unwraps markdown links to naked plain-text URLs", async () => {
  const { polishReply } = await import("../src/routes/randyChat");
  const out = polishReply(
    "Lock in a slot here: [Reserve now](https://birchreserve.net/buy?plan=reserve-490).",
    [{ role: "user", content: "send me the link to buy" }],
  );
  assert.equal(out, "Lock in a slot here: Reserve now: https://birchreserve.net/buy?plan=reserve-490.");
  assert.doesNotMatch(out, /\[[^\]]+\]\(https?:\/\//);
});

test("chat origin check allows x-forwarded-host and Vercel deployment hosts, rejects strangers", () => {
  const prevVercel = process.env["VERCEL_URL"];
  try {
    process.env["VERCEL_URL"] = "birch-reserve-preview-123.vercel.app";
    const forwardedReq = {
      get: (h: string) => {
        const k = h.toLowerCase();
        if (k === "origin") return "https://birchreserve.net";
        if (k === "host") return "internal-fn.vercel.app";
        if (k === "x-forwarded-host") return "birchreserve.net";
        return undefined;
      },
    } as unknown as Parameters<typeof requestIsAllowed>[0];
    assert.equal(requestIsAllowed(forwardedReq), true);
    assert.equal(requestIsAllowed(fakeReq("https://birch-reserve-preview-123.vercel.app", "internal.local")), true);
    assert.equal(requestIsAllowed(fakeReq("https://evil.vercel.app", "internal.local")), false);
  } finally {
    if (prevVercel === undefined) delete process.env["VERCEL_URL"];
    else process.env["VERCEL_URL"] = prevVercel;
  }
});

test("concierge guide prompt reflects current v3 offers, live hubs, and standing copy rules", async () => {
  const { BIRCH_GUIDE_SYSTEM_PROMPT } = await import("../src/routes/concierge");
  assert.doesNotMatch(BIRCH_GUIDE_SYSTEM_PROMPT, /eight named hubs|3x more inventory|\$1,500|\$3,000|\$6,000|launch rate until Dec 31, 2026|dima-?lates|clairvoyant|medvibe|\bcim\b|\u2014/i);
  assert.match(BIRCH_GUIDE_SYSTEM_PROMPT, /\/buy\?plan=reserve-490/);
  assert.match(BIRCH_GUIDE_SYSTEM_PROMPT, /\/buy\?plan=hold-190/);
  assert.match(BIRCH_GUIDE_SYSTEM_PROMPT, /\/intake/);
  assert.match(BIRCH_GUIDE_SYSTEM_PROMPT, /Unit 777, 2255B Queen St E, Toronto ON M4E 1G3/);
  assert.match(BIRCH_GUIDE_SYSTEM_PROMPT, /8\.7M/);
  assert.match(BIRCH_GUIDE_SYSTEM_PROMPT, /56M est\./);
  assert.match(BIRCH_GUIDE_SYSTEM_PROMPT, /100M\+ purchase orders a year \(2027 projection\) est\./);
  assert.match(BIRCH_GUIDE_SYSTEM_PROMPT, /20M\+ est\./);
});

test("normalizeDatabaseUrl upgrades sslmode=require to verify-full and preserves libpqcompat", async () => {
  const { normalizeDatabaseUrl } = await import("@workspace/db");
  assert.equal(
    normalizeDatabaseUrl("postgresql://u:p@ep-cool.neon.tech/neondb?sslmode=require&channel_binding=require"),
    "postgresql://u:p@ep-cool.neon.tech/neondb?sslmode=verify-full&channel_binding=require",
  );
  assert.equal(
    normalizeDatabaseUrl("postgresql://u:p@ep-cool.neon.tech/neondb?sslmode=require&uselibpqcompat=true"),
    "postgresql://u:p@ep-cool.neon.tech/neondb?sslmode=require&uselibpqcompat=true",
  );
  assert.equal(
    normalizeDatabaseUrl("postgresql://u:p@localhost:5432/localdb"),
    "postgresql://u:p@localhost:5432/localdb",
  );
});

test("configuredPublicAppUrl falls back to Vercel deployment URLs when PUBLIC_BASE_URL is unset", async () => {
  const { configuredPublicAppUrl } = await import("../src/lib/checkoutState");
  assert.equal(
    configuredPublicAppUrl({ VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "birchreserve.net" } as NodeJS.ProcessEnv),
    "https://birchreserve.net",
  );
  assert.equal(
    configuredPublicAppUrl({ VERCEL_ENV: "preview", VERCEL_URL: "birch-preview-abc.vercel.app" } as NodeJS.ProcessEnv),
    "https://birch-preview-abc.vercel.app",
  );
  assert.equal(
    configuredPublicAppUrl({ PUBLIC_BASE_URL: "https://birchreserve.net/", VERCEL_URL: "other.vercel.app" } as NodeJS.ProcessEnv),
    "https://birchreserve.net",
  );
});
