export const NEIGHBOURHOOD_ROLLOUT_COPY =
  "Reserve committed space in The Birch, our print and digital local wellness circular. First issue opens in Rosedale and Moore Park (M4W & M4T) in early 2027, expanding across the GTA's top neighbourhoods.";

export function NeighbourhoodRollout() {
  return (
    <section
      className="border-t border-[#94A3B8]/35 bg-[#FAF9F6]"
      data-testid="home-neighbourhood-rollout"
      aria-labelledby="home-rollout-label"
    >
      <div className="container mx-auto max-w-5xl px-4 py-12 md:py-16">
        <div className="overflow-hidden rounded-2xl border border-[#94A3B8]/40 bg-white shadow-[0_18px_48px_-32px_rgba(15,23,42,0.35)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#94A3B8]/30 bg-[#FAF9F6] px-6 py-3.5 md:px-9">
            <p
              id="home-rollout-label"
              className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#0F172A]"
            >
              <span className="size-2 shrink-0 rounded-full bg-[#00B863]" aria-hidden="true" />
              The Birch · Local wellness circular
            </p>
            <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#0091DA]">
              Issue 01 · Feb 2027 · M4W &amp; M4T
            </span>
          </div>

          <div className="px-6 py-7 md:px-9 md:py-9">
            <div className="max-w-3xl">
              <h2 className="font-display text-2xl leading-tight text-[#0F172A] md:text-[2.1rem]">
                The Birch, <span className="italic">Rosedale</span>
              </h2>
              <p className="mt-3 text-base leading-relaxed text-[#0F172A]/85 md:text-[1.08rem]">
                {NEIGHBOURHOOD_ROLLOUT_COPY}
              </p>
              <p className="mt-3 text-sm leading-relaxed text-[#64748B]">
                Print page, companion digital edition, and tracked QR reporting. By request only.
              </p>
            </div>

            <div className="mt-5 flex flex-wrap gap-2 text-xs text-[#64748B]">
              <span className="rounded-full border border-[#94A3B8]/40 bg-[#FAF9F6] px-3 py-1 font-medium text-[#0F172A]">
                5,000 doors + 1,000 strip copies
              </span>
              <span className="rounded-full border border-[#94A3B8]/40 bg-[#FAF9F6] px-3 py-1 font-medium text-[#0F172A]">
                70/30 20-page editorial flatplan
              </span>
              <span className="rounded-full border border-[#94A3B8]/40 bg-[#FAF9F6] px-3 py-1 font-medium text-[#0F172A]">
                M4W &amp; M4T demographics &amp; coverage map
              </span>
            </div>

            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <a
                href="/thebirch/rosedale"
                rel="nofollow"
                data-testid="home-rollout-preview"
                className="group inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-[#0F172A] px-6 text-sm font-semibold text-[#FAF9F6] transition-colors hover:bg-[#1E293B] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]"
              >
                Preview Issue 01
                <span aria-hidden="true" className="transition-transform group-hover:translate-x-0.5">
                  →
                </span>
              </a>
              <a
                href="/thebirch/media-kit"
                rel="nofollow"
                data-testid="home-rollout-media-kit"
                className="inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-full border border-[#94A3B8]/70 bg-white px-5 text-sm font-semibold text-[#0F172A] transition-colors hover:border-[#0F172A] hover:bg-[#FAF9F6] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]"
              >
                View Media Kit
              </a>
              <a
                href="/thebirch/rosedale/request"
                rel="nofollow"
                data-testid="home-rollout-cta"
                className="group inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-full border border-[#00B863] bg-[#00B863]/10 px-5 text-sm font-semibold text-[#0F172A] transition-colors hover:bg-[#00B863] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00B863]"
              >
                Request a Place
                <span aria-hidden="true" className="transition-transform group-hover:translate-x-0.5">
                  →
                </span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
