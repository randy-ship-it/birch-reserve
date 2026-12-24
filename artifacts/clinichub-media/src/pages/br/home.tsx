/**
 * Birch Reserve home, condensed (Nov 19 2026, Randy t226u + Chris Percy: "a lot of content ... a more condensed
 * version for the home page that links to other pages"). Less wording, more visuals: a one-line hero with the kit CTA,
 * big number tiles, live hub cards and link tiles to the deeper pages. Pricing, proof, process, the Street Team route,
 * FAQs and terms stay on the page but collapsed (native <details>), and the full detail lives on the linked pages.
 * Visual language matches /intake and the kit report (lime wash, navy cards, lime pills, report serif/forest).
 */
import { WatchHowItWorks } from "@/components/br/reel-button";
import { Tam2027 } from "@/components/br/inventory-plan";
import { HubAlerts } from "@/components/br/hub-alerts";
import { MODELLED_FOOTER } from "../../../../api-server/src/lib/overhaul/pilotPath";
import { useEffect, type ReactNode } from "react";
import { ArrowRight, BookOpen, Building2, ChevronDown, FileText, Handshake, LayoutGrid, Package, Sparkles, Store, Users } from "lucide-react";
import { DoorRoute } from "@/components/br/door-route";
import { FounderNote } from "@/components/br/prime-hero";
import { priceLabel, pricesInLabel, useCurrency } from "@/lib/currency";
import { MediaKitPdfLink, ProofStrip, SalesContact, TRUST_FAQ, TrustBand, TrustFaq } from "@/components/br/trust";
import { HowWeGotHere } from "@/components/br/how-we-got-here";
import { TrackRecord } from "@/components/br/track-record";
import { PerformanceRanges } from "@/components/br/performance-ranges";
import { FlightReportExample } from "@/components/br/flight-report";
import { GtmSetup } from "@/components/br/gtm-setup";
import { PerformanceOnly } from "@/components/br/performance-only";
import { GtmBotTeaser } from "@/components/br/gtm-bot-teaser";
import { TrustedAgencyPartners } from "@/components/br/trusted-agency-partners";
import { NeighbourhoodRollout } from "@/components/br/neighbourhood-rollout";
import { StreetTeamProgram } from "@/components/br/street-team";
import { PartnersTeaser } from "@/components/br/partners";
import { KitCta, intakeHref } from "@/components/br/kit-cta";
import { logCtaClick } from "@/lib/shareTrack";
import { Faq, JsonLd, usePageMeta } from "@/components/br/ui";
import { LOOK_HREF, RESERVE_HREF, lookHref} from "@/components/br/pricing";
import { BuyCta } from "@/components/br/buy-cta";
import { OrderDesk, OrderAfter } from "@/components/br/order-desk";
import { LiveHubGrid, HubFunnel } from "@/components/br/hub-funnel";
import { OwnTheMoment, FourSteps, SeeTheProof } from "@/components/br/hub-story";
import { MidTier } from "@/components/br/next-step";
import { WhatYoureBuying, hubDefinition, hubHostLine } from "@/components/br/what-youre-buying";
import { SeeYourAd } from "@/components/br/see-your-ad";
import { BuyJourney } from "@/components/br/journey";
import { trackAttn, useAttention } from "@/lib/attention";
import { ActivityPulse, CategoryStrip, QuestionsBrandsAskCompact } from "@/components/br/market-pulse";
import { AGENCY_RATE_CARD } from "../../../../api-server/src/lib/overhaul/agencyShowcase";
import { INVENTORY, PUBLISHER_INCENTIVE } from "../../../../api-server/src/lib/overhaul/model";
import { UPGRADE_PATH_LINE } from "../../../../api-server/src/lib/overhaul/mediaKit";

const NAVY = "#0b1f3a";

