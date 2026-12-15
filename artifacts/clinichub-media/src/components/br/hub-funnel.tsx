import { useState } from "react";
import { activatingHubs, hubHref, liveHubs, retailSceneSrc, LABEL_ACTIVATING, LABEL_LIVE, MORE_LAUNCHING, MOCK_LABEL, RETAIL_MICRO_HUBS, RETAIL_MICRO_LABEL, type LadderHub } from "../../../../api-server/src/lib/hubLadder";
import { isScaleSkin } from "@/lib/siteSkin";
import { MORE_LAUNCHING_INTAKE, RETAIL_LAYER_EXAMPLES, type RetailLayerExample } from "./retail-layer-examples";

/**
 * The hub status ladder as visuals (one source: api-server/src/lib/hubLadder.ts, Randy Nov 23 2026):
 *   LiveHubGrid  = "Live now" cards (real capture, one audience line, link to the real hub page)
 *   HubFunnel    = "Activating" list (name + one audience line) and "and more launching"
 * Thumbs are small static captures served from this site (never iframes).
 */
const TINT: Record<string, string> = {
  "dr-ho": "from-[#2b2d8f] to-[#4a4cc0]",
  sole: "from-[#e5532a] to-[#f08a5d]",
  "calm-joints": "from-[#2f3e5c] to-[#5b6f94]",
  "dima-lates": "from-[#5b2a4a] to-[#c27aa0]",
};
const hostOf = (u?: string) => (u ? u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "") : "");

export type LiveHubTile = LadderHub & { tid: string };
export const LIVE_HUB_TILES: LiveHubTile[] = liveHubs().map((h) => ({ ...h, tid: `live-hub-${h.key}` }));

/** Image that can never leave a blank tile: eager load, and a tinted fallback card with the hub name if it fails. */
export function HubThumb({ h, className = "" }: { h: LadderHub; className?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={`relative aspect-[16/10] w-full overflow-hidden bg-gradient-to-br ${TINT[h.key] ?? "from-[#2f3e5c] to-[#5b6f94]"} ${className}`}>
      {failed || !h.thumb ? (
        <span className="absolute inset-0 grid place-items-center px-3 text-center font-display text-lg font-bold text-white">{h.name}</span>
      ) : (
        <img src={h.thumb} alt={`${h.name} members-only clinic layer`} width={1000} height={625} loading="eager" decoding="async" onError={() => setFailed(true)} className="absolute inset-0 size-full object-cover object-top" />
      )}
    </div>
  );
}

/** Live now cards: 1 column on phones, 2 from 640px, 4 from 1024px. */
export function LiveHubGrid({ light = true }: { light?: boolean; dense?: boolean }) {
  const scale = isScaleSkin();
  return (
    <div data-testid="live-hub-grid" data-hub-tier="live">
      <p className="mb-2 text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#0b1f3a]/65">{LABEL_LIVE}</p>
      <div className={`-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2 sm:mx-0 sm:grid sm:overflow-visible sm:px-0 sm:pb-0 ${LIVE_HUB_TILES.length === 4 ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3"}`}>
        {LIVE_HUB_TILES.map((h) => {
          const href = hubHref(h, scale);
          const body = (
            <>
              <span className="relative block">
                <HubThumb h={h} />
                <span className="absolute left-2 top-2 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#0b1f3a]" data-testid={`${h.tid}-live`}><span className="size-1.5 rounded-full bg-[#1f8a4c]" aria-hidden />{LABEL_LIVE}</span>
              </span>
              <span className="block px-3 py-2.5">
                <span className="flex items-center justify-between gap-2 font-bold leading-tight text-[#0b1f3a]">
                  <span className="min-w-0">{h.name}</span>
                  {href ? <span className="shrink-0 text-sm font-semibold group-hover:underline">Visit ↗</span> : null}
                </span>
                <span className="mt-0.5 block text-[13px] leading-snug text-foreground/70" data-testid={`${h.tid}-audience`}>{h.audience}</span>
                {href ? <span className="mt-0.5 block truncate text-[11px] text-foreground/45">{hostOf(href)}</span> : null}
              </span>
            </>
          );
          const cls = `group block w-[250px] shrink-0 snap-start overflow-hidden sm:w-auto sm:shrink rounded-xl border transition hover:border-[#0b1f3a]/40 ${light ? "border-[#0b1f3a]/10 bg-white" : "border-foreground/15 bg-white"}`;
          return href ? (
            <a key={h.key} href={href} target="_blank" rel="noopener" data-testid={h.tid} data-mirror-keep className={cls} aria-label={`Visit the ${h.name} clinic layer`}>{body}</a>
          ) : (
            <div key={h.key} data-testid={h.tid} className={cls}>{body}</div>
          );
        })}
      </div>
    </div>
  );
}

