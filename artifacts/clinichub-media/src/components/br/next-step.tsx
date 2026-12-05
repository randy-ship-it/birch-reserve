/**
 * Next-step path (Randy, Nov 20 2026 review: "get companies past the $190–$490 test and into significant media credit").
 *
 * <NextStep>     annotated mock of the ad card on a live hub (DR-HO'S physio or SOLE) beside the $190 / $490 CTAs,
 *                then the mid-tier band. Used after the Monetization Kit, on the intake advertiser path and the media kit.
 * <MidTier>      bigger step: one quoted agency block (from $25K, on an IO). v3 (Dec 2026): sponsorship packs and the
 *                agency client test are retired.
 *
 * Only tiers that already exist: hold-190 / reserve-490 (card, /buy), STARTER_BLOCK (pricing.ts), the quoted agency block,
 * premium $25,000–$1.5M inquire-only. No new prices, no new Stripe prices, nothing charged here.
 * Refund wording is the live /terms line for the $490 category placement; everything else says the IO sets the terms.
 * Copy rules: no counts, never "open/available/unclaimed", no impression/CTR/ROAS guarantees, modelled figures labelled.
 */
import { URGENCY_LINE } from "../../../../api-server/src/lib/overhaul/pilotPath";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, Loader2 } from "lucide-react";
import { Details } from "@/components/br/details";
import { ExclusiveReserveCard, SpendDown } from "@/components/br/inventory-plan";
import { HubMock } from "@/components/br/two-lane";
import { HUB_MOCKS, HUB_KEYS, mockBadgeFor, type HubKey } from "@/lib/hub-mocks";
import { STARTER_BLOCK } from "@/components/br/start-small";
import { trackCta } from "@/lib/track-cta";
import { usePriceText } from "@/lib/currency";
import { MODELLED_PLAN_LABEL } from "@/components/br/modelled";
export { MODELLED_PLAN_LABEL, PlanChip } from "@/components/br/modelled";
import { RATE_SURFACES, fmtUsd } from "../../../../api-server/src/lib/overhaul/pricing";
import { useCurrency } from "@/lib/currency";
import { AGENCY_TEST } from "../../../../api-server/src/lib/twoLane";

export const MID_TIER_LINE = `Agency blocks are quoted on an insertion order. A written ${AGENCY_TEST.cashPct}% agency commission off the published rate card.`;
/** Straight cut of the live /terms reserve-490 line, plus "the IO sets the terms" for everything else. */
export const MID_TIER_REFUND = "Nothing runs until you sign the IO, and the IO sets the refund terms. The $490 category placement is fully refundable until 14 days before the launch date in your IO.";
export const AGENCY_REPORTING_LINE = "UTM and promo-code reporting per clinic layer and surface";

const NAVY = "#0b1f3a";

function withUtm(href: string, where: string, key: string): string {
  const [path, hash] = href.split("#");
  const sep = path!.includes("?") ? "&" : "?";
  return `${path}${sep}utm_source=birchreserve&utm_medium=next-step&utm_campaign=${encodeURIComponent(`${where}-${key}`)}${hash ? `#${hash}` : ""}`;
}

/** 93,750 -> "94K"; 1,250,000 -> "1.3M". Rounded so modelled numbers never look precise. */
function views(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  return `${Math.round(n / 1000)}K`;
}

const surface = (k: "landing" | "dashboard") => RATE_SURFACES.find((s) => s.key === k)!;
/** Straight-line split 50/50 across two non-premium surfaces at the published starter CPM range. */
export function twoSurfaceExample(creditUsd: number) {
  return (["landing", "dashboard"] as const).map((k) => {
    const s = surface(k);
    const half = creditUsd / 2;
    return { key: k, label: k === "landing" ? "Clinic layer home" : "Member dashboard", cpm: s.cpmStarter, lo: (half / s.cpmStarter[1]) * 1000, hi: (half / s.cpmStarter[0]) * 1000, spend: half };
  });
}

