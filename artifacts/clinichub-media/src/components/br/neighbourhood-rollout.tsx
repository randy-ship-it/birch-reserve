export const NEIGHBOURHOOD_ROLLOUT_COPY =
  "Local wellness inspiration, neighbourhood by neighbourhood. Launching in Rosedale and Summerhill (M4W & M4T) in early 2027, with Moore Park, Forest Hill, North Toronto, and The Beaches next.";

export function NeighbourhoodRollout() {
  return (
    <section
      className="border-t border-[#0b1f3a]/10 bg-[#FAF8F3]"
      data-testid="home-neighbourhood-rollout"
      aria-labelledby="home-rollout-label"
    >
      <div className="container mx-auto max-w-5xl px-4 py-10 md:py-12">
        <div className="grid gap-3 md:grid-cols-[auto_1fr] md:items-baseline md:gap-8">
          <p
            id="home-rollout-label"
            className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#0b1f3a]/55"
          >
            Local editions · 2027
          </p>
          <p className="max-w-[46rem] font-display text-lg leading-relaxed text-[#0b1f3a] md:text-[1.3rem]">
            {NEIGHBOURHOOD_ROLLOUT_COPY}
          </p>
        </div>
      </div>
    </section>
  );
}
