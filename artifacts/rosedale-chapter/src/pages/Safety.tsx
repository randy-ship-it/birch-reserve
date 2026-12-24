export function Safety() {
  return (
    <div className="page-enter">
      <section className="border border-white/10 bg-ink px-5 py-10 text-paper sm:px-10 sm:py-14">
        <p className="text-[11px] tracking-[0.18em] uppercase text-emerald">See You Home</p>
        <h1 className="display mt-4 text-[52px] text-paper sm:text-[80px]">Coming Soon · Phase 2</h1>
        <p className="serif mt-6 max-w-2xl text-[17px] leading-8 text-silver">
          Watched by people you choose. Never broadcasts your front door. Not an emergency service. Call 9-1-1.
        </p>
        <p className="mt-6 max-w-xl text-sm leading-6 text-silver">
          Neighbourhood Safety Walks are not open in this issue. There is no live map, no pin drop, and no walk
          code on this page. The desk will return when the Phase 2 design is ready for a private circle.
        </p>
        <div className="mt-8 grid gap-3 sm:grid-cols-3">
          <article className="border border-white/10 px-4 py-4">
            <p className="text-[11px] tracking-[0.14em] uppercase text-emerald">Circle</p>
            <p className="mt-2 text-sm leading-6 text-paper">Watched by people you choose.</p>
          </article>
          <article className="border border-white/10 px-4 py-4">
            <p className="text-[11px] tracking-[0.14em] uppercase text-shark">Privacy</p>
            <p className="mt-2 text-sm leading-6 text-paper">Never broadcasts your front door.</p>
          </article>
          <article className="border border-white/10 px-4 py-4">
            <p className="text-[11px] tracking-[0.14em] uppercase text-silver">Emergency</p>
            <p className="mt-2 text-sm leading-6 text-paper">Not an emergency service. Call 9-1-1.</p>
          </article>
        </div>
      </section>
    </div>
  )
}
