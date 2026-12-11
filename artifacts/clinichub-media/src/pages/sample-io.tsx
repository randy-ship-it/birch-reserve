/**
 * Sample insertion order (v3 example set, Randy Dec 4 2026 "publish v3"; source: launch/case-studies/v3).
 * Agency partnership trim: agency blocks from a $25,000 CAD minimum, then $50,000 and $100,000+ multi-brand, on an insertion order (Randy, Dec 11 2026 call: "Minimum blocks ... 25K"). The worked
 * example is a $50,000 block for a fictional brand. Every figure on this page is an example, labelled as such.
 * Self-serve ($190 look, $490 category placement) appears only in the footnote panel.
 */
const EX = "rounded-full border border-[#F1D58F] bg-[#FFF4DB] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#8A5A00]";

const SUMMARY: ReadonlyArray<[string, string]> = [
  ["IO number", "BR-IO-EX-50K"],
  ["Advertiser", "Example Recovery Co. (fictional)"],
  ["Agency", "[Agency name] · [Media lead]"],
  ["Seller", "Birch Reserve · birchreserve.net"],
  ["Block", "$50,000 CAD enterprise block"],
  ["Categories", "Recovery · Sleep (shared)"],
  ["Flight", "Feb 1 – Apr 25, 2027 · 12 weeks"],
  ["Markets", "ON · BC · AB · QC"],
  ["Surfaces", "After purchase · Clinic layer home · Products & services · Member dashboard · Booking confirmation"],
  ["Tracking", "Agency UTMs + promo code per line"],
];

const LADDER = [
  { n: "01", size: "$25,000", name: "Minimum agency block", line: "Two or three placement types across up to four clinic layers, 8 weeks, on an insertion order." },
  { n: "02", size: "$50,000", name: "Committed block (this example)", line: "Two categories, four clinic layers, four markets, 12 weeks.", on: true },
  { n: "03", size: "$100,000+", name: "Multi-brand and annual blocks", line: "Several brands or categories on one IO, a custom flight, priority inventory and a negotiated rate floor." },
] as const;

const LINES: ReadonlyArray<[string, string, string, string, string]> = [
  ["01", "Recovery", "Recovery clinic layer A · ON", "After purchase", "376,569"],
  ["02", "Recovery", "Recovery clinic layer A · ON", "Member dashboard", "282,427"],
  ["03", "Recovery", "Recovery clinic layer B · BC", "Clinic layer home", "313,808"],
  ["04", "Recovery", "Recovery clinic layer B · BC", "Booking confirmation", "188,285"],
  ["05", "Recovery", "Recovery clinic layer C · AB", "Products & services", "219,665"],
  ["06", "Sleep (shared)", "Sleep clinic layer D · QC", "Clinic layer home", "43,933"],
  ["07", "Sleep (shared)", "Sleep clinic layer D · QC", "After purchase + member dashboard", "251,046"],
];

const COST: ReadonlyArray<[string, string, boolean?]> = [
  ["Recovery block (lines 01–05)", "$39,750.00"],
  ["Sleep block, shared (lines 06–07)", "$10,250.00"],
  ["Gross · $50,000 enterprise block", "$50,000.00", true],
  ["Agency commission · 15%", "($7,500.00)"],
  ["Net payable, before tax", "$42,500.00", true],
];