/** Example ad card drawn over a hub page or a retail scene. Placeholder lines only: never a real brand or a real placement. */
function AdCardMock({ surface }: { surface: string }) {
  return (
    <span className="absolute bottom-2 right-2 w-[40%] rounded-md bg-white p-1.5 shadow-lg ring-1 ring-black/10" aria-hidden="true" title={surface}>
      <span className="block text-[7px] font-bold uppercase leading-none tracking-wider text-[#0b1f3a]/55">Your brand</span>
      <span className="mt-1 block h-1.5 w-4/5 rounded bg-[#0b1f3a]/25" />
      <span className="mt-1 block h-1.5 w-3/5 rounded bg-[#0b1f3a]/12" />
      <span className="mt-1 block h-2 w-1/2 rounded bg-[#1f8a4c]" />
    </span>
  );
}

function ExampleCard({ tid, img, imgClass = "object-top", style, name, chip, audience, surface, sub }: { tid: string; img: string; imgClass?: string; style?: React.CSSProperties; name: string; chip: string; audience: string; surface: string; sub?: string }) {
  return (
    <li data-testid={tid} className="w-[240px] shrink-0 snap-start overflow-hidden rounded-xl border border-dashed border-[#0b1f3a]/30 bg-white sm:w-auto sm:shrink">
      <span className="relative block aspect-[16/10] w-full overflow-hidden bg-[#e9e3d6]">
        <img src={img} alt={`${MOCK_LABEL}: ${name}`} width={960} height={600} loading="lazy" decoding="async" style={style} className={`absolute inset-0 size-full object-cover ${imgClass}`} />
        {/* BR-83: one label per card. The section heading already says "Activating"; the card says what it is. */}
        <span className="absolute left-2 top-2 whitespace-nowrap rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#0b1f3a]/75" data-chip={chip}>{MOCK_LABEL}</span>
        <AdCardMock surface={surface} />
      </span>
      <span className="block px-3 py-2.5">
        <span className="block font-bold leading-tight text-[#0b1f3a]">{name}</span>
        {sub ? <span className="block text-[11px] font-semibold text-[#0b1f3a]/55">{sub}</span> : null}
        <span className="mt-0.5 block text-[13px] leading-snug text-foreground/70">{audience}</span>
      </span>
    </li>
  );
}