const FAQ = [
  { q: "Where exactly do the ads run?", a: "In post-purchase moments and inside health and wellness member clinic layers: pages inside a brand, clinic or retailer where its own customers land right after they buy or book. Categories start with recovery, then longevity, sleep, nutrition and more. Private clinic network display, retail micro clinic layers and the Street Team are separate add-ons. Each clinic layer has four placements: post-purchase, the clinic layer home page, product and services pages, and the member dashboard behind login." },
  { q: "Which clinic layers are live?", a: `${INVENTORY.line} More clinic layers launch over time.` },
  { q: "Is this display or cost-per-click?", a: "Both. Every placement can be bought as display (priced per thousand views) or CPC (priced per click). Deposits and area placements draw down against either." },
  { q: "Are the audience numbers measured?", a: "Not yet. Audience and view figures on this site are modelled estimates from listed partners, not measured delivery. We don't publish a measured network views figure (the 2027 inventory figure is a modelled estimate); your insertion order sizes views against live clinic layer supply. Reporting on your campaign is measured with UTM links and promo codes." },
  { q: "Can a local business or studio buy?", a: "Yes. Start with the same $190 CAD 7-day look or $490 CAD category placement. A share of clinic layer display near your postal code is a premium option, by inquiry." },
  { q: "How does my business become a clinic layer?", a: `Studios and retailers activate a clinic layer on ScaleHealth.ca, the platform that hosts the clinic layers (scalehealth.ca/clinichubs), and earn cash or ad credit once they activate their audience (email, text, a link on their site, at checkout, social). It is paid ${PUBLISHER_INCENTIVE.paidDaysAfterFirstTransaction} days after we see real traffic or transactions; self-purchases are excluded. Brands with a recovery audience can apply for a co-branded clinic layer.` },
  { q: "Do agencies get anything?", a: `Yes. ${AGENCY_RATE_CARD.line} ${AGENCY_RATE_CARD.resale} ${AGENCY_RATE_CARD.disclosure} ${AGENCY_RATE_CARD.direct} ${AGENCY_RATE_CARD.noUndercut} Agencies can also request a quoted agency block ($25K CAD minimum, $50K committed, or $100K+ multi-brand) at a negotiated CPM or CPC, with commission earned on delivered spend only, and get reporting per clinic layer and surface.` },
];

const TILES = [
  { href: "/intake?ref=home_tile", icon: Sparkles, title: "Monetization Kit", line: "Exposure + clinic layer earnings. Free.", tid: "tile-intake", hot: true },
  { href: "/hubs", icon: Building2, title: "Clinic layers", line: "Where your brand shows up.", tid: "tile-hubs" },
  { href: "/media-kit", icon: BookOpen, title: "Media kit", line: "Placements, rates, one page.", tid: "tile-media-kit" },
  { href: "/agencies", icon: Handshake, title: "Agencies", line: "Standard 15% agency commission.", tid: "tile-agencies" },
  { href: "/audiences", icon: Users, title: "Audiences", line: "Who you reach.", tid: "tile-audiences" },
  { href: "/inventory", icon: LayoutGrid, title: "Inventory", line: "The network, by category.", tid: "tile-inventory" },
];

