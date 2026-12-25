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
 * Dec 11 2026 (BR-99, Randy t690u "more believable and high converting"): the quote path is now the agency pilot ladder
 * Randy sized on his Dec 10 calls (flexible spend-down, negotiated CPM or CPC billed in
 * the ad system), the 15% reads as included in the total and earned on delivered spend only (BR-98, PR #510), and the
 * forward-ready PDFs are the v4 example set in /public/pilot. Card buys stay $190 / $490 CAD.
 * Dec 11 2026 PM (Randy, voice: "we don't want to only sell tiny amounts ... Minimum blocks ... 25K"): agency blocks start
 * at a $25K CAD minimum and the ladder teases bigger commitments ($25K, $50K, $100K+ multi-brand). /pilot is untouched.
 */

const LOOK_HREF = "/buycalc?sku=hold-190#reserve";

/** Public downloads. Example data on a fictional brand, served from the site's public assets. */
const EXAMPLE_DOCS = [
  {
    href: "/pilot/birch-reserve-sample-campaign-report.pdf",
    cover: "/pilot/covers/birch-reserve-sample-campaign-report.webp",
    label: "Example report",
    title: "The report your client receives",
    line: "Delivery, clicks, pacing and results by hub and placement, straight from the ad system. Example data on a fictional brand.",
    testId: "agency-pdf-report",
  },
  {
    href: "/pilot/birch-reserve-sample-io-media-plan.pdf",
    cover: "/pilot/covers/birch-reserve-sample-io-media-plan.webp",
    label: "Example IO and media plan",
    title: "The paperwork before anything runs",
    line: "Placements, negotiated rates, flight dates, the 15% commission line and the spend-down terms. Example data.",
    testId: "agency-pdf-io",
  },
] as const;

/**
 * The agency block ladder (Randy, Dec 11 2026 call: "Minimum blocks ... 25K"). $25K and $50K mirror the v4 example PDFs in
 * /public/pilot (flight, placement types, hubs). $100K+ is quoted: multi-brand or annual, on the same IO terms.
 */
type Block = { key: string; amount: string; kicker: string; flight: string; scope: string; line: string; pdf?: string; cover?: string; featured?: boolean };
const PILOTS: readonly Block[] = [
  { key: "25k", amount: "$25K", kicker: "Minimum agency block", flight: "8 weeks", scope: "2 to 3 placement types · 2 to 4 hubs · 1 to 2 categories", line: "The floor for an agency block. Enough lines to compare placements and move budget to what delivers.", pdf: "/pilot/birch-reserve-pilot-buy-25k.pdf", cover: "/pilot/covers/birch-reserve-pilot-buy-25k.webp" },
  { key: "50k", amount: "$50K", kicker: "Committed block", flight: "12 weeks", scope: "3 to 4 placement types · 3 to 6 hubs · 2 to 3 categories", line: "A full quarter across categories, with a written read at the end.", pdf: "/pilot/birch-reserve-pilot-buy-50k.pdf", cover: "/pilot/covers/birch-reserve-pilot-buy-50k.webp", featured: true },
  { key: "100k", amount: "$100K+", kicker: "Multi-brand and annual blocks", flight: "Custom flight", scope: "Several brands or categories on one IO · category hold · priority inventory toggles · negotiated rate floor", line: "For agencies placing a roster of brands, or one brand for the year. Quoted on the same terms." },
];

/** What every pilot carries. Each line is something the ad system or the IO does today. */
const PILOT_TERMS = [
  { t: "Negotiated CPM or CPC", d: "Your agreed rate is set per campaign or placement and billed by the ad system." },
  { t: "Flexible spend-down", d: "Even pacing, pause on request, top up or release budget. Every change is logged." },
  { t: "Inventory toggles", d: "Opt in to moves onto equal or lower priced placements. Hubs are named on the IO." },
  { t: "Block ahead, negotiate down", d: "Reserve budget before the flight and agree the price on the order." },
] as const;

/** What an agency can forward to a client today. Existing public pages and the two example PDFs. */
const FORWARD_KIT = [
  { href: EXAMPLE_DOCS[0].href, t: "Example report (PDF)", d: "A sample end-of-flight report on a fictional brand." },
  { href: EXAMPLE_DOCS[1].href, t: "Example IO and media plan (PDF)", d: "A sample insertion order and media plan. Example data." },
  { href: "/pilot/birch-reserve-pilot-buy-25k.pdf", t: "Example $25K block (PDF)", d: "What a $25,000 CAD minimum block includes, and how it spends down." },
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
  { k: "Your commission", d: "15%, included in the total and earned on delivered spend only. You set your own resale price, and we do not undercut an agency's client." },
  { k: "Reports you can forward", d: "Impressions, clicks and pacing by hub and placement from our own ad server, plus your UTMs." },
] as const;

/** Same hero CTAs at both breakpoints. */
function HeroCtas({ className }: { className?: string }) {
  return (
    <div className={className}>
      <Cta href="#talk" testId="agency-cta-io">Request a block quote</Cta>
      <a href={LOOK_HREF} className="text-sm font-semibold text-[#0b1f3a] underline underline-offset-4" data-testid="agency-cta-look">Test a client by card · $190 CAD</a>
      <a href="#pilots" className="text-sm text-[#0b1f3a]/70 underline underline-offset-4" data-testid="agency-cta-proof">See agency blocks</a>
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
    { big: "15%", t: "Agency commission", d: "Included in the total, not added on top. Earned on delivered spend only, tracked per campaign." },
    { big: "$190", sub: "or $490 CAD", t: "Client tests, by card", d: "A 7-day look or a category placement. Media credit, refundable until 14 days before launch." },
    { big: "$25K+", sub: "CAD", t: "Agency blocks, minimum $25K", d: "Negotiated CPM or CPC, flexible spend-down, written on an IO. Multi-brand blocks from $100K." },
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
    "Premium placement for your clients inside Scale Health. Test by card at $190 or $490 CAD, then take out an agency block from a $25K CAD minimum ($50K committed, $100K+ multi-brand) with negotiated CPM or CPC and 15% agency commission included. Example blocks, report and IO to download.",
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

      {/* Top callout clarifying that The Birch, Rosedale is request-only with zero public rate card */}
      <div className="border-b border-[#94A3B8]/35 bg-[#FAF9F6]" data-testid="agencies-the-birch-banner">
        <div className="container mx-auto flex max-w-6xl flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5 text-sm text-[#0F172A]">
            <span className="mt-1.5 size-2 shrink-0 rounded-full bg-[#00B863]" aria-hidden="true" />
            <p className="leading-snug">
              <span className="font-semibold">The Birch, Rosedale (print &amp; digital local circular):</span>{" "}
              <span className="text-[#64748B]">
                Sponsorships are request-only with zero public rate card. The agency terms and self-serve pricing below apply to the Birch Reserve clinic-layer ad network.
              </span>
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            <a
              href="/thebirch/media-kit"
              rel="nofollow"
              data-testid="agencies-birch-media-kit"
              className="inline-flex min-h-9 items-center rounded-full border border-[#94A3B8]/70 bg-white px-4 text-xs font-semibold text-[#0F172A] transition-colors hover:border-[#0F172A] hover:bg-[#0F172A] hover:text-white"
            >
              View Media Kit
            </a>
            <a
              href="/thebirch/rosedale/request"
              rel="nofollow"
              data-testid="agencies-birch-request"
              className="inline-flex min-h-9 items-center gap-1 rounded-full bg-[#0F172A] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#00B863]"
            >
              Request a Place <span aria-hidden="true">→</span>
            </a>
          </div>
        </div>
      </div>

      {/* 1. Hero: the offer first. */}
      <Section pad="hero" className="border-b border-[#0b1f3a]/10">
        <div className="grid items-center gap-8 md:gap-12 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16">
          <div className="max-w-3xl">
            <Eyebrow>For agencies &amp; media buyers</Eyebrow>
            <H1>Premium placement for your clients, inside Scale Health.</H1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground md:text-lg" data-testid="agency-hero-sub">
              Your client&apos;s ad, inside the private health and wellness pages brands and clinics give their own customers, right after they buy or book. Served, billed and reported by our own ad system.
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

      {/* 4. Agency blocks first ($25K CAD minimum, Randy Dec 11 call), then quick client tests by card. */}
      <Section id="start">
        <div id="pilots" className="scroll-mt-24" data-testid="agency-pilots">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#0b1f3a] pb-4">
            <div>
              <Eyebrow>Agency blocks · quoted on an IO</Eyebrow>
              <H2>Blocks from $25K. Built to scale.</H2>
            </div>
            <p className="text-[13px] text-foreground/60">$25K CAD minimum. Totals include the 15% commission. Example PDFs use example data.</p>
          </div>
          <ul className="mt-6 grid gap-5 lg:grid-cols-3" data-testid="agency-path-block">
            {PILOTS.map((p) => (
              <li key={p.key} className={`flex flex-col border bg-background ${p.featured ? "border-[#0b1f3a] shadow-[0_18px_40px_-28px_rgba(11,31,58,0.6)]" : "border-[#0b1f3a]/20"}`} data-testid={`agency-pilot-${p.key}`}>
                <div className={`flex items-start justify-between gap-4 p-6 ${p.featured ? "bg-lime-100" : p.pdf ? "" : "bg-[#0b1f3a] text-white"}`}>
                  <div>
                    <p className={`text-[11px] font-semibold uppercase tracking-[0.2em] ${p.pdf ? "text-[#0b1f3a]/65" : "text-lime-300"}`}>{p.kicker}</p>
                    <p className={`mt-3 font-display text-5xl leading-none ${p.pdf ? "text-[#0b1f3a]" : "text-white"}`}>{p.amount} <span className={`font-sans text-sm font-semibold uppercase tracking-[0.12em] ${p.pdf ? "text-[#0b1f3a]/55" : "text-white/60"}`}>CAD</span></p>
                    <p className={`mt-3 text-[13px] font-semibold ${p.pdf ? "text-[#0b1f3a]" : "text-white/85"}`}>{p.flight}</p>
                  </div>
                  {p.pdf && p.cover ? (
                    <a href={p.pdf} download className="block w-16 shrink-0 sm:w-20" aria-label={`Download the example ${p.amount} CAD block (PDF)`}>
                      <img src={p.cover} alt="" width={720} height={932} loading="lazy" className="w-full border border-[#0b1f3a]/10 shadow-[0_10px_24px_-12px_rgba(11,31,58,0.5)]" />
                    </a>
                  ) : null}
                </div>
                <div className="flex flex-1 flex-col border-t border-[#0b1f3a]/10 p-6">
                  <p className="text-sm leading-relaxed text-foreground/75">{p.line}</p>
                  <p className="mt-3 text-[12px] leading-snug text-foreground/55">{p.scope}</p>
                  <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3 pt-1">
                    <a href="#talk" className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#0b1f3a] px-5 text-sm font-semibold text-white hover:bg-[#0b1f3a]/90" data-testid={`agency-pilot-${p.key}-cta`}>{p.pdf ? "Request this block" : "Request a quote"} <ArrowRight className="size-4" aria-hidden /></a>
                    {p.pdf ? (
                      <a href={p.pdf} download className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#0b1f3a] underline underline-offset-4" data-testid={`agency-pilot-${p.key}-pdf`}><Download className="size-3.5" aria-hidden />Example PDF</a>
                    ) : (
                      <a href="/sample-io" className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#0b1f3a] underline underline-offset-4" data-testid={`agency-pilot-${p.key}-sample`}><FileText className="size-3.5" aria-hidden />See a sample IO</a>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <ul className="mt-8 grid gap-6 border-t border-[#0b1f3a]/15 pt-6 sm:grid-cols-2 lg:grid-cols-4" data-testid="agency-pilot-terms">
            {PILOT_TERMS.map((t) => (
              <li key={t.t}>
                <p className="flex items-center gap-2 text-sm font-semibold text-[#0b1f3a]"><span className="size-1.5 shrink-0 rounded-full bg-lime-400" aria-hidden />{t.t}</p>
                <p className="mt-1.5 text-[13px] leading-snug text-foreground/65">{t.d}</p>
              </li>
            ))}
          </ul>
          <div className="mt-8 flex flex-col items-start gap-3 border border-[#0b1f3a]/15 bg-[#0b1f3a]/[0.03] p-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-[#0b1f3a]"><span className="font-semibold">Holding a category for several brands?</span> <span className="text-foreground/65">Multi-brand and annual blocks are quoted on the same terms.</span></p>
            <Cta href="#talk" variant="line" className="shrink-0" testId="agency-path-block-cta">Request a quote</Cta>
          </div>
        </div>

        <div className="mt-14" data-testid="agency-client-tests">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-foreground/55">Quick client tests · by card</p>
              <h3 className="mt-2 font-display text-2xl leading-tight text-[#0b1f3a] md:text-3xl">Not ready for a block? Test a client first.</h3>
            </div>
            <p className="text-[13px] text-foreground/60">Self-serve, separate from the agency block program.</p>
          </div>
        <div className="mt-4 grid gap-px border border-[#0b1f3a]/20 bg-[#0b1f3a]/20 md:grid-cols-2" data-testid="agency-paths">
          <div className="flex flex-col gap-4 bg-background p-6 sm:flex-row sm:items-end sm:justify-between" data-testid="agency-path-look">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-foreground/55">Card test · 7-day look</p>
              <p className="mt-3 font-display text-4xl leading-none text-[#0b1f3a]">$190 <span className="font-sans text-sm font-semibold uppercase tracking-[0.12em] text-foreground/55">CAD</span></p>
              <p className="mt-3 max-w-xs text-sm leading-relaxed text-foreground/70">A week in market. Moves in full to the $490 CAD placement within 7 days, or it is refunded.</p>
            </div>
            <Cta href={LOOK_HREF} variant="line" className="shrink-0" testId="agency-path-look-cta">Start a 7-day look</Cta>
          </div>
          <div className="flex flex-col gap-4 bg-background p-6 sm:flex-row sm:items-end sm:justify-between" data-testid="agency-path-placement">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-foreground/55">Card test · Category placement</p>
              <p className="mt-3 font-display text-4xl leading-none text-[#0b1f3a]">$490 <span className="font-sans text-sm font-semibold uppercase tracking-[0.12em] text-foreground/55">CAD</span></p>
              <p className="mt-3 max-w-xs text-sm leading-relaxed text-foreground/70">A shared category placement for one client. Media credit, refundable until 14 days before launch.</p>
            </div>
            <Cta href={RESERVE_HREF} variant="ink" className="shrink-0" testId="agency-path-placement-cta">Place for a client</Cta>
          </div>
        </div>

        </div>
      </Section>

      {/* 4b. The 15%, plainly (BR-98 billing: included in the total, earned on delivered spend only). */}
      <Section tone="soft" id="commission">
        <div className="grid items-start gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
          <div>
            <Eyebrow>Your commission</Eyebrow>
            <H2>15%, inside the total. Paid on what delivers.</H2>
            <p className="mt-3 max-w-md text-sm text-muted-foreground">The commission is a line on the IO, not a fee on top. Our ad system tracks it per campaign against delivered spend, so unspent budget never carries commission.</p>
          </div>
          <div className="border border-[#0b1f3a]/20 bg-background" data-testid="agency-commission-example" data-currency-fixed>
            <p className="border-b border-[#0b1f3a]/10 px-6 py-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-foreground/55">Illustrative · $25,000 CAD minimum block</p>
            <dl className="divide-y divide-[#0b1f3a]/10 text-sm">
              {[
                ["Total investment", "$25,000", "What your client approves on the IO"],
                ["15% agency commission, included", "$3,750", "If the full budget delivers"],
                ["Net media", "$21,250", "Placed across the hubs on the IO"],
                ["If $22,000 delivers", "$3,300", "Commission is 15% of delivered spend"],
              ].map(([k, v, d]) => (
                <div key={k} className="grid grid-cols-[1fr_auto] items-baseline gap-x-6 gap-y-0.5 px-6 py-4">
                  <dt className="font-semibold text-[#0b1f3a]">{k}</dt>
                  <dd className="font-display text-2xl leading-none text-[#0b1f3a] tabular-nums">{v}</dd>
                  <dd className="col-span-2 text-[12px] text-foreground/55">{d}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </Section>

      {/* 5. The commission, visual: one tank, three buyers (Randy t543u canister kept). */}
      <Section id="model">
        <div className="grid items-center gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
          <div>
            <Eyebrow>How buying works</Eyebrow>
            <H2>One rate card. Three ways to buy it.</H2>
            <p className="mt-3 max-w-md text-sm text-muted-foreground">Direct buyers, agencies and partners draw from the same inventory. Agencies set their own resale price, and committed blocks can earn a further step down.</p>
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
            <p className="mt-4 text-sm leading-relaxed text-background/70">The same documents a real pilot produces, built on a fictional brand and marked Example data. Forward them to a client or a planner as they are.</p>
            <ul className="mt-6 space-y-2 text-[13px] text-background/80">
              {["Delivery, clicks and pacing by hub and placement", "Negotiated rates and the 15% commission line", "Spend-down, flight dates and cancellation terms"].map((t) => (
                <li key={t} className="flex gap-2"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-lime-300" aria-hidden />{t}</li>
              ))}
            </ul>
            <p className="mt-6 text-[13px] text-background/60">Prefer to read it on the page? <a href="/sample-io" className="underline underline-offset-4 hover:text-background">See the sample IO</a>.</p>
          </div>
          <ul className="grid gap-6 sm:grid-cols-2" data-testid="agency-examples">
            {EXAMPLE_DOCS.map((d) => (
              <li key={d.href} className="group flex flex-col bg-background text-foreground">
                <a href={d.href} download data-testid={d.testId} className="block overflow-hidden bg-[#0b1f3a]/5 p-5">
                  <img src={d.cover} alt={`${d.label}, first page`} width={720} height={932} loading="lazy" className="mx-auto w-full max-w-[220px] shadow-[0_14px_32px_-14px_rgba(11,31,58,0.55)] transition duration-300 group-hover:-translate-y-1" />
                </a>
                <div className="flex flex-1 flex-col p-5">
                  <p className="inline-flex w-fit items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#0b1f3a]/70"><FileText className="size-3.5" aria-hidden />{d.label} · PDF</p>
                  <h3 className="mt-2 font-display text-xl leading-tight text-[#0b1f3a]">{d.title}</h3>
                  <p className="mt-2 flex-1 text-[13px] leading-snug text-foreground/65">{d.line}</p>
                  <a href={d.href} download className="mt-4 inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-[#0b1f3a] underline underline-offset-4">
                    <Download className="size-4" aria-hidden /> Download the PDF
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
          <Fold id="payouts" title="The 15% commission, worked out" sub="An illustrative example off the gross rate card">
            <AgencyDiscountExample />
          </Fold>
          <Fold id="two-ways-to-buy" title="Card or insertion order" sub="Client tests by card at $190 or $490 CAD, or an agency block from $25K CAD">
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
            <H2>Request a block quote.</H2>
            <p className="mt-4 text-sm text-muted-foreground">Agency blocks, upfront blocks and partner access all come here. Send the brand, category and dates, plus a bid if you have one. We reply in writing within one business day with hub fit, rates and a draft insertion order.</p>
            <ul className="mt-6 space-y-2 text-[13px] text-[#0b1f3a]">
              {["15% commission included in the total", "Negotiated CPM or CPC, billed by the ad system", "Nothing runs before your client approves the IO"].map((t) => (
                <li key={t} className="flex gap-2"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-lime-400" aria-hidden />{t}</li>
              ))}
            </ul>
          </div>
          <LeadForm
            kind="agency_inquiry"
            testId="form-agency"
            submitLabel="Send"
            done={<p>Thanks. We&apos;ll reply in writing with clinic layer fit and a draft insertion order.</p>}
            fields={[
              { name: "email", label: "Work email", type: "email", required: true },
              { name: "company", label: "Agency", required: true },
              { name: "test_budget", label: "What are you after?", type: "select", options: ["$25K CAD minimum block", "$50K CAD block", "$100K+ / multi-brand block", "Partner access", "Not sure yet"] },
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