/** Live-hub mock with numbered pins (DR-HO'S physio or SOLE, the two live hubs). Legend lives in an expander. */
/** Audit #3 (Randy, Nov 20 2026): always-visible badge + pin legend + DR-HO'S/SOLE toggle. */
export const MOCK_PINS = ["Your ad card, approved by a person", "Live member clinic layer", "Clicks to your site, UTM-tagged"] as const;
export function mockBadge(hub: HubKey): string {
  return mockBadgeFor(hub);
}
export function AnnotatedHubMock({ brand = "", testId = "annotated-hub-mock", initial = "drho" }: { brand?: string; testId?: string; initial?: HubKey }) {
  const [hub, setHub] = useState<HubKey>(initial);
  return (
    <div className="min-w-0" data-testid={testId}>
      <div className="mb-2 flex flex-col gap-2">
        <span className="w-fit rounded-full border border-[#F1D58F] bg-[#FFF4DB] px-2.5 py-1 text-[11px] font-bold text-[#8A5A00]" data-testid="mock-badge">{mockBadge(hub)}</span>
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider" role="group" aria-label="Live clinic layer">
          {HUB_KEYS.map((h) => (
            <button key={h} type="button" aria-pressed={hub === h} onClick={() => setHub(h)} className={`inline-flex min-h-10 shrink-0 items-center whitespace-nowrap rounded-full px-3.5 py-1 ${hub === h ? "bg-[#0b1f3a] text-white" : "bg-white text-foreground/70 ring-1 ring-foreground/15"}`} data-testid={`mock-hub-${h}`}>
              {HUB_MOCKS[h].tab}
            </button>
          ))}
        </div>
      </div>
      <HubMock brand={brand} logo={null} hub={hub} category="Your category" pins badge={mockBadge(hub)} />
      <p className="mt-1.5 text-[11px] text-foreground/55" data-testid="mock-coming-soon">Coming soon: Food &amp; Nutrition clinic layer</p>
      <ol className="mt-2 grid gap-1 text-[12px] text-foreground/75 sm:grid-cols-3" data-testid="annotated-hub-legend">
        {MOCK_PINS.map((p, i) => (
          <li key={p} className="flex items-start gap-1.5">
            <span className="grid size-5 shrink-0 place-items-center rounded-full bg-lime-300 text-[10px] font-black text-[#0b1f3a]" aria-hidden>{i + 1}</span>
            <span><span className="sr-only">{i + 1} </span>{p}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * Mid-tier band. v3 (Dec 2026, pending Randy's OK): the sponsorship packs and the $1K–$5K agency client test are retired.
 * Bigger buys are one quoted agency block (from $25K, on an IO, no public price), the same card as the home order desk.
 */
/** Static annotated sample card on the live SOLE hub, beside the deposit CTAs (Randy t291u). Labelled "Illustrative mock". */
export function DepositMock({ hub = "sole" }: { hub?: HubKey }) {
  return (
    <figure className="w-full max-w-[300px] shrink-0" data-testid="deposit-mock">
      <span className="mb-1.5 inline-block rounded-full border border-[#F1D58F] bg-[#FFF4DB] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#8A5A00]">Illustrative mock</span>
      <HubMock brand="" logo={null} hub={hub} category="Your category" pins badge="Illustrative mock" />
      <figcaption className="mt-1.5 text-[11px] leading-snug text-white/70">Sample card on the live {HUB_MOCKS[hub].name} clinic layer: <b className="text-lime-300">1</b> your card, approved by a person · <b className="text-lime-300">2</b> member clinic layer · <b className="text-lime-300">3</b> UTM-tagged click to your site.</figcaption>
    </figure>
  );
}

export function MidTier({ where, showMock = true }: { where: string; compact?: boolean; kit?: KitPrefill | null; showMock?: boolean }) {
  const C = useCurrency().currency.toUpperCase();
  return (
    <section className="rounded-3xl p-5 text-white md:p-6" style={{ background: NAVY }} data-testid="mid-tier" data-where={where}>
      <div className={showMock ? "flex flex-col gap-4 md:flex-row md:items-center md:justify-between" : ""}>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-lime-300">Next step after your kit or $190 look</p>
          <h3 className="mt-1 font-display text-2xl leading-tight md:text-3xl" data-testid="mid-tier-line">Bigger test? Ask for an agency block.</h3>
          <p className="mt-1 text-[13px] text-white/75">Quoted for your plan, with no card checkout. Your insertion order names the clinic layer, dates and rate before anything runs.</p>
        </div>
        {showMock ? <DepositMock hub="calmjoints" /> : null}
      </div>
      <div className="mt-4"><ExclusiveReserveCard where={where} /></div>
      <div className="mt-3"><SpendDown dark testId="mid-tier-spend-down" /></div>
      <Details dark label="Agency terms and view blocks" testId="mid-tier-details">
        <p data-testid="mid-tier-agency-terms">{MID_TIER_LINE} One IO per client. {AGENCY_REPORTING_LINE}.</p>
        <p data-testid="mid-tier-refund">{MID_TIER_REFUND}</p>
        <p>View block: from {fmtUsd(STARTER_BLOCK.startingUsd)} {C} for 100K modelled views. <a href={withUtm("/?inquire=pack&block=100000&surfaces=landing#quick-buy", where, "block")} className="font-semibold text-lime-300 underline underline-offset-2" data-testid="mid-tier-block-cta">Request a block</a></p>
        <p>Bigger buys: agency blocks from $25K are quoted on an insertion order, and premium slots are by invoice. <a href={withUtm("/intake", where, "agency_block")} className="font-semibold text-lime-300 underline underline-offset-2" data-testid="mid-tier-agency-block">Request a quote</a></p>
      </Details>
    </section>
  );
}

/** Refund, checkout and agency terms shared by both NextStep layouts (copy unchanged). */
function NextStepTerms({ open = false }: { open?: boolean }) {
  const body = (
    <>
      <p>$190: 100% credit if you reserve within 7 days, otherwise a cash refund. $490: fully refundable until 14 days before the launch date in your IO.</p>
      <p>Card checkout by Stripe. Upload your ad on the same page. A person approves every order before it runs.</p>
      <p data-testid="next-step-agency-line">Agencies: a written {AGENCY_TEST.cashPct}% off the published rate card · {AGENCY_REPORTING_LINE}.</p>
    </>
  );
  if (open) return <div className="mt-2 space-y-2 text-[14px] leading-relaxed text-foreground/80" data-testid="next-step-details">{body}</div>;
  return (
    <Details label="Refunds, checkout and agencies" testId="next-step-details">{body}</Details>
  );
}


/**
 * Next step after the kit: live-hub mock beside ONE primary button ($190 look) and a text link ($490), then the
 * mid-tier band. `yieldToPostKit`: the page-level copy on /intake hides once the post-kit copy mounts (never two on a page).
 */
const POST_KIT_EVENT = "birch:post-kit-next" as const;
export function NextStep({ where, brand = "", anchor = true, yieldToPostKit = false, showMock = true }: { where: string; brand?: string; anchor?: boolean; yieldToPostKit?: boolean; showMock?: boolean }) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    if (where === "post_kit") {
      (window as unknown as Record<string, boolean>).__birchPostKit = true;
      window.dispatchEvent(new Event(POST_KIT_EVENT));
      return () => { (window as unknown as Record<string, boolean>).__birchPostKit = false; };
    }
    if (!yieldToPostKit) return;
    if ((window as unknown as Record<string, boolean>).__birchPostKit) setHidden(true);
    const on = () => setHidden(true);
    window.addEventListener(POST_KIT_EVENT, on);
    return () => window.removeEventListener(POST_KIT_EVENT, on);
  }, [where, yieldToPostKit]);
  const lookPrice = usePriceText()("$190 CAD");
  if (hidden) return null;
  return (
    <section id={anchor ? "next-step" : undefined} className="scroll-mt-20" data-testid="next-step" data-where={where}>
      <h2 className="font-display text-3xl leading-tight text-[#0b1f3a] md:text-4xl">{showMock ? "See it on a live clinic layer first." : "Start with a 7-day look."}</h2>
      <div className={`mt-4 grid grid-cols-[minmax(0,1fr)] items-center gap-5 ${showMock ? "md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] md:items-stretch lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]" : "md:grid-cols-2 md:items-stretch md:gap-8"}`}>
        {showMock ? <AnnotatedHubMock brand={brand} initial="drho" /> : null}
        <div className={showMock ? "md:flex md:flex-col md:justify-center md:rounded-3xl md:border md:border-foreground/10 md:bg-white md:p-6 md:shadow-sm" : "md:flex md:flex-col md:justify-center"} data-testid="next-step-pay">
          <p className="font-display text-5xl leading-none text-[#0b1f3a]" data-currency-fixed>{lookPrice.split(" ")[0]} <span className="text-lg">{lookPrice.split(" ")[1]}</span></p>
          <p className="mt-2 text-[15px] text-foreground/75">Your ad, live for 7 days.</p>
          <a href={withUtm("/buy?plan=hold-190", where, "look")} onClick={() => trackCta("cta_hold_190", { offer: "hold-190" })} className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-lime-300 px-6 text-base font-bold text-[#0b1f3a] shadow-lg shadow-lime-500/30 hover:bg-[#0b1f3a] hover:text-white sm:w-auto sm:self-start" data-testid="next-step-look">
            Start the $190 look <ArrowRight className="size-5" />
          </a>
          <p className="mt-3 text-sm">
            <a href={withUtm("/buy?plan=reserve-490", where, "reserve")} onClick={() => trackCta("cta_reserve_490", { offer: "reserve-490" })} className="font-semibold text-[#0b1f3a] underline underline-offset-4" data-testid="next-step-reserve">or a $490 category placement</a>
          </p>
          {showMock ? <NextStepTerms /> : null}
        </div>
        {showMock ? null : (
          <aside className="rounded-3xl border border-foreground/10 bg-white p-5 shadow-sm md:p-6" data-testid="next-step-card">
            <p className="text-[11px] font-bold uppercase tracking-wider text-foreground/60">Refunds, checkout and agencies</p>
            <NextStepTerms open />
          </aside>
        )}
      </div>
      <div className="mt-6"><MidTier where={where} showMock={!showMock} /></div>
    </section>
  );
}

/* ------------------------------------------------------------------ post-kit (Randy, Nov 20 2026 9:47 AM ET) */
export type KitPrefill = { brand?: string | null; email?: string | null; website?: string | null; /** What the kit headline calls them (brand, else the site host). */ label?: string | null };

/** Same-origin navigation that also works on the scalehealth.ca mirror (its boot shim maps paths to birchreserve.net). */
function goTo(path: string) {
  const m = (window as { __BR_MIRROR?: { href?: (u: string) => string } }).__BR_MIRROR;
  window.location.assign(m?.href ? m.href(path) : path);
}

/**
 * Kit details -> encrypted /buy prefill token (POST /v1/buy/prefill), then /buy?plan=…&pf=<token>.
 * The email never goes in the URL. If the token call fails, the plain /buy link still works.
 */
export async function openPrefilledBuy(plan: "hold-190" | "reserve-490", kit: KitPrefill, where: string): Promise<void> {
  const base = withUtm(`/buy?plan=${plan}`, where, plan === "hold-190" ? "look" : "reserve");
  try {
    const r = await fetch("/v1/buy/prefill", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: kit.email ?? "", company: kit.brand ?? "", website: kit.website ?? "" }) });
    const j = (await r.json().catch(() => ({}))) as { pf?: string };
    goTo(r.ok && j.pf ? `${base}&pf=${encodeURIComponent(j.pf)}` : base);
  } catch {
    goTo(base);
  }
}

/** Post-kit next step: right under the kit's headline numbers. Mock left, button right; mobile sticky bar. */
export function PostKitNext({ kit, where = "post_kit" }: { kit: KitPrefill; where?: string }) {
  const [busy, setBusy] = useState<"" | "hold-190" | "reserve-490">("");
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
    (window as unknown as Record<string, boolean>).__birchPostKit = true;
    window.dispatchEvent(new Event(POST_KIT_EVENT));
    return () => { (window as unknown as Record<string, boolean>).__birchPostKit = false; };
  }, []);
  const go = (plan: "hold-190" | "reserve-490") => (e: { preventDefault: () => void }) => {
    e.preventDefault();
    if (busy) return;
    setBusy(plan);
    trackCta(plan === "hold-190" ? "cta_hold_190" : "cta_reserve_490", { offer: plan });
    void openPrefilledBuy(plan, kit, where).finally(() => setBusy(""));
  };
  const brand = (kit.brand ?? "").trim();
  const label = (kit.label ?? "").trim() || brand;
  return (
    <section className="rounded-3xl bg-white p-4 md:p-6" data-testid="post-kit-next" data-where={where}>
      <h2 className="font-display text-3xl leading-tight text-[#0b1f3a] md:text-4xl">Your kit is ready. See your ad live.</h2>
      <div className="mt-4 grid items-center gap-5 md:grid-cols-[1.2fr_1fr]">
        <AnnotatedHubMock brand={brand} initial="sole" />
        <div>
          <p className="mb-3 text-[13px] font-semibold text-[#0b1f3a]" data-testid="post-kit-urgency">{URGENCY_LINE}</p>
          <a href={withUtm("/buy?plan=hold-190", where, "look")} onClick={go("hold-190")} className="inline-flex h-14 w-full items-center justify-center gap-2 rounded-full bg-[#0b1f3a] px-7 text-lg font-bold text-white hover:bg-[#13305a] md:w-auto" data-testid="post-kit-look">
            {busy === "hold-190" ? <Loader2 className="size-5 animate-spin" /> : null}Start the $190 look <ArrowRight className="size-5" />
          </a>
          <p className="mt-3 text-[13px] text-foreground/70" data-testid="post-kit-prefill-line">
            {label ? `Prefilled for ${label}. ` : "Prefilled from your kit. "}100% credit toward $490 within 7 days, otherwise refunded.
          </p>
        </div>
      </div>
      {/* BR-81 (Randy, Nov 27 2026 "push this!"): one primary step ($190 look); everything else one tap away. */}
      <Details label="More ways to buy" testId="post-kit-more">
        <p className="text-sm">
          <a href={withUtm("/buy?plan=reserve-490", where, "reserve")} onClick={go("reserve-490")} className="font-semibold text-[#0b1f3a] underline underline-offset-4" data-testid="post-kit-reserve">$490 category placement</a>
          <span className="text-foreground/60"> · 100% media credit</span>
        </p>
        <div className="mt-3"><MidTier where={where} kit={kit} showMock={false} /></div>
      </Details>
      {/* Mobile: one sticky bar with the same single step, portalled to <body> so no transformed ancestor (Scale skin) breaks `fixed`. The chat/voice dock lifts above it (randy-chat.tsx --birch-dock-bottom). */}
      {mounted ? createPortal(
      <div className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-2 border-t border-foreground/10 bg-white/95 px-3 pb-[calc(env(safe-area-inset-bottom)+8px)] pt-2 shadow-[0_-8px_24px_-12px_rgba(7,26,57,0.35)] backdrop-blur md:hidden" data-testid="post-kit-sticky">
        <a href={withUtm("/buy?plan=hold-190", where, "look")} onClick={go("hold-190")} className="inline-flex h-11 flex-1 items-center justify-center rounded-full bg-[#0b1f3a] text-sm font-bold text-white" data-testid="post-kit-sticky-look">Start the $190 look</a>
      </div>,
        document.body,
      ) : null}
      <div className="h-16 md:hidden" aria-hidden />
    </section>
  );
}
