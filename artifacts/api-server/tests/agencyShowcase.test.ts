import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { AGENCY_EXAMPLES, AGENCY_FAQ, AGENCY_SHARE, BRAND_BONUS_LINE, GOAL_PLAN, PLAIN_TERMS, INVENTORY_LINE, SELL_ASSUMPTION_LINE, SELL_ASSUMPTION_PCT, SPEC_ROWS } from "../src/lib/overhaul/agencyShowcase";
import { AGENCY_CASH_PCT, agencyCash } from "../src/lib/overhaul/mediaKit";
import { AGENCY, DEPOSIT_TIERS, SURFACES } from "../src/lib/overhaul/model";
import { OVERHAUL_ROUTES, llmsTxt } from "../src/lib/overhaul/seo";

const read = (f: string) => readFileSync(resolve(process.cwd(), f), "utf8");

test("agency terms: standard 15% agency commission off the gross rate card (Randy Nov 25 2026)", () => {
  assert.equal(AGENCY_SHARE.pct, 15);
  assert.equal(AGENCY_CASH_PCT, AGENCY.commissionPct);
  assert.match(AGENCY_SHARE.line, /standard 15% agency commission off the gross rate card/);
  assert.equal(AGENCY_SHARE.timing, "The discount is written into the insertion order.");
  assert.deepEqual(AGENCY_EXAMPLES.map((e) => [e.spend, e.cash]), [[490, 73.5], [25000, 3750]]);
  assert.equal(agencyCash(25000), 3750);
  assert.equal(agencyCash(50000), 7500);
});

test("/agencies: standard 15% agency commission off the gross rate card; client tests start on the $190 / $490 CAD offers", () => {
  const page = read("../clinichub-media/src/pages/br/agencies.tsx");
  assert.match(page, /standard 15% agency commission/);
  assert.match(page, /published rate card/);
  assert.doesNotMatch(page, /\$1,500|\$3,000|\$6,000|SLOT_LADDER/);
  assert.match(page, /<BuyPaths /); // Nov 24: card vs IO compare, now folded under "The details"
  assert.equal(AGENCY.line, "Agencies earn the standard 15% agency commission off the gross rate card.");
  assert.match(AGENCY.bonusNote, /\$190 CAD/);
  assert.match(AGENCY.bonusNote, /\$490 CAD/);
});