/** Activating hubs with an example ad-card mockup on each hub's page, then 5 generic retail micro-hub examples, then "and more launching". */
/** Retail example card (SHD-6, /intake only): a retail scene with a finished example brand layer on it, never grey placeholder bars. */
function RetailLayerCard({ ex }: { ex: RetailLayerExample }) {
  return (
    <li data-testid={`retail-${ex.key}`} className="w-[240px] shrink-0 snap-start overflow-hidden rounded-xl border border-dashed border-[#0b1f3a]/30 bg-white sm:w-auto sm:shrink">
      <span className="relative block aspect-[16/10] w-full overflow-hidden bg-[#e9e3d6]">
        <img src={`/hub-gallery/retail-${ex.scene}.svg`} alt={`${MOCK_LABEL}: ${ex.name}`} width={960} height={600} loading="lazy" decoding="async" style={{ filter: `hue-rotate(${ex.hue}deg)` }} className="absolute inset-0 size-full object-cover object-top" />
        <span className="absolute left-2 top-2 whitespace-nowrap rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#0b1f3a]/75">{MOCK_LABEL}</span>
        <span className="absolute bottom-2 right-2 w-[66%] rounded-md bg-white p-2 shadow-lg ring-1 ring-black/10" data-testid={`retail-${ex.key}-layer`}>
          <span className="flex items-center gap-1.5">
            <span className="grid size-4 shrink-0 place-items-center rounded-[4px] text-[9px] font-extrabold leading-none text-white" style={{ backgroundColor: ex.color }} aria-hidden="true">{ex.brand.charAt(0)}</span>
            <span className="text-[11px] font-extrabold leading-none text-[#0b1f3a]">{ex.brand}</span>
          </span>
          <span className="mt-1.5 block text-[10px] font-semibold leading-tight text-[#0b1f3a]/80">{ex.offer}</span>
          <span className="mt-1.5 inline-block rounded px-2 py-1 text-[9px] font-bold leading-none text-white" style={{ backgroundColor: ex.color }}>{ex.cta}</span>
        </span>
      </span>
      <span className="block px-3 py-2.5">
        <span className="block font-bold leading-tight text-[#0b1f3a]">{ex.name}</span>
        <span className="block text-[11px] font-semibold text-[#0b1f3a]/55">Example brand layer: {ex.brand}</span>
        <span className="mt-0.5 block text-[13px] leading-snug text-foreground/70">{ex.line}</span>
      </span>
    </li>
  );
}

/** retailExamples: /intake only. Shows the five finished example brand layers and the closing line "And more launching soon." Other pages keep the shared data. */
export function HubFunnel({ compact = false, retailExamples = false }: { compact?: boolean; retailExamples?: boolean }) {
  const list = activatingHubs();
  const strip = "-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2 sm:mx-0 sm:grid sm:overflow-visible sm:px-0 sm:pb-0";
  return (
    <div className={compact ? "mt-4" : "mt-6"} data-testid="hub-funnel" data-hub-tier="activating" aria-label={`${LABEL_ACTIVATING} clinic layers, ${MORE_LAUNCHING}`}>
      <p className="mb-2 flex flex-wrap items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#0b1f3a]/65">{LABEL_ACTIVATING}<span className="font-semibold normal-case tracking-normal text-foreground/55">Example mockups of the ad card on each clinic layer's page. Not live placements.</span></p>
      <ul className={`${strip} ${compact ? "sm:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-3"}`} data-testid="hub-funnel-soon">
        {list.map((h) => (
          <ExampleCard key={h.key} tid={`activating-${h.key}`} img={h.banner ?? ""} name={h.name} chip={LABEL_ACTIVATING} audience={h.audience} surface={h.surface ?? "Clinic layer card"} />
        ))}
      </ul>
      {(
        <div className="mt-5" data-testid="retail-micro-hubs">
          <p className="mb-2 flex flex-wrap items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#0b1f3a]/65">{RETAIL_MICRO_LABEL}s · {LABEL_ACTIVATING}<span className="font-semibold normal-case tracking-normal text-foreground/55">{retailExamples ? "Example brand layers on retail shelves, counters and walls. Invented brands, illustrations not photos." : "Retail partners who added themselves, shown unnamed. Illustrations, not photos."}</span></p>
          <ul className={`${strip} ${compact ? "sm:grid-cols-3" : "sm:grid-cols-3 lg:grid-cols-5"}`}>
            {retailExamples ? RETAIL_LAYER_EXAMPLES.map((ex) => <RetailLayerCard key={ex.key} ex={ex} />) : RETAIL_MICRO_HUBS.map((h) => (
              <ExampleCard key={h.key} tid={`retail-${h.key}`} img={retailSceneSrc(h)} imgClass="object-cover" style={{ filter: `hue-rotate(${h.hue}deg)` }} name={h.name} sub={h.label} chip={LABEL_ACTIVATING} audience={h.audience} surface={h.surface} />
            ))}
          </ul>
        </div>
      )}
      <p className="mt-3 text-sm font-semibold text-[#0b1f3a]/70" data-testid="hub-funnel-count">{retailExamples ? MORE_LAUNCHING_INTAKE : MORE_LAUNCHING}</p>
    </div>
  );
}
