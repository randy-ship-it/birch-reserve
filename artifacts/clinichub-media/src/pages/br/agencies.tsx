import { useEffect, type ReactNode } from "react";
import { ArrowRight, ChevronDown, Download, FileText, LayoutGrid, Store, UserRound } from "lucide-react";
import { isScaleSkin, skinText } from "@/lib/siteSkin";
import { LeadForm } from "@/components/br/lead-form";
import { PulseCheckCard } from "@/components/br/pulse-check";
import { KitEntry } from "@/components/br/pilot-path";
import { SeeYourAd } from "@/components/br/see-your-ad";
import { AgencyDiscountExample, AgencyRateCardModel, BlockLadder, BuyerValueCompare, BuyPaths, ExclusivePerks, GoalPlanner, InventoryCanister, InventorySpec, IoProcess, ListPriceLine, PlainTerms } from "@/components/br/agency-showcase";
import { AGENCY_FAQ } from "../../../../api-server/src/lib/overhaul/agencyShowcase";
import { RESERVE_HREF, lookHref } from "@/components/br/pricing";
import { Cta, Eyebrow, Faq, H1, H2, JsonLd, Section, usePageMeta } from "@/components/br/ui";

/**
 * /agencies (Randy, Nov 24 2026; Nov 25: industry-standard 15% agency commission off gross + committed-block tiers).
 * Dec 10 2026 (Randy: "why did we make agency page less enticing? make smartest move there and push"): the page now leads
 * with what an agency gets, a low-risk client test path ($190 look, $490 placement), a clear quote path for blocks from
 * $25K CAD on an insertion order, and two example PDFs to forward. Detail stays folded. No call CTA, no public block price.
 * The older small-test tiers stay retired (v3 pricing).
 */

const LOOK_HREF = "/buycalc?sku=hold-190#reserve";

/** Public downloads. Example data on a fictional brand, served from the site's public assets. */
const EXAMPLE_DOCS = [
  {
    href: "/examples/Birch-Reserve-Campaign-Report-EXAMPLE-v3.pdf",
    cover: "/examples/agency-example-report-cover.webp",
    label: "Example report",
    title: "The report your client receives",
    line: "Summary, line-by-line delivery, creative notes and next steps for a $25,000 CAD agency block. Six pages.",
    testId: "agency-pdf-report",
  },
  {
    href: "/examples/Birch-Reserve-Sample-Buy-IO-and-Media-Plan-EXAMPLE-v3.pdf",
    cover: "/examples/agency-example-io-cover.webp",
    label: "Example IO and media plan",
    title: "The paperwork before anything runs",
    line: "The insertion order and media plan for the same block: placements, markets, flight dates and terms. Five pages.",
    testId: "agency-pdf-io",
  },
] as const;

/** What an agency can forward to a client today. Existing public pages and the two example PDFs. */
const FORWARD_KIT = [
  { href: EXAMPLE_DOCS[0].href, t: "Example report (PDF)", d: "A sample end-of-flight report on a fictional brand." },
  { href: EXAMPLE_DOCS[1].href, t: "Example IO and media plan (PDF)", d: "A sample insertion order and media plan for a $25,000 CAD block." },
  { href: "/media-kit", t: "Media kit", d: "The published rate card, placements and terms." },
  { href: "/sample-io", t: "Sample IO", d: "What your client signs before anything runs." },
  { href: "/audiences", t: "Audience insights", d: "Who the clinic layers reach. Measured, modelled and estimated figures, labelled." },
  { href: "/terms", t: "Terms", d: "Credit, refunds and cancellation in writing." },
  { href: "/media-buyers", t: "For media buyers", d: "How Birch fits next to programmatic, paid social and retail media." },
];

/** Where the client's creative runs. Plain descriptions, no counts. */
const PLACES = [
  { icon: LayoutGrid, t: "Clinic layer pages", d: "Co-branded Scale Health pages on scalehealth.ca, where a brand's own customers land right after they buy or book." },
  { icon: Store, t: "In-store retail micro-hubs", d: "Small clinic layers inside partner shops: shelf, counter and wall placements next to the products people are already buying." },
  { icon: UserRound, t: "Member touchpoints", d: "The member dashboard and post-purchase moments, where an offer feels like part of the visit." },
] as const;

/** Why an agency would use it. Short, no metrics. */
const PROMISES = [
  { k: "Their creative", d: "Your client's own ad, placed by hand and approved on the IO." },
  { k: "Your commission", d: "15% agency commission off the rate card. You set your own resale price, and we do not undercut an agency's client." },
  { k: "Reports you can forward", d: "Aggregate views and clicks per placement, tracked on your UTMs." },
] as const;

