export const NEIGHBOURHOOD_ROLLOUT_COPY =
  "Reserve committed space in The Birch, our print and digital local wellness circular. First issue opens in Rosedale and Moore Park (M4W & M4T) in early 2027, expanding across the GTA's top neighbourhoods.";

export function NeighbourhoodRollout() {
  return (
    <section
      className="border-t border-[#0b1f3a]/10 bg-[#FAF8F3]"
      data-testid="home-neighbourhood-rollout"
      aria-labelledby="home-rollout-label"
    >
      <div className="container mx-auto max-w-5xl px-4 py-10 md:py-14">
        <div className="flex flex-col gap-6 rounded-2xl border border-[#0b1f3a]/12 bg-white/55 px-6 py-7 md:flex-row md:items-end md:justify-between md:gap-10 md:px-9 md:py-9">
          <div className="min-w-0 max-w-[40rem]">
            <p
              id="home-rollout-label"
              className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#0b1f3a]/55"
            >
              The Birch · Local wellness circular
            </p>
            <p className="mt-3 font-display text-lg leading-relaxed text-[#0b1f3a] md:text-[1.35rem] md:leading-[1.45]">
              {NEIGHBOURHOOD_ROLLOUT_COPY}
            </p>
            <p className="mt-3 text-sm leading-relaxed text-[#0b1f3a]/65">
              Print page, companion digital edition, and tracked QR reporting. By request only.
            </p>
          </div>
          <div className="shrink-0">
            <a
              href="/editions/rosedale/request"
              rel="nofollow"
              data-testid="home-rollout-cta"
              className="group inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-full border border-[#0b1f3a]/25 bg-[#FAF8F3] px-5 text-sm font-semibold text-[#0b1f3a] transition-colors hover:border-[#0b1f3a] hover:bg-[#0b1f3a] hover:text-[#FAF8F3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0b1f3a]"
            >
              Request a place
              <span aria-hidden="true" className="transition-transform group-hover:translate-x-0.5">
                →
              </span>
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