test("Nov 24 PM: /agencies is the published rate-card model (standard 15% agency commission, agency sets resale, no undercutting)", async () => {
  const { AGENCY_DISCOUNT_PCT, AGENCY_DISCOUNT_EXAMPLE, AGENCY_RATE_CARD, AGENCY_RATE_RULES, AGENCY_FAQ } = await import("../src/lib/overhaul/agencyShowcase");
  assert.equal(AGENCY_DISCOUNT_PCT, 15);
  assert.equal(AGENCY_DISCOUNT_EXAMPLE.list, 10_000);
  assert.equal(AGENCY_DISCOUNT_EXAMPLE.agencyPays, 8_500);
  assert.match(AGENCY_RATE_CARD.line, /standard 15% agency commission off the gross rate card/);
  assert.equal(AGENCY_RATE_CARD.resale, "You set your own resale price.");
  assert.equal(AGENCY_RATE_CARD.disclosure, "You handle your own client disclosure.");
  assert.equal(AGENCY_RATE_CARD.direct, "Direct buyers pay the published rate card.");
  assert.equal(AGENCY_RATE_CARD.noUndercut, "We do not undercut an agency's client.");
  assert.deepEqual(AGENCY_RATE_RULES.map((r) => r.k), [
    "Published rate card",
    "Standard 15% agency commission",
    "You set the resale price",
    "You disclose to your client",
    "Direct buyers pay the card",
    "No undercutting agency clients",
    "Committed-spend tiers",
  ]);
  const page = read("../clinichub-media/src/pages/br/agencies.tsx");
  const ui = read("../clinichub-media/src/components/br/agency-showcase.tsx");
  assert.match(page, /<AgencyRateCardModel \/>/);
  assert.match(page, /<AgencyDiscountExample \/>/);
  // Dec 10 2026 redesign: the hero strip states the resale and no-undercut promise; the rate-card model fold carries the rest.
  assert.match(page, /we do not undercut an agency/i);
  assert.match(page, /You set your own resale price/);
  assert.doesNotMatch(page, /10–25%|paid in cash to the agency of record|keep 10% of spend|GTM bot|go-to-market sales motions/);
  assert.doesNotMatch(page + ui, /book a call|schedule a call|talk to (the founder|randy)|chat with randy/i);
  assert.doesNotMatch(page, /Clairvoyant|\bAlign\b|MedVibe|Kalaya/);
  const faq = AGENCY_FAQ.map((i) => i.q + " " + i.a).join("\n");
  assert.match(faq, /standard 15% agency commission off the gross rate card/);
  assert.match(faq, /We do not undercut an agency's client/);
  assert.match(faq, /a further 10–20% off the net agency rate, on top of the standard 15% agency commission/);
  assert.match(AGENCY_FAQ.find((f) => /partner inventory/i.test(f.q))!.a, /further 10–20% off the net agency rate/);
  assert.doesNotMatch(AGENCY_FAQ.find((f) => /partner inventory/i.test(f.q))!.a, /same (written )?10%/);
  assert.doesNotMatch(faq, /10–25%|go-to-market sales motions|GTM bot/);
});

test("brand pages lead with the $190 / $490 CAD offers, not the old deposit ladder", () => {
  const brands = read("../clinichub-media/src/pages/br/advertise-brands.tsx");
  assert.doesNotMatch(brands, /\$1,500|\$3,000|\$6,000|SlotLadder/);
  assert.match(brands, /StarterOffers/);
  void BRAND_BONUS_LINE; void DEPOSIT_TIERS;
});

test("spec sheet: four placements at the published starting CPMs, Post-Purchase is Inquire", () => {
  assert.equal(SPEC_ROWS.length, 4);
  for (const r of SPEC_ROWS) assert.equal(r.cpmFloorUsd, SURFACES.find((s) => s.key === r.key)!.cpmUsd);
  assert.deepEqual(SPEC_ROWS.filter((r) => r.inquire).map((r) => r.key), ["post_purchase"]);
});

test("20% sell assumption is labelled an assumption; no unverified order or partner counts (Nov 16 2026)", () => {
  assert.equal(SELL_ASSUMPTION_PCT, 20);
  assert.match(SELL_ASSUMPTION_LINE, /assumption/i);
  assert.doesNotMatch(INVENTORY_LINE, /20MM|8\.7|listed partners|Scale Health hubs/);
});

test("quick-buy preselects Hub Home, matching the server and /buycalc default", () => {
  assert.match(read("../clinichub-media/src/components/br/quick-buy.tsx"), /QUICK_BUY_DEFAULT_PLACEMENT: PlacementKey = "hub_home"/);
});

test("copy scan: agency sections, home and media kit carry no banned or retired wording", () => {
  const files = [
    "../clinichub-media/src/components/br/agency-showcase.tsx",
    "../clinichub-media/src/pages/br/home.tsx",
    "../clinichub-media/src/pages/br/media-kit.tsx",
    "../clinichub-media/src/pages/br/agencies.tsx",
    "./src/lib/overhaul/agencyShowcase.ts",
    "./src/lib/overhaul/mediaKit.ts",
    "./src/lib/overhaul/seo.ts",
  ].map(read).join("\n");
  for (const re of [/Scale Health Connect/i, /Clairvoyant/i, /\bAlign\b/, /8\.7\s?(mm|M)\b/i, /gross profit/i, /\bCIM\b/, /10\s*[–-]\s*12/, /\b12%/, /exclusive (category )?seat/i, /AGENCY_CREDIT_PCT|agencyCredit/, /Placeholder:/]) {
    assert.doesNotMatch(files, re, String(re));
  }
  const agencyOnly = ["../clinichub-media/src/components/br/agency-showcase.tsx", "./src/lib/overhaul/agencyShowcase.ts"].map(read).join("\n");
  assert.doesNotMatch(agencyOnly, /\(\d{3}\)\s?\d{3}-\d{4}|\b\d{3}-\d{3}-\d{4}\b/);
  assert.doesNotMatch(agencyOnly, /fridayapp|cockpit|digital-md-partner/i);
  assert.doesNotMatch(agencyOnly, /keeps?[^.\n]{0,30}as media credit/i);
  // Nov 14 2026: broad network positioning; the reserve CTA shows the buyer-currency price.
  assert.match(files, /Category placement — \{price\.seat\}/);
  assert.doesNotMatch(files, /8 categories|8 self-serve seats|Eight categories/);
  assert.doesNotMatch(files, /\$490[^.\n]{0,40}(lock(s|ed)? (the|your) category|exclusive)/i);
});

test("/agencies (Nov 16 2026, rebuilt Nov 24): fast lock path, brokers folded into the agency tier, USD-only, shared detail blocks", () => {
  const page = read("../clinichub-media/src/pages/br/agencies.tsx");
  // Fast paths: self-serve reserve on the existing checkout, look + IO inside the card-or-IO fold.
  assert.match(page, /RESERVE_HREF/);
  assert.match(page, /lookHref\("agencies_paths_look"\)/);
  // Brokers & resellers: same agency-of-record terms (agency tier copy), no new commission number.
  assert.match(page, /Agency blocks, upfront blocks and partner access all come here/);
  assert.doesNotMatch(page, /\$1K–\$5K|[Ss]tarter block/);
  assert.match(page, /<BlockLadder \/>/);
  assert.doesNotMatch(read("../clinichub-media/src/pages/br/home.tsx"), /blocking out dedicated inventory chunks/);
  assert.doesNotMatch(page, /\b(5|8|12|15|20)% (broker|referral|finder)/i);
  // No invented deadlines, countdowns or seat counts.
  assert.doesNotMatch(page, /\d+ (seats?|spots?|placements?) (left|remaining|open)/i);
  assert.doesNotMatch(page, /only \d+ left|countdown|ends (today|tonight)|Dec(ember)? 31/i);
  // v3 pricing (Dec 2026): card buys are $190 / $490 CAD, blocks are quoted from $25K CAD; the retired tiers stay off the page.
  // Dec 11 2026 PM (Randy, voice: "Minimum blocks ... 25K"): agency blocks start at a $25K CAD minimum; no $10K block on /agencies.
  assert.doesNotMatch(page, /\$1,900|\$1,?000|\$5K–\$50K|\$10K|\$10,000 (test|block)/i);
  assert.match(page, /\$25K[^]*\$50K[^]*\$100K\+/);
  assert.match(page, /Agency blocks, minimum \$25K/);
  assert.match(page, /"\$25K CAD minimum block", "\$50K CAD block", "\$100K\+ \/ multi-brand block"/);
  assert.match(page, /\/pilot\/birch-reserve-pilot-buy-50k\.pdf/);
  const homeDesk = read("../clinichub-media/src/components/br/order-desk.tsx") + read("../clinichub-media/src/pages/br/home.tsx");
  assert.match(homeDesk, /From \$25K CAD minimum/);
  assert.doesNotMatch(homeDesk, /\$10K/);
  assert.match(page, /\/pilot\/birch-reserve-pilot-buy-25k\.pdf/);
  assert.match(page, /included in the total/i);
  assert.match(page, /delivered spend only/i);
  assert.doesNotMatch(page, /Birch-Reserve-.*-v3\.pdf|No public rate card/);
  assert.match(page, /\/buycalc\?sku=hold-190#reserve/);
  assert.match(page, /RESERVE_HREF/);
  // Reuses the shared spec sheet, IO steps and payout table (folded).
  for (const c of ["<InventorySpec />", "<IoProcess />", "<AgencyDiscountExample />"]) assert.ok(page.includes(c), c);
});

test("plan by goal (Nov 17 2026): four goals map to the four spec-sheet placements at the published starting rates, no claims", () => {
  assert.deepEqual(GOAL_PLAN.map((g) => g.key), ["awareness", "consideration", "conversion", "loyalty"]);
  assert.deepEqual(new Set(GOAL_PLAN.map((g) => g.placement)), new Set(SPEC_ROWS.map((r) => r.key)));
  for (const g of GOAL_PLAN) {
    const row = SPEC_ROWS.find((r) => r.key === g.placement)!;
    assert.equal(g.cpmFloorUsd, row.cpmFloorUsd, g.key);
    assert.equal(g.cpcFloorUsd, row.cpcFloorUsd, g.key);
    assert.equal(g.inquire, row.inquire, g.key);
    assert.match(g.measure, /^(Views|Clicks|UTM visits|promo-code redemptions|and| )+$/i, g.key);
    assert.doesNotMatch(g.brief + g.measure, /guarantee|lift|CTR|\d+%|\bsigned partners?\b|Align|Clairvoyant|Kalaya/i, g.key);
  }
  assert.equal(GOAL_PLAN.find((g) => g.key === "conversion")!.buy, "Insertion order (inquire)");
  const page = read("../clinichub-media/src/pages/br/agencies.tsx");
  assert.match(page, /id="plan-by-goal"/);
  assert.match(page, /<GoalPlanner \/>/);
  assert.match(read("../clinichub-media/src/components/br/agency-showcase.tsx"), /Starting rates are illustrative planning estimates, not a quote/);
});

test("in plain terms (Nov 18 2026): five category answers, published terms only, one server-side FAQPage on /agencies", () => {
  assert.deepEqual(PLAIN_TERMS.map((t) => t.key), ["what", "moment", "data", "report", "start"]);
  const text = PLAIN_TERMS.map((t) => t.q + " " + t.a).join("\n");
  // Restates published terms only: the two USD offers, the 14-day refund window, aggregate reporting.
  assert.match(text, /\$190 CAD 7-day look/);
  assert.match(text, /\$490 CAD category placement/);
  assert.match(text, /fully refundable until 14 days before the launch date/);
  assert.match(text, /Never names, contact details or health information/);
  // No counts, claims, guarantees, banned names or CAD.
  assert.doesNotMatch(text, /guarantee|lift|CTR|\b\d+MM\b|million|listed partners|\bsigned partners?\b|Align\b|Clairvoyant|Kalaya|80 locations|we sell them customers|(?<!\$(?:190|490) )\bCAD\b/i);
  // Only the four published placements.
  for (const s of ["post-purchase", "clinic layer home page", "product and services pages", "member dashboard"]) assert.match(text, new RegExp(s, "i"), s);
  const meta = OVERHAUL_ROUTES["/agencies"].jsonld as { "@graph": Array<Record<string, unknown>> };
  const faqs = meta["@graph"].filter((n) => n["@type"] === "FAQPage");
  assert.equal(faqs.length, 1);
  assert.equal((faqs[0].mainEntity as unknown[]).length, PLAIN_TERMS.length + AGENCY_FAQ.length);
  assert.ok(meta["@graph"].some((n) => n["@type"] === "Service"));
  const page = read("../clinichub-media/src/pages/br/agencies.tsx");
  assert.match(page, /id="plain-terms"/);
  assert.match(page, /<PlainTerms \/>/);
  // The client FAQ does not emit a second FAQPage.
  assert.match(page, /<Faq items=\{AGENCY_FAQ\.map\(\(f\) => \(\{ q: skinText\(f\.q\), a: skinText\(f\.a\) \}\)\)\} schema=\{false\} \/>/);
  assert.match(llmsTxt(), /agencies#plain-terms/);
});

test("home (Nov 18 2026): one FAQPage for the page, not two", () => {
  const home = read("../clinichub-media/src/pages/br/home.tsx");
  assert.match(home, /<TrustFaq schema=\{false\} \/>/);
  assert.match(home, /<Faq items=\{FAQ\} schema=\{false\} \/>/);
  assert.equal((home.match(/"FAQPage"/g) ?? []).length, 1);
  assert.match(home, /\[\.\.\.TRUST_FAQ, \.\.\.FAQ\]/);
});

test("start small (Nov 19 2026): $190 / $490 / starter block / $1K–$5K agency tiers, refundable deposit, no zero-demand or exclusive wording", async () => {
  const { startSmallHtml, START_SMALL_BLOCK_USD } = await import("../src/lib/startSmallHtml");
  const html = startSmallHtml();
  for (const k of ["look", "seat", "block"]) assert.match(html, new RegExp(`data-testid="start-small-${k}"`));
  assert.doesNotMatch(html, /data-testid="start-small-agency"|\$1K–\$5K|\$1,000–\$5,000|client test/); // v3: client test retired
  assert.match(html, /Start small from \$190\. Fully refundable deposit\./);
  assert.match(html, /\$190 CAD/); assert.match(html, /\$490 CAD/);
  assert.equal(START_SMALL_BLOCK_USD, 400);
  assert.match(html, /data-pick-sku="hold-190"/); assert.match(html, /data-pick-sku="reserve-490"/);
  assert.equal((html.match(/Deposit collected at confirmation/g) ?? []).length, 0);
  assert.match(html, /data-testid="start-small-block"[^]*?Quoted/); // v3: view blocks are quoted
  assert.match(html, /<details><summary>Refund terms<\/summary>/);
  const src = read("../clinichub-media/src/components/br/start-small.tsx");
  for (const t of [html, src]) {
    assert.doesNotMatch(t, /exclusiv|not taken|\bavailable\b|\bopen\b|\b0 (purchases|holds|signed)\b|guarantee(d)? (views|impressions)|CTR|ROAS|(?<!\$(?:190|490) )\bCAD\b|Friday|\bAlign\b|Clairvoyant|80 locations|10\s*[–-]\s*12|\b12%/i);
  }
  // Home stays condensed (#163, Randy t226u); its cards link to /intake, where the two-lane reserve lives.
  for (const p of ["audiences", "media-kit"]) {
    assert.match(read(`../clinichub-media/src/pages/br/${p}.tsx`), new RegExp(`<StartSmall page="${p}"`));
  }
  assert.doesNotMatch(read("../clinichub-media/src/pages/br/audiences.tsx"), /<Eyebrow>Start now<\/Eyebrow>/);
  // Nov 24 (t543u): /agencies drops the start-small tiers; its three tier cards are the one offer block.
  assert.doesNotMatch(read("../clinichub-media/src/pages/br/agencies.tsx"), /<StartSmall /);
});

test("Nov 23 (15% from Nov 25): /agencies payout table pays the agency commission on the seat price actually shown (CAD $690 -> $69, not $49)", async () => {
  const { agencyPayoutRows } = await import("../src/lib/overhaul/agencyShowcase");
  const cad = agencyPayoutRows(690, "CAD");
  assert.deepEqual(cad.map((r) => r.key), ["seat", "agency_block", "premium"]);
  assert.equal(cad[0]!.label, "$690 CAD category placement (card)");
  assert.equal(cad[0]!.cash, "$103.50");
  assert.equal(cad[1]!.spend, "From $25K, quoted");
  assert.equal(cad[2]!.cash, "$3,750");
  const usd = agencyPayoutRows(490, "CAD");
  assert.equal(usd[0]!.label, "$490 CAD category placement (card)");
  assert.equal(usd[0]!.cash, "$73.50");
  const ui = read("../clinichub-media/src/components/br/agency-showcase.tsx");
  assert.match(ui, /agencyPayoutRows\(priceFor\("reserve-490", currency, prices\), cur\)/); // Nov 30: payout follows the toggle (C$490 or US$344).
  assert.match(ui, /data-currency-fixed data-testid="agency-payout-table"/);
});

test("Nov 24: /agencies leads with two ways to buy (card vs insertion order), published terms only", async () => {
  const { BUY_PATHS } = await import("../src/lib/overhaul/agencyShowcase");
  assert.deepEqual(BUY_PATHS.rows.map((r) => r.k), ["Best for", "Pay", "Before it runs", "Refunds", "Agency commission"]);
  assert.equal(BUY_PATHS.io.price, "Quoted");
  assert.match(BUY_PATHS.io.kicker, /^Insertion order \(IO\)/);
  const text = JSON.stringify(BUY_PATHS);
  for (const t of ["$190 CAD", "$490 CAD", "15% off the published rate card", "14 days before launch", "Deposit collected at confirmation", "Stripe-hosted"]) assert.ok(text.includes(t), t);
  assert.doesNotMatch(text, /guarantee|CTR|ROAS|lift|(?<!\$(?:190|490) )\bCAD\b|signed partners?|Align\b|Clairvoyant|Kalaya|80 locations|call|minutes|hours|today only|left\b/i);
  const page = read("../clinichub-media/src/pages/br/agencies.tsx");
  // The compare sits in "The details", after the rate-card model; still one block, no duplicate offers.
  assert.ok(page.indexOf('id="two-ways-to-buy"') > page.indexOf('id="model"'));
  assert.match(page, /<BuyPaths reserveHref=\{RESERVE_HREF\} lookHref=\{lookHref\("agencies_paths_look"\)\} \/>/);
  assert.doesNotMatch(page, /Same two offers as brands/);
});

test("Nov 24 PM (Randy t543u): /agencies is one canister, three tiers, Randy's exact numbers, no call CTA", async () => {
  const { AGENCY_TIERS, EXCLUSIVE_PARTNER_DISCOUNT, EXCLUSIVE_PARTNER_PERKS } = await import("../src/lib/overhaul/agencyShowcase");
  const { TRACK_RECORD, TRACK_RECORD_UNLINKED_CARDS } = await import("../src/lib/overhaul/trackRecord");
  assert.deepEqual(AGENCY_TIERS.map((t) => t.key), ["direct", "agency", "exclusive"]);
  const [direct, agency, exclusive] = AGENCY_TIERS;
  assert.equal(direct!.pay, "The published rate card");
  assert.equal(agency!.pay, "15% off the published rate card");
  assert.equal(agency!.keep, "You set your own resale price");
  assert.deepEqual(EXCLUSIVE_PARTNER_DISCOUNT, { lo: 10, hi: 20 });
  assert.equal(exclusive!.name, "Trusted Agency Partners");
  assert.equal(exclusive!.pay, "15% + a further 10–20% off net");
  assert.equal(exclusive!.keep, "By committing to inventory");
  assert.equal(EXCLUSIVE_PARTNER_PERKS.length, 3);
  const ui = read("../clinichub-media/src/components/br/agency-showcase.tsx");
  const page = read("../clinichub-media/src/pages/br/agencies.tsx");
  // List price = the live ladder (no new prices). The names-withheld partner-launch example is unlinked for now (Randy t552u).
  assert.match(ui, /priceLadder\(currency\)/); // Nov 30: the ladder follows the CAD/USD toggle.
  assert.doesNotMatch(ui, /TRACK_RECORD|partner-launch|EXCLUSIVE_CASE_STUDY|digital-md-partner|fridayapp|See the live case study|Contract signed · Onboarding|names withheld/i);
  assert.ok(TRACK_RECORD_UNLINKED_CARDS.some((c) => c.key === "partner-launch"));
  assert.ok(!TRACK_RECORD.cards.some((c) => c.key === "partner-launch"));
  for (const c of ["<InventoryCanister compact />", "<ListPriceLine />", "<BuyerValueCompare />", "<AgencyRateCardModel />", "<AgencyDiscountExample />", "<ExclusivePerks />"]) assert.ok(page.includes(c), c);
  // Canister is the hero visual, still before the rate card, so the tank explains the three buyer types at the top.
  // Dec 10 2026: the hero leads with the agency offer panel; the canister keeps its place just above the rate-card model.
  assert.ok(page.indexOf("agency-hero-offer") > page.indexOf("<H1>"));
  assert.ok(page.indexOf('data-testid="agency-hero-canister"') < page.indexOf("<PulseCheckCard"));
  assert.ok(page.indexOf("<InventoryCanister") < page.indexOf("<AgencyRateCardModel"));
  assert.doesNotMatch(page, /<AgencyTierCards /);
  assert.match(ui, /aria-label=\{skinText\("One tank of clinic layer inventory with three outlets: direct buyers, agencies and Trusted Agency Partners"\)\}/);
  assert.match(ui, /skinText\(t\.name\)/);
  assert.match(ui, /<BuyerValueCompare \/>/);
  assert.match(ui, /data-testid="buyer-value-compare" data-currency-fixed/);
  assert.match(ui, /data-testid="lane-partner"/);
  // List price lives under the canister only, not again under the rate card.
  assert.equal((ui.match(/<ListPriceLine \/>/g) ?? []).length, 1);
  assert.ok(!EXCLUSIVE_PARTNER_PERKS.some((p) => /bot chats/.test(p)));
  assert.doesNotMatch(ui, /19 days|ready to sign|21 days|virtual care partner/i);
  // One primary hero CTA group under the lede (Dec 10 2026 redesign), plus the quote CTA on the block card.
  const hero = page.slice(page.indexOf("<H1>"), page.indexOf('id="where"'));
  assert.equal((hero.match(/<HeroCtas /g) ?? []).length, 1);
  assert.equal((page.match(/<Cta href="#talk"/g) ?? []).length, 2);
  assert.match(page, /<InventoryCanister compact \/>/);
  assert.match(page, /data-testid="agency-hero-canister"/);
  assert.doesNotMatch(page, /agency-hero-canister"[^>]*(md:hidden|hidden md:)/);
  assert.doesNotMatch(page, /<InventoryCanister \/>/);
  // Exclusive partners ask for a bid on the existing form; never a phone call or a chat with Randy.
  assert.match(ui, /Send a bid or interest/);
  const all = page + ui + JSON.stringify({ AGENCY_TIERS, EXCLUSIVE_PARTNER_PERKS });
  assert.doesNotMatch(all, /book a call|phone|tel:|talk to (the founder|randy)|chat with randy|schedule a call/i);
  assert.doesNotMatch(all, /MedVibe|Kalaya|Clairvoyant|Alset|\bAlign\b|80 locations|pier ?39|Ankita|\bFriday\b/i);
  assert.doesNotMatch(JSON.stringify({ AGENCY_TIERS, EXCLUSIVE_PARTNER_PERKS }), /guarantee|CTR|ROAS|reach|\d+ (views|clicks)/i);
  // Home: a visible agencies door next to the $190/$490 strip and in the hero; the lime Buy ads now stays primary.
  const home = read("../clinichub-media/src/pages/br/home.tsx");
  assert.match(home, /data-testid="home-strip-agencies"/);
  assert.match(home, /data-testid="home-cta-agencies"/);
  assert.match(home, /<BuyCta placement="hero_home"/);
});

test("Nov 24 PM: home Trusted Agency Partners section matches the /agencies rate-card model", () => {
  const tap = read("../clinichub-media/src/components/br/trusted-agency-partners.tsx");
  const home = read("../clinichub-media/src/pages/br/home.tsx");
  // Name and terms come from the shared /agencies constants, not a second copy.
  assert.match(tap, /AGENCY_TIERS\.find\(\(t\) => t\.key === "exclusive"\)/);
  assert.match(tap, /AGENCY_RATE_CARD/);
  assert.match(tap, /<ListPriceLine \/>/);
  assert.match(tap, /Trusted Agency Partner/);
  assert.match(tap, /Better value/);
  assert.match(tap, /PARTNER_VALUE_VS_AGENCY_PCT/);
  assert.match(tap, /PARTNER_VALUE\.line/);
  assert.match(tap, /AGENCY_RATE_CARD\.resale/);
  assert.match(tap, /AGENCY_RATE_CARD\.disclosure/);
  assert.match(tap, /AGENCY_RATE_CARD\.direct/);
  assert.match(tap, /AGENCY_RATE_CARD\.noUndercut/);
  assert.match(home, /standard 15% agency commission off the gross rate card/);
  assert.match(home, /We do not undercut your clients/);
  assert.doesNotMatch(tap, /same written 10%|not a deeper discount|including partners/);
  assert.doesNotMatch(tap + home, /10–25%|keep 10% of spend|10% of media spend, paid in cash|GTM bot|go-to-market sales motions|20–30%|Effective/);
  assert.doesNotMatch(tap, /trusted-agency-partner-badge\.svg/);
});

test("Nov 25 (Randy t570u, reworded 5:21 PM): committed blocks get a further 10–20% off the net agency rate, with an illustrative $10,000 compare", async () => {
  const { BUYER_VALUE_EXAMPLE, EXCLUSIVE_PARTNER_DISCOUNT, PARTNER_VALUE, AGENCY_TIERS, AGENCY_FAQ } = await import("../src/lib/overhaul/agencyShowcase");
  assert.deepEqual(EXCLUSIVE_PARTNER_DISCOUNT, { lo: 10, hi: 20 });
  assert.equal(BUYER_VALUE_EXAMPLE.list, 10_000);
  assert.equal(BUYER_VALUE_EXAMPLE.direct, 10_000);
  assert.equal(BUYER_VALUE_EXAMPLE.agency, 8_500);
  assert.equal(BUYER_VALUE_EXAMPLE.partnerLo, 6_800);
  assert.equal(BUYER_VALUE_EXAMPLE.partnerHi, 7_650);
  assert.equal(PARTNER_VALUE.pay, "15% + a further 10–20% off net");
  assert.match(PARTNER_VALUE.line, /commit to an inventory block/);
  assert.equal(PARTNER_VALUE.fine, "Block size and term set the tier.");
  const partner = AGENCY_TIERS.find((t) => t.key === "exclusive")!;
  assert.equal(partner.pay, PARTNER_VALUE.pay);
  const page = read("../clinichub-media/src/pages/br/agencies.tsx");
  const ui = read("../clinichub-media/src/components/br/agency-showcase.tsx");
  const tap = read("../clinichub-media/src/components/br/trusted-agency-partners.tsx");
  const partnerFaq = AGENCY_FAQ.find((f) => /partner inventory/i.test(f.q))!.a;
  const partnerSurfaces = page + tap + JSON.stringify({ AGENCY_TIERS, PARTNER_VALUE, BUYER_VALUE_EXAMPLE }) + partnerFaq;
  assert.doesNotMatch(partnerSurfaces, /same 10%|same written 10%/);
  assert.doesNotMatch(JSON.stringify({ AGENCY_TIERS, PARTNER_VALUE, BUYER_VALUE_EXAMPLE }) + partnerFaq, /guarantee/i);
  assert.doesNotMatch(ui, /same 10%|same written 10%/);
  assert.match(ui, /data-testid="buyer-value-compare" data-currency-fixed/);
  assert.match(ui + page + tap, /BLOCK_LADDER|PARTNER_VALUE/);
});