/** Same hero CTAs at both breakpoints. */
function HeroCtas({ className }: { className?: string }) {
  return (
    <div className={className}>
      <Cta href="#talk" testId="agency-cta-io">Request a quote</Cta>
      <a href={LOOK_HREF} className="text-sm font-semibold text-[#0b1f3a] underline underline-offset-4" data-testid="agency-cta-look">Try it for a client · $190 CAD</a>
      <a href="#proof" className="text-sm text-[#0b1f3a]/70 underline underline-offset-4" data-testid="agency-cta-proof">See an example report</a>
    </div>
  );
}

/** One expandable detail row. Native <details>, so it works without JS; opens itself when the URL hash names it. */
function Fold({ id, title, sub, children }: { id: string; title: string; sub: string; children: ReactNode }) {
  return (
    <details id={id} className="group scroll-mt-24 border-b border-[#0b1f3a]/15" data-testid={`fold-${id}`}>
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block font-display text-xl leading-tight text-[#0b1f3a] md:text-2xl">{title}</span>
          <span className="mt-0.5 block text-[13px] text-foreground/60">{sub}</span>
        </span>
        <ChevronDown className="size-5 shrink-0 text-[#0b1f3a] transition group-open:rotate-180" aria-hidden />
      </summary>
      <div className="pb-8 pt-2">{children}</div>
    </details>
  );
}

/** The agency offer at a glance: the three numbers an agency cares about. */
function OfferPanel() {
  const rows = [
    { big: "15%", t: "Agency commission", d: "Off the published rate card, written into every insertion order. You set your own resale price." },
    { big: "$190", sub: "CAD", t: "A 7-day look for a client", d: "A low-risk way to see the placement in market before a bigger commitment." },
    { big: "$25K+", sub: "CAD", t: "Agency blocks, quoted", d: "Fixed flight dates, makegoods and an insertion order. No public rate card." },
  ] as const;
  return (
    <div className="overflow-hidden rounded-sm bg-[#0b1f3a] text-white shadow-[0_24px_60px_-30px_rgba(11,31,58,0.7)]" data-testid="agency-offer">
      <div className="flex items-center justify-between border-b border-white/15 px-6 py-4">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/65">The agency offer</p>
        <span className="h-1.5 w-10 bg-lime-300" aria-hidden />
      </div>
      <ul className="divide-y divide-white/15">
        {rows.map((r) => (
          <li key={r.t} className="grid grid-cols-[7rem_1fr] items-center gap-4 px-6 py-5 sm:grid-cols-[9rem_1fr]">
            <p className="font-display text-4xl leading-none text-lime-300 sm:text-5xl">
              {r.big}
              {"sub" in r ? <span className="mt-1.5 block text-[11px] font-semibold uppercase tracking-[0.14em] text-white/60">{r.sub}</span> : null}
            </p>
            <div>
              <p className="font-display text-xl leading-tight">{r.t}</p>
              <p className="mt-1 text-[13px] leading-snug text-white/70">{r.d}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function BrAgencies() {
  usePageMeta(
    "For agencies & brokers | Birch Reserve",
    "Premium placement for your clients inside Scale Health, with 15% agency commission. Prove it with a $190 CAD 7-day look, then request a quote for an agency block from $25K CAD on an insertion order. Example report and IO to download.",
  );
  // Deep links (/agencies#plain-terms) open the fold they name before the layout scrolls to it.
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    const el = id ? document.getElementById(id) : null;
    if (el instanceof HTMLDetailsElement) el.open = true;
  }, []);
  const forwardUrl = isScaleSkin() ? "scalehealth.ca/intake/_m/agencies#plain-terms" : "birchreserve.net/agencies#plain-terms";
  return (
    <div data-testid="br-agencies">
      <JsonLd data={{ "@context": "https://schema.org", "@type": "Service", name: "Birch Reserve agency placements", provider: { "@type": "Organization", name: "Birch Reserve" }, areaServed: ["CA", "US"], serviceType: "Retail media / post-purchase advertising", url: "https://birchreserve.net/agencies" }} />

      {/* 1. Hero: the offer first. */}
      <Section pad="hero" className="border-b border-[#0b1f3a]/10">
        <div className="grid items-center gap-8 md:gap-12 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16">
          <div className="max-w-3xl">
            <Eyebrow>For agencies &amp; media buyers</Eyebrow>
            <H1>Premium placement for your clients, inside Scale Health.</H1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground md:text-lg" data-testid="agency-hero-sub">
              Your client&apos;s creative, shown to health and wellness customers right after they buy or book. Quick to test, simple to quote, easy to report.
            </p>
            <HeroCtas className="mt-8 flex flex-col items-start gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-6" />
          </div>
          <div className="min-w-0" data-testid="agency-hero-offer">
            <OfferPanel />
          </div>
        </div>
        <ul className="mt-12 grid gap-px border border-[#0b1f3a]/15 bg-[#0b1f3a]/15 sm:grid-cols-3" data-testid="agency-benefits" aria-label={skinText("Why agencies use Birch")}>
          {PROMISES.map((p) => (
            <li key={p.k} className="bg-background p-5">
              <p className="font-display text-xl leading-tight text-[#0b1f3a]">{p.k}</p>
              <p className="mt-1 text-[13px] leading-snug text-foreground/65">{p.d}</p>
            </li>
          ))}
        </ul>
      </Section>

      {/* 2. Where the ad runs. */}
      <Section id="where">
        <div className="max-w-3xl">
          <Eyebrow>Where it runs</Eyebrow>
          <H2>Three places your client is seen.</H2>
          <p className="mt-3 text-sm text-muted-foreground">All inside Scale Health, where people are already buying and booking care. Nothing runs on the open web.</p>
        </div>
        <ul className="mt-10 grid gap-6 md:grid-cols-3" data-testid="agency-proof">
          {PLACES.map((p, i) => (
            <li key={p.t} className="border-t-2 border-[#0b1f3a] pt-5">
              <div className="flex items-center justify-between">
                <span className="flex size-11 items-center justify-center rounded-full bg-lime-200 text-[#0b1f3a]"><p.icon className="size-5" aria-hidden /></span>
                <span className="font-display text-2xl text-[#0b1f3a]/25">0{i + 1}</span>
              </div>
              <h3 className="mt-5 font-display text-2xl leading-tight text-[#0b1f3a]">{p.t}</h3>
              <p className="mt-2 text-sm leading-relaxed text-foreground/70">{p.d}</p>
            </li>
          ))}
        </ul>
      </Section>

      {/* 3. Interactive mock (existing component). */}
      <Section tone="soft" id="see-it">
        <div className="max-w-3xl">
          <Eyebrow>Sample placement</Eyebrow>
          <H2>Drop in a client&apos;s brand. See it in place.</H2>
          <p className="mt-3 text-sm text-muted-foreground">Type the brand or add a logo. An illustrative mock on a real clinic layer page; nothing is uploaded.</p>
        </div>
        <div className="mt-8">
          <SeeYourAd testId="agency-see-your-ad" />
        </div>
      </Section>

      {/* 4. How a client starts: card tests, then a quoted block. */}
      <Section id="start">
        <div className="max-w-3xl">
          <Eyebrow>Prove it for a client</Eyebrow>
          <H2>Start small by card. Scale on an insertion order.</H2>
          <p className="mt-3 text-sm text-muted-foreground">Two fast ways to test a client, and one quote path for blocks. Pick the one that fits the brief.</p>
        </div>
        <div className="mt-10 grid gap-5 lg:grid-cols-3" data-testid="agency-paths">
          <div className="flex flex-col border border-[#0b1f3a]/20 bg-background p-6" data-testid="agency-path-look">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-foreground/55">Step 1 · Look</p>
            <p className="mt-4 font-display text-5xl leading-none text-[#0b1f3a]">$190 <span className="text-sm font-sans font-semibold uppercase tracking-[0.12em] text-foreground/55">CAD</span></p>
            <h3 className="mt-4 font-display text-2xl leading-tight text-[#0b1f3a]">7-day look</h3>
            <p className="mt-2 flex-1 text-sm leading-relaxed text-foreground/70">See a client&apos;s category in market for a week. It moves in full to the $490 CAD category placement within 7 days, or it is refunded.</p>
            <Cta href={LOOK_HREF} variant="line" className="mt-6 w-full" testId="agency-path-look-cta">Start a 7-day look</Cta>
          </div>
          <div className="flex flex-col border border-[#0b1f3a]/20 bg-background p-6" data-testid="agency-path-placement">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-foreground/55">Step 2 · Placement</p>
            <p className="mt-4 font-display text-5xl leading-none text-[#0b1f3a]">$490 <span className="text-sm font-sans font-semibold uppercase tracking-[0.12em] text-foreground/55">CAD</span></p>
            <h3 className="mt-4 font-display text-2xl leading-tight text-[#0b1f3a]">Category placement</h3>
            <p className="mt-2 flex-1 text-sm leading-relaxed text-foreground/70">A shared category placement for one client. It is media credit, refundable until 14 days before the launch date on the IO.</p>
            <Cta href={RESERVE_HREF} variant="ink" className="mt-6 w-full" testId="agency-path-placement-cta">Place for a client</Cta>
          </div>
          <div className="flex flex-col border border-[#0b1f3a] bg-lime-100 p-6" data-testid="agency-path-block">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#0b1f3a]/65">Step 3 · Block</p>
            <p className="mt-4 font-display text-5xl leading-none text-[#0b1f3a]">$25K+ <span className="text-sm font-sans font-semibold uppercase tracking-[0.12em] text-[#0b1f3a]/60">CAD</span></p>
            <h3 className="mt-4 font-display text-2xl leading-tight text-[#0b1f3a]">Agency block</h3>
            <p className="mt-2 flex-1 text-sm leading-relaxed text-[#0b1f3a]/75">Quoted on an insertion order, with 15% agency commission, fixed flight dates and makegoods. We reply in writing with a draft IO.</p>
            <Cta href="#talk" variant="ink" className="mt-6 w-full" testId="agency-path-block-cta">Request a quote</Cta>
          </div>
        </div>
      </Section>

      {/* 5. The commission, visual: one tank, three buyers (Randy t543u canister kept). */}
      <Section tone="soft" id="model">
        <div className="grid items-center gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
          <div>
            <Eyebrow>How buying works</Eyebrow>
            <H2>One rate card. The standard 15% for&nbsp;agencies.</H2>
            <p className="mt-3 max-w-md text-sm text-muted-foreground">One inventory. Direct buyers, agencies and partners each draw from the same tank. You set the resale price; committed blocks earn a further step down.</p>
          </div>
          <div className="min-w-0" data-testid="agency-hero-canister">
            <InventoryCanister compact />
          </div>
        </div>
        <div className="mt-10 space-y-6">
          <ListPriceLine />
          <BuyerValueCompare />
          <ExclusivePerks />
        </div>
      </Section>

      {/* 6. Downloadable proof. */}
      <Section tone="ink" id="proof">
        <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
          <div className="max-w-md">
            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-background/60">Proof to forward</p>
            <H2>See what your client gets before you buy.</H2>
            <p className="mt-4 text-sm leading-relaxed text-background/70">Two real documents, built on a fictional brand and labelled as example data. Send them to a client or a planner as they are.</p>
            <ul className="mt-6 space-y-2 text-[13px] text-background/80">
              {["Delivery by line, placement and market", "Creative notes and what to test next", "IO terms, flight dates and cancellation window"].map((t) => (
                <li key={t} className="flex gap-2"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-lime-300" aria-hidden />{t}</li>
              ))}
            </ul>
            <p className="mt-6 text-[13px] text-background/60">Prefer to read it on the page? <a href="/sample-io" className="underline underline-offset-4 hover:text-background">See the sample IO</a>.</p>
          </div>
          <ul className="grid gap-6 sm:grid-cols-2" data-testid="agency-examples">
            {EXAMPLE_DOCS.map((d) => (
              <li key={d.href} className="group flex flex-col bg-background text-foreground">
                <a href={d.href} download data-testid={d.testId} className="block overflow-hidden bg-[#0b1f3a]/5 p-5">
                  <img src={d.cover} alt={`${d.label}, first page`} width={620} height={802} loading="lazy" className="mx-auto w-full max-w-[220px] shadow-[0_14px_32px_-14px_rgba(11,31,58,0.55)] transition duration-300 group-hover:-translate-y-1" />
                </a>
                <div className="flex flex-1 flex-col p-5">
                  <p className="inline-flex w-fit items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#0b1f3a]/70"><FileText className="size-3.5" aria-hidden />{d.label} · PDF</p>
                  <h3 className="mt-2 font-display text-xl leading-tight text-[#0b1f3a]">{d.title}</h3>
                  <p className="mt-2 flex-1 text-[13px] leading-snug text-foreground/65">{d.line}</p>
                  <a href={d.href} download className="mt-4 inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-[#0b1f3a] underline underline-offset-4">
                    <Download className="size-4" aria-hidden /> Download {d.label.toLowerCase()}
                  </a>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </Section>

      {/* 7. The detail, folded. */}
      <Section id="details">
        <Eyebrow>The details</Eyebrow>
        <H2>Everything a client will ask. Folded.</H2>
        <div className="mt-6 border-t border-[#0b1f3a]/15">
          <Fold id="rate-card-rules" title="Rate card rules" sub="Who pays what, who sets the resale price, and how committed tiers work">
            <AgencyRateCardModel />
            <p className="mt-6 text-xs text-muted-foreground">Nothing runs until the insertion order names the clinic layer, placement and flight dates. Full terms on <a className="underline underline-offset-2" href="/terms">/terms</a>.</p>
          </Fold>
          <Fold id="payouts" title="The 15% commission, worked out" sub="An illustrative $10,000 example off the gross rate card">
            <AgencyDiscountExample />
          </Fold>
          <Fold id="two-ways-to-buy" title="Card or insertion order" sub="Self-serve from $190 CAD, or a quoted agency block from $25K CAD">
            <BuyPaths reserveHref={RESERVE_HREF} lookHref={lookHref("agencies_paths_look")} />
          </Fold>
          <Fold id="blocks" title="Blocks, flights and makegoods" sub="Fixed dates, a standard cancellation window and makegoods on every block">
            <BlockLadder />
          </Fold>
          <Fold id="spec-sheet" title="Spec sheet" sub="Four placements, public starting rates">
            <InventorySpec />
          </Fold>
          <Fold id="brief-to-live" title="From brief to live" sub="Six steps. Nothing runs before the IO.">
            <IoProcess />
          </Fold>
          <Fold id="plain-terms" title="In plain terms" sub="Five answers to forward to a client">
            <p className="mb-4 text-sm text-muted-foreground">
              {skinText("What Birch Reserve is, the moment it reaches, where the figures come from, what gets reported and how a test starts. Forward as is:")}{" "}
              <a href="/agencies#plain-terms" className="break-all underline underline-offset-2" data-testid="plain-terms-link">{forwardUrl}</a>
            </p>
            <PlainTerms />
          </Fold>
          <Fold id="plan-by-goal" title="Plan by goal" sub="Match a client brief to the placement that fits">
            <GoalPlanner />
            <p className="mt-4 text-sm text-muted-foreground" data-testid="agency-media-buyers-link">
              Client already runs display, retargeting or paid social? <a className="underline underline-offset-2" href="/media-buyers#display-mix">{skinText("See how Birch sits next to that mix")}</a>.
            </p>
          </Fold>
          <Fold id="pulse" title="Not sure of the fit? Rapid pulse check" sub="Describe your client base and we point you to the right placement">
            <div className="max-w-xl">
              <PulseCheckCard className="min-w-0" />
            </div>
          </Fold>
          <Fold id="forward-kit" title="Forward-ready kit" sub="Example report, example IO, media kit, terms">
            <ul className="divide-y divide-border border-y border-border" data-testid="agency-forward-kit">
              {FORWARD_KIT.map((f) => (
                <li key={f.href}>
                  <a href={f.href} className="flex flex-col gap-1 py-4 hover:underline sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                    <span className="font-display text-xl">{f.t}</span>
                    <span className="text-sm text-muted-foreground sm:text-right">{skinText(f.d)}</span>
                  </a>
                </li>
              ))}
            </ul>
          </Fold>
        </div>
      </Section>

      {/* 8. Quote request. */}
      <Section tone="soft" id="talk" className="scroll-mt-24">
        <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <H2>Request a quote for a client.</H2>
            <p className="mt-4 text-sm text-muted-foreground">Agency blocks, upfront blocks and partner access all come here. We reply in writing within one business day with clinic layer fit, flight dates and a draft insertion order.</p>
            <p className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-[#0b1f3a]">15% agency commission on every block <ArrowRight className="size-4" aria-hidden /></p>
          </div>
          <LeadForm
            kind="agency_inquiry"
            testId="form-agency"
            submitLabel="Send"
            done={<p>Thanks. We&apos;ll reply in writing with clinic layer fit and a draft insertion order.</p>}
            fields={[
              { name: "email", label: "Work email", type: "email", required: true },
              { name: "company", label: "Agency", required: true },
              { name: "test_budget", label: "What are you after?", type: "select", options: ["Agency block (from $25K, quoted)", "Upfront block ($25,000–$1.5M USD)", "Partner access", "Not sure yet"] },
            ]}
          />
        </div>
      </Section>
      <Section>
        {/* FAQPage JSON-LD for /agencies is emitted once, server-side (seo.ts), with the plain-terms answers. */}
        <Faq items={AGENCY_FAQ.map((f) => ({ q: skinText(f.q), a: skinText(f.a) }))} schema={false} />
      </Section>
      {/* The free-kit strip stays on every buyer page, moved to the end so the hero keeps one CTA. */}
      <KitEntry from="agencies" />
    </div>
  );
}