function Chip({ children, tone = "estimate" }: { children: ReactNode; tone?: "estimate" | "live" }) {
  const c = tone === "live" ? "bg-[#BFF3D6] text-[#0B6B43]" : "border border-[#F1D58F] bg-[#FFF4DB] text-[#8A5A00]";
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${c}`}>{children}</span>;
}

function Expand({ title, sub, children, testId, open = false }: { title: string; sub?: string; children: ReactNode; testId: string; open?: boolean }) {
  return (
    <details data-testid={testId} open={open || undefined} className="group border-b border-[#0b1f3a]/15">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block font-display text-xl leading-tight text-[#0b1f3a] transition-colors group-hover:text-[#0b1f3a]/70 md:text-[1.6rem]">{title}</span>
          {sub ? <span className="mt-1 block text-[13px] text-foreground/55">{sub}</span> : null}
        </span>
        <ChevronDown className="size-5 shrink-0 text-[#0b1f3a]/60 transition group-open:rotate-180" aria-hidden />
      </summary>
      <div className="pb-6">{children}</div>
    </details>
  );
}

export default function BrHome() {
  useAttention({ audience: "[data-testid=home-stats]", hubs: "#proof-live", ladder: "[data-testid=home-offer-stairs]", street: "[data-testid=home-street-team]", details: "#more", end: "[data-testid=home-close]" });
  usePageMeta("Birch Reserve | Display space across private health & wellness clinic layers", "Put your brand in post-purchase moments and inside health and wellness member clinic layers: ~128MM modelled page views a month (estimate), 200+ retail locations (500+ soon) with 1MM+ captive recovery consumers, and 1MM+ consumers now through our provider network and Street Team, expanding to an estimated 3MM+ in 2027. Get a free Monetization Kit. Prices in USD; figures are modelled estimates from listed partners: reach and audience, not delivered impressions.");
  // Prices follow the visitor's currency (Randy, Nov 30 2026): C$190 / C$490 or US$133 / US$344.
  const { currency, prices } = useCurrency();
  const code = currency.toUpperCase();
  const price = { look: priceLabel("hold-190", currency, prices), seat: priceLabel("reserve-490", currency, prices) };
  // Phones: the floating chat + voice buttons stay out of the hero preview until the visitor scrolls past it.
  useEffect(() => {
    // BR-89: the order desk is the first screen now, so it counts as the hero too.
    const els = Array.from(document.querySelectorAll("[data-testid=home-order-desk], [data-testid=home-hero]"));
    if (!els.length || typeof IntersectionObserver === "undefined") return;
    const root = document.documentElement;
    const seen = new Map<Element, boolean>();
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => seen.set(en.target, en.isIntersecting));
      root.classList.toggle("br-hero-in-view", Array.from(seen.values()).some(Boolean));
    }, { threshold: 0.05 });
    els.forEach((el) => io.observe(el));
    return () => { io.disconnect(); root.classList.remove("br-hero-in-view"); };
  }, []);
  // Deep links like /#gtm-setup open the collapsed section that holds the target.
  useEffect(() => {
    const openHash = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      const el = id ? document.getElementById(id) : null;
      let d = el?.closest("details") ?? null;
      if (!el || !d) return;
      while (d) { d.open = true; d = d.parentElement?.closest("details") ?? null; }
      requestAnimationFrame(() => el.scrollIntoView({ behavior: "smooth", block: "start" }));
    };
    openHash();
    window.addEventListener("hashchange", openHash);
    return () => window.removeEventListener("hashchange", openHash);
  }, []);
  return (
    <>
    <div className="w-full overflow-x-hidden bg-[#FAF8F3]" data-testid="br-home">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Organization",
          name: "Birch Reserve",
          url: "https://birchreserve.net/",
          logo: "https://birchreserve.net/logo.svg",
          parentOrganization: { "@type": "Organization", name: "Silver Birch Growth Inc." },
          email: "randy@scalehealth.ca",
          description: "Ad space inside co-branded Recovery Brand clinic layers and health & wellness business clinic layers. Display and CPC on post-purchase, clinic layer home, product and services, and member dashboard pages.",
          address: { "@type": "PostalAddress", addressLocality: "Toronto", addressRegion: "ON", addressCountry: "CA" },
        }}
      />

      <style>{`@media (max-width: 767px){html.br-hero-in-view .birch-dock-squirrel{visibility:hidden!important;pointer-events:none!important}html.br-hero-in-view [data-testid=sticky-kit-cta]{display:none!important}}`}</style>
      {/* 1. Order desk (BR-89, Randy Nov 29 2026): pick a placement and order it, right at the top. Prices follow the CAD/USD switch. */}
      <section className="border-b border-[#0b1f3a]/10" id="order" data-testid="home-order-desk">
        {/* Mobile first screen (Randy, Nov 21 2:26 PM): one slim line of real recent activity above the headline. In flow, never over the desk. */}
        <div className="container mx-auto min-h-[5.25rem] max-w-6xl px-4 pt-3 md:hidden" data-testid="home-pulse-slim"><ActivityPulse mode="inline" slim /></div>
        <div className="container mx-auto max-w-6xl px-4 pb-8 pt-3 md:pb-14 md:pt-14">
          <div className="grid gap-x-12 gap-y-4 md:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] md:items-end">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-foreground/50" data-testid="home-eyebrow">Order desk · Private clinic layer display</p>
              <h1 className="mt-3 font-display text-[2.6rem] leading-[1.0] tracking-[-0.01em] text-[#0b1f3a] md:text-[4.25rem]">Pick a placement.<span className="block text-[#0b1f3a]/45">Order it here.</span></h1>
            </div>
            <div className="md:pb-2">
              <p className="max-w-[26rem] text-[15px] leading-relaxed text-foreground/70 md:text-base" data-testid="home-desk-sub">Display ads inside the private health and wellness pages brands and clinics give their customers, right after they buy or book. Not in a feed.</p>
              <p className="mt-3 text-[12px] font-semibold uppercase tracking-[0.18em] text-foreground/50" data-testid="home-desk-currency">{pricesInLabel(currency)}</p>
            </div>
          </div>
          <div className="mt-6 md:mt-10"><OrderDesk /><OrderAfter /></div>
          {/* BR-99 (Randy t690u): what a skeptical buyer can check, stated once. Each line is something the ad system does today. */}
          <ul className="mt-5 grid grid-cols-2 gap-x-6 gap-y-2 border-t border-[#0b1f3a]/10 pt-4 text-[12px] text-foreground/60 md:flex md:flex-wrap md:gap-x-8" data-testid="home-desk-proof">
            {["Served by our own ad server", "Impressions and clicks by placement", "Negotiated CPM or CPC on IOs", "Nothing runs before you approve"].map((t) => (
              <li key={t} className="flex items-center gap-2"><span className="size-1.5 shrink-0 rounded-full bg-lime-400" aria-hidden />{t}</li>
            ))}
          </ul>
          <div className="mt-5 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <BuyCta placement="hero_home" className="mt-0" onClick={() => trackAttn("hero_cta.buy")} />
            <p className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-foreground/60" data-testid="home-hero-agencies">
              <a href="/agencies?ref=hero_home" className="hover:text-[#0b1f3a]" data-testid="home-cta-agencies" onClick={() => trackAttn("hero_cta.agencies")}>Agencies: 15% commission <span aria-hidden>→</span></a>
              <a href={intakeHref("hero_home")} className="hover:text-[#0b1f3a]" data-testid="home-kit-cta" onClick={() => { logCtaClick("hero_home"); trackAttn("hero_cta.kit"); }}><span data-testid="home-cta-kit">Free Monetization Kit <span aria-hidden>→</span></span></a>
            </p>
          </div>
          <details className="group mt-5 border-t border-[#0b1f3a]/10" data-testid="home-desk-blocks">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 pt-2 text-[13px] font-semibold text-[#0b1f3a] [&::-webkit-details-marker]:hidden">Bigger plans and agencies<ChevronDown className="size-4 transition group-open:rotate-180" aria-hidden /></summary>
            <div className="grid gap-4 pb-2 pt-2 md:grid-cols-2">
              <p className="text-[14px] leading-relaxed text-foreground/70">Agency blocks start at a $25K CAD minimum, with $50K committed blocks and $100K+ multi-brand blocks, all with flexible spend-down. Larger blocks, up to $1.5M {code}, are quoted. Nothing runs until an insertion order names the clinic layer.</p>
              {/* Agencies get their own door (Randy, Nov 24 2026 12:57 PM ET, t543u). */}
              <a href="/agencies?ref=home_strip" data-testid="home-strip-agencies" onClick={() => trackAttn("strip.agencies")} className="group/a block text-[14px] leading-relaxed text-foreground/70">
                <span className="font-semibold text-[#0b1f3a]">For agencies &amp; brokers:</span> a standard 15% agency commission off the gross rate card, included in the total and earned on delivered spend only. Agency blocks start at $25K CAD minimum. You set the resale price. We do not undercut your clients. <span className="font-semibold text-[#0b1f3a] underline decoration-[#0b1f3a]/30 underline-offset-4 group-hover/a:decoration-[#0b1f3a]">See agency terms →</span>
              </a>
            </div>
          </details>
        </div>
      </section>

      {/* 2. What you're ordering: the live clinic layer preview (was the hero). */}
      <section className="border-b border-[#0b1f3a]/10" data-testid="home-hero">
        <div className="container mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-5 px-4 py-10 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] md:items-center md:py-16">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-foreground/50">What you&apos;re ordering</p>
            <h2 className="mt-3 font-display text-[2rem] leading-[1.05] tracking-[-0.01em] text-[#0b1f3a] md:text-[2.75rem]">See your brand inside a live wellness clinic layer.</h2>
            <p className="mt-4 max-w-[34rem] text-base leading-relaxed text-foreground/70" data-testid="home-hub-definition">{hubDefinition()}</p>
            <div className="mt-5"><WatchHowItWorks placement="hero_home" testId="home-watch-reel" /></div>
          </div>
          <div><SeeYourAd testId="home-hero-mock" /><p className="mt-1 text-[12px] leading-snug text-foreground/60" data-testid="home-hub-host">{hubHostLine()}</p></div>
        </div>
      </section>
      {/* Light continuous category strip under the hero (Randy Nov 21 10:20 AM). */}
      <div className="container mx-auto max-w-6xl px-4 pb-5"><div className="hidden mb-3 min-h-[6.5rem] md:block" data-testid="pulse-row"><ActivityPulse desktopInline /></div><CategoryStrip testId="home-category-strip" /></div>

      {/* 2. What you're buying (Randy, voice, Nov 23 2026 2:37 PM ET): the inventory, plain and visual, for a cold advertiser. */}
      <section className="container mx-auto max-w-5xl px-4 pb-10 pt-2" data-testid="home-stats">
        <WhatYoureBuying testId="home-what-youre-buying" />
        <div className="mt-8"><details className="group mt-3 rounded-xl border border-[#0b1f3a]/10" data-testid="home-alerts-expand"><summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-[#0b1f3a] [&::-webkit-details-marker]:hidden">Get launch alerts for your category<ChevronDown className="size-4 transition group-open:rotate-180" aria-hidden /></summary><div className="border-t border-[#0b1f3a]/10 p-3"><HubAlerts compact where="home" pagePath="/" /></div></details></div>
        <p className="mt-2 text-[12px] text-foreground/60" data-testid="home-stats-label">{MODELLED_FOOTER}</p>
      </section>

      {/* 4. Live hubs as visual cards. */}
      <section className="container mx-auto max-w-5xl px-4 pb-10" id="proof-live" data-testid="live-hub-thumbs">
        <h2 className="font-display text-3xl text-[#0b1f3a] md:text-4xl">Live now and activating clinic layers</h2>
        <div className="mt-4"><LiveHubGrid /></div>
        <HubFunnel />
      </section>

      {/* 5. Trusted Agency Partners (Randy Nov 24 2026 t8289u; rate-card model, same as /agencies). */}
      <TrustedAgencyPartners />

      {/* 5b. Restrained 2027 neighbourhood rollout line (plain unlinked text while editions stay draft-gated). */}
      <NeighbourhoodRollout />

      {/* 2c. Categories + Questions brands ask moved up: strip under the hero, compact questions by the kit CTA (Nov 21). */}

      {/* 6. Everything long, collapsed. */}
      <section className="border-t border-[#0b1f3a]/10" id="more" data-testid="home-more">
        <div className="container mx-auto max-w-5xl px-4 py-14 md:py-20">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#0b1f3a] pb-4">
            <h2 className="font-display text-3xl text-[#0b1f3a] md:text-4xl">The details</h2>
            <MediaKitPdfLink variant="line" testId="home-media-kit-pdf" />
          </div>

          {/* BR-99: the modelled 2027 inventory estimate moved here from the main flow, so the first scroll shows only what is live. */}
          <Expand title="Modelled 2027 inventory" sub="An estimate, not a delivery promise" testId="home-tam-expand">
            <div><Tam2027 compact testId="home-tam-2027" /></div>
          </Expand>

          <Expand title="Example report and expected ranges" sub="What a flight report shows. Estimates, not guarantees" testId="home-reports">
            <div className="space-y-4"><FlightReportExample where="home" /><PerformanceRanges where="home" /></div>
          </Expand>

          <Expand title="See the card in context" sub="Example mockups on live clinic layers, and the proof behind them" testId="home-own-moment">
            <div className="space-y-6"><OwnTheMoment /><SeeTheProof /></div>
          </Expand>

          <Expand title="Our track record" sub="How we got here" testId="home-track">
            <div className="space-y-4"><HowWeGotHere where="home" /><TrackRecord where="home" /></div>
          </Expand>

          <Expand title="How it works, from $190 to premium" sub="The ladder, and how a first order runs" testId="home-ladder">
            <div className="space-y-6">
              <div data-testid="home-offer-stairs"><BuyJourney where="home" testId="home-journey" /></div>
              <div data-testid="home-four-steps"><FourSteps look={price.look} seat={price.seat} /></div>
              <div data-testid="home-how"><TrustBand /></div>
            </div>
          </Expand>


          <Expand title="Street Team" sub="Coming 2027. Door-to-door display, by neighbourhood" testId="home-street-team">
            <div className="space-y-6"><StreetTeamProgram where="home" />
              <div className="bg-foreground p-5 text-background md:p-8" data-testid="home-street">
                <DoorRoute requestHref="/media-kit#doors" testId="home-doors" />
              </div>
            </div>
          </Expand>

          <Expand title="Bigger budgets" sub="Agency blocks, quoted on an insertion order" testId="home-mid-tier">
            <div><MidTier where="home" compact /></div>
          </Expand>

          <Expand title="Pricing" sub={UPGRADE_PATH_LINE} testId="home-packages">
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-xl border border-[#0b1f3a]/10 p-4">
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-foreground/55">Small business package</p>
                <p className="mt-1 font-display text-2xl text-[#0b1f3a]">{price.look} look · {price.seat} category placement</p>
                <p className="mt-2 text-sm text-foreground/75">Card checkout. 100% media credit until the insertion order (IO), usable 12 months; fully refundable until 14 days before launch. The {price.look} look converts in full to the category placement within 7 days, or is refunded.</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <a href={RESERVE_HREF} data-testid="home-cta-seat" className="inline-flex h-11 items-center gap-1.5 rounded-full bg-[#0b1f3a] px-5 text-sm font-bold text-white hover:bg-lime-300 hover:text-[#0b1f3a]">Category placement · {price.seat} <ArrowRight className="size-4" aria-hidden /></a>
                  <a href={lookHref("home_look")} className="inline-flex h-11 items-center gap-1.5 rounded-full border border-[#0b1f3a]/25 px-5 text-sm font-bold text-[#0b1f3a] hover:border-[#0b1f3a]">7-day look · {price.look}</a>
                </div>
              </div>
              <div className="rounded-xl p-4 text-white" style={{ background: NAVY }}>
                <p className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-lime-300">Premium slots · the main event</p>
                <p className="mt-1 font-display text-2xl" data-currency-fixed>Blocks from $25,000 to $1.5M {code}</p>
                <p className="mt-1 text-[11px] font-bold uppercase tracking-[0.18em] text-lime-300">Inquire only</p>
                <p className="mt-2 text-sm text-white/75">A larger display share and priority placement. No card purchase: we write the insertion order.</p>
                <a href="/media-kit#premium" data-testid="home-cta-premium" className="mt-4 inline-flex h-11 items-center gap-1.5 rounded-full bg-lime-300 px-5 text-sm font-bold text-[#0b1f3a] hover:bg-white">Inquire about premium <ArrowRight className="size-4" aria-hidden /></a>
              </div>
            </div>
          </Expand>

          <Expand title="Proof from the live clinic layers" sub="Measured figures only" testId="home-proof">
            <div><ProofStrip /></div>
          </Expand>

          <Expand title="Questions" sub="Refunds, privacy, measurement, agencies" testId="home-faq">
            <div className="space-y-6" data-testid="home-questions-expand">
              <QuestionsBrandsAskCompact testId="home-questions-compact" />
              {/* Nov 18 2026: one FAQPage for the page (was two: trust + home), so search engines read it cleanly. */}
              <TrustFaq schema={false} />
              <Faq items={FAQ} schema={false} />
            </div>
          </Expand>

          <Expand title="Other ways to work with us" sub="Performance-only, your own clinic layer, outreach setup, partnerships" testId="home-more-ways">
            <div className="space-y-4">
              <div data-testid="home-ways">
                <div className="grid gap-3 sm:grid-cols-2">
          {[
            { icon: Package, title: "Supplier", tag: "Performance-only", sub: "Get into curated clinic layers. Pay on results.", tid: "home-way-supplier", ref: "home_supplier" },
            { icon: Store, title: "Clinic layer", tag: "Max exposure", sub: "Your audience, shelf or screens. Earn a share.", tid: "home-way-hub", ref: "home_hub" },
          ].map((w) => (
            <a key={w.tid} href={`/intake?ref=${w.ref}`} data-testid={w.tid} className="group flex items-center gap-4 rounded-2xl p-5 text-white shadow-md transition hover:-translate-y-0.5" style={{ background: NAVY }}>
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-lime-300 text-[#0b1f3a]"><w.icon className="size-5" aria-hidden /></span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-lg font-bold">{w.title}</span>
                  <span className="rounded-full bg-lime-300 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#0b1f3a]">{w.tag}</span>
                </span>
                <span className="mt-0.5 block text-sm text-white/70">{w.sub}</span>
              </span>
              <ArrowRight className="size-5 shrink-0 text-lime-300 transition group-hover:translate-x-0.5" aria-hidden />
            </a>
          ))}
        </div>
        <p className="mt-2 text-[12px] text-foreground/55">Most brands are both. One form covers both views.</p>
      
                <p className="mt-2 text-[12px] text-foreground/55">Most brands are both. One form covers both views.</p>
              </div>
              <PerformanceOnly where="home" /><div data-testid="home-gtm-setup"><GtmSetup where="home" /></div><GtmBotTeaser /><PartnersTeaser />
            </div>
          </Expand>

          <Expand title="Ask about a bid" sub="Email the desk · Silver Birch Growth Inc. · Toronto" testId="home-contact">
            <div className="grid gap-4 md:grid-cols-2">
              <SalesContact />
              <FounderNote />
            </div>
          </Expand>

          <div className="flex flex-wrap items-center gap-3 pt-6">
            <a href="/terms" className="inline-flex items-center gap-1 text-sm text-foreground/60 underline underline-offset-4"><FileText className="size-4" aria-hidden />Terms</a>
          </div>
          <p className="text-[12px] text-foreground/50" data-testid="home-foot-currency">{pricesInLabel(currency)}. Audience and reach figures are modelled estimates from listed partners, not measured delivery.</p>
        </div>
      </section>

      {/* Ends on the payoff: one line, one CTA. */}
      <section className="bg-[#0b1f3a] py-12 text-white md:py-16" data-testid="home-close">
        <div className="container mx-auto flex max-w-5xl flex-col items-start justify-between gap-5 px-4 md:flex-row md:items-center">
          <p className="font-display text-3xl leading-tight md:text-4xl">Your brand, on a live clinic layer.</p>
          <KitCta placement="close_home" size="lg" testId="home-close-kit" sub={null} onClick={() => trackAttn("hero_cta.kit")} />
        </div>
      </section>

      <JsonLd data={{ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: [...TRUST_FAQ, ...FAQ].map((it) => ({ "@type": "Question", name: it.q, acceptedAnswer: { "@type": "Answer", text: it.a } })) }} />
    </div>
    </>
  );
}