export default function SampleIo() {
  return (
    <article className="container mx-auto max-w-4xl px-6 py-14 text-sm leading-relaxed text-[#0b1f3a]" data-testid="sample-io">
      <p className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-foreground/60">
        Sample buy · agency partnership <span className={EX}>Example · illustrative data only</span>
      </p>
      <h1 className="mt-4 font-display text-4xl leading-tight md:text-5xl">A $50,000 block, planned end to end.</h1>
      <p className="mt-4 max-w-2xl text-[15px] text-foreground/75">
        An example insertion order and media plan for an agency placing an enterprise block inside Scale Health clinic layers through Birch Reserve.
        Agency blocks start at a $25,000 CAD minimum, then $50,000 committed and $100,000+ multi-brand blocks, with 15% agency commission included. This example is the $50,000 committed block, for a fictional brand.
        It is not a flight, a receipt or a record of delivered media.
      </p>

      <ol className="mt-8 grid border-y border-[#0b1f3a] md:grid-cols-3" data-testid="sample-io-ladder">
        {LADDER.map((b, i) => (
          <li key={b.n} className={`relative py-5 ${i > 0 ? "border-t border-[#0b1f3a]/15 md:border-l md:border-t-0" : ""} ${i === 0 ? "md:pr-6" : i === 1 ? "md:px-6" : "md:pl-6"}`}>
            {"on" in b && b.on ? <span className="absolute inset-x-0 top-0 h-1 bg-lime-300 md:inset-x-6" aria-hidden /> : null}
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-foreground/55"><span className="text-[#0b1f3a]/40">{b.n}</span> {b.name}</p>
            <p className="mt-2 font-display text-4xl leading-none">{b.size} <span className="text-[13px] font-semibold text-foreground/55">CAD</span></p>
            <p className="mt-2 text-[13px] text-foreground/70">{b.line}</p>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-[12px] text-foreground/55">Block sizes are examples of how agency blocks are structured, not a live inventory confirmation.</p>

      <section className="mt-10 grid gap-8 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div>
          <h2 className="flex items-center gap-2 font-display text-2xl">Insertion order summary <span className={EX}>Example</span></h2>
          <dl className="mt-3 divide-y divide-[#0b1f3a]/10 border-y border-[#0b1f3a]/15">
            {SUMMARY.map(([k, v]) => (
              <div key={k} className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-3 py-2">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-foreground/55">{k}</dt>
                <dd className="text-[13px]">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div>
          <h2 className="flex items-center gap-2 font-display text-2xl">Cost build <span className={EX}>Example</span></h2>
          <dl className="mt-3 divide-y divide-[#0b1f3a]/10 border-y border-[#0b1f3a]/15" data-testid="sample-io-cost">
            {COST.map(([k, v, strong]) => (
              <div key={k} className={`flex items-baseline justify-between gap-3 py-2 ${strong ? "font-semibold" : ""}`}>
                <dt className="text-[13px]">{k}</dt>
                <dd className="tabular-nums text-[13px]">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-[12px] text-foreground/55">CAD, before applicable HST / GST / QST. 15% agency commission as used in these examples. Example figures.</p>
        </div>
      </section>

      <section className="mt-10">
        <h2 className="flex items-center gap-2 font-display text-2xl">Media plan: seven lines, four clinic layers <span className={EX}>Example</span></h2>
        <p className="mt-1 text-[13px] text-foreground/65">Clinic layers are shown by category and province only. Planned views are modelled planning estimates, not commitments.</p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] border-y border-[#0b1f3a]/15 text-left text-[13px]">
            <thead className="text-[11px] uppercase tracking-wider text-foreground/55">
              <tr><th className="py-2 pr-3 font-semibold">Line</th><th className="py-2 pr-3 font-semibold">Category</th><th className="py-2 pr-3 font-semibold">Clinic layer</th><th className="py-2 pr-3 font-semibold">Surface</th><th className="py-2 text-right font-semibold">Planned views</th></tr>
            </thead>
            <tbody className="divide-y divide-[#0b1f3a]/10">
              {LINES.map(([n, cat, layer, surface, views]) => (
                <tr key={n}><td className="py-2 pr-3 tabular-nums text-foreground/55">{n}</td><td className="py-2 pr-3">{cat}</td><td className="py-2 pr-3">{layer}</td><td className="py-2 pr-3">{surface}</td><td className="py-2 text-right tabular-nums">{views}</td></tr>
              ))}
              <tr className="font-semibold"><td className="py-2 pr-3" colSpan={4}>Total planned (modelled)</td><td className="py-2 text-right tabular-nums">1,675,733</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <ol className="mt-10 grid gap-4 md:grid-cols-3" data-testid="sample-io-steps">
        <li><p className="font-semibold">01 Request access.</p><p className="text-[13px] text-foreground/70">The agency and brand relationship is set up for an enterprise block.</p></li>
        <li><p className="font-semibold">02 Receive the insertion order.</p><p className="text-[13px] text-foreground/70">It names the block size, clinic layers, surfaces and dates.</p></li>
        <li><p className="font-semibold">03 Approve it, then it runs.</p><p className="text-[13px] text-foreground/70">Nothing goes live before sign-off.</p></li>
      </ol>

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <a href="/intake?ref=sample_io_agency_block" className="inline-flex h-11 items-center rounded-full bg-[#0b1f3a] px-5 text-sm font-bold text-white hover:bg-lime-300 hover:text-[#0b1f3a]" data-testid="sample-io-request">Request access →</a>
        <a href="/pilot/birch-reserve-sample-io-media-plan.pdf" className="text-[13px] font-semibold underline underline-offset-4" data-testid="sample-io-pdf">Sample IO and media plan (PDF, example data)</a>
        <a href="/examples/Birch-Reserve-Placement-Menu-EXAMPLE.pdf" className="text-[13px] font-semibold underline underline-offset-4" data-testid="sample-io-menu-pdf">Placement menu (PDF, example)</a>
        <a href="/pilot/birch-reserve-sample-campaign-report.pdf" className="text-[13px] font-semibold underline underline-offset-4" data-testid="sample-io-report-pdf">Example campaign report (PDF, example data)</a>
        <a href="/pilot/birch-reserve-pilot-buy-25k.pdf" className="text-[13px] font-semibold underline underline-offset-4" data-testid="sample-io-pilot-pdf">Example $25K CAD minimum block (PDF)</a>
        <a href="/pilot/birch-reserve-pilot-buy-50k.pdf" className="text-[13px] font-semibold underline underline-offset-4" data-testid="sample-io-pilot-50k-pdf">Example $50K CAD committed block (PDF)</a>
      </div>

      <aside className="mt-10 rounded-xl border border-[#0b1f3a]/15 bg-[#0b1f3a]/[0.03] p-4 text-[13px] text-foreground/75" data-testid="sample-io-self-serve">
        <p><span className="font-semibold text-[#0b1f3a]">Two trims.</span> This page is the agency partnership trim: agency blocks from a $25,000 CAD minimum, then $50,000 and $100,000+ multi-brand, placed on an insertion order, with agency commission included.
          A separate self-serve trim is paid by card, for brands spending under $1,000: the 7-day look ($190 CAD) and the category placement ($490 CAD). It is not the path shown here.</p>
      </aside>

      <p className="mt-8 text-[12px] text-foreground/55">
        Every figure on this page is an example for illustration. It is not a record of delivered media, reach or results.
        Seller: Silver Birch Growth Inc. · Toronto, Ontario · <a className="underline" href="mailto:randy@scalehealth.ca">Email sales</a>
      </p>
    </article>
  );
}
