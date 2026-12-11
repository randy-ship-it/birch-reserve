import { ArrowRight, Plus } from "lucide-react";
import { trackAttn } from "@/lib/attention";
import { priceFor, useCurrency } from "@/lib/currency";

/**
 * BR-89 (Randy, Nov 29 2026): the homepage opens as an order desk. Pick a placement, order it.
 * Prices follow the visitor's currency (Randy, Nov 30 2026): C$190 / C$490 or US$133 / US$344 from the server
 * table. v3 (Randy, Dec 4 2026 "publish v3"): the starter card is gone. The third column is the agency block, quoted
 * on an insertion order through /intake, with no public price.
 * Detail lives in the folded rows. Copy rules: no reserve/lock wording, no guarantees, premium placements only.
 */
type Row = {
  key: "look" | "reserve" | "agency";
  name: string;
  /** Card price, or null for a quoted block (shows "Quoted"). */
  amount: number | null;
  line: string;
  cta: string;
  href: string;
  attn: string;
  details: string[];
  featured?: boolean;
};

export function OrderDesk() {
  const { currency, prices } = useCurrency();
  const code = currency.toUpperCase();
  const rows: Row[] = [
    {
      key: "look",
      name: "7-day look",
      amount: priceFor("hold-190", currency, prices),
      line: "See your placement live for a week.",
      cta: "Start my look",
      href: "/buy?plan=hold-190&ref=home_desk",
      attn: "desk.look",
      details: [
        "Your creative shown in your category for 7 days.",
        "Converts in full to a category placement, or it is refunded.",
      ],
    },
    {
      key: "reserve",
      name: "Category placement",
      amount: priceFor("reserve-490", currency, prices),
      line: "All of it becomes media credit in your category.",
      cta: "Order a placement",
      href: "/buy?plan=reserve-490&ref=home_desk",
      attn: "desk.reserve",
      featured: true,
      details: [
        "100% media credit toward your insertion order.",
        "Refundable until 14 days before launch.",
        "Shared: more than one brand can run in a category.",
      ],
    },
    {
      key: "agency",
      name: "Agency blocks",
      amount: null,
      line: "From $25K CAD minimum. Category and multi-brand blocks at a negotiated CPM or CPC.",
      cta: "See agency blocks",
      href: "/agencies?ref=home_desk_agency#pilots",
      attn: "desk.agency",
      details: [
        "Quoted on an insertion order, with flexible spend-down and 15% agency commission included.",
        "It names the clinic layers, surfaces and dates. Nothing runs before you approve it.",
      ],
    },
  ];

  return (
    <ol className="grid border-y border-[#0b1f3a] md:grid-cols-3" data-testid="home-order-desk-list">
      {rows.map((r, i) => (
        <li
          key={r.key}
          className={`relative flex flex-col py-5 md:py-6 ${i > 0 ? "border-t border-[#0b1f3a]/15 md:border-l md:border-t-0" : ""} ${i === 0 ? "md:pr-8" : i === 1 ? "md:px-8" : "md:pl-8"}`}
          data-testid={`home-strip-${r.key}`}
        >
          {r.featured && <span className={`absolute inset-x-0 top-0 h-1 bg-lime-300 md:inset-x-8`} aria-hidden />}
          <p className="flex items-baseline gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-foreground/55">
            <span className="tabular-nums text-[#0b1f3a]/40">0{i + 1}</span>
            <span className={r.featured ? "text-[#0b1f3a]" : ""}>{r.name}</span>
          </p>
          <p className="mt-3 flex items-baseline gap-2">
            <span className="font-display text-[2.75rem] leading-none tracking-tight text-[#0b1f3a] md:text-5xl" data-testid={`home-strip-${r.key}-price`} data-currency-fixed>{r.amount === null ? "Quoted" : `$${r.amount.toLocaleString("en-US")}`}</span>
            {r.amount !== null && <span className="text-[13px] font-semibold text-foreground/55" data-testid={`home-strip-${r.key}-currency`}>{code}</span>}
          </p>
          <p className="mt-3 text-[15px] leading-snug text-foreground/75 md:min-h-[2.75em]">{r.line}</p>
          <a
            href={r.href}
            onClick={() => trackAttn(r.attn)}
            data-testid={`home-strip-${r.key}-cta`}
            className={`mt-5 inline-flex h-12 items-center justify-between gap-3 rounded-full px-5 text-[15px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0b1f3a]/40 ${
              r.featured ? "bg-[#0b1f3a] text-white hover:bg-lime-300 hover:text-[#0b1f3a]" : "border border-[#0b1f3a]/30 text-[#0b1f3a] hover:border-[#0b1f3a]"
            }`}
          >
            <span data-currency-fixed>{r.amount === null ? r.cta : `${r.cta} · $${r.amount.toLocaleString("en-US")} ${code}`}</span>
            <ArrowRight className="size-4 shrink-0" aria-hidden />
          </a>
          <details className="group mt-4" data-testid={`home-strip-${r.key}-more`}>
            <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-3 border-t border-[#0b1f3a]/10 pt-2 text-[13px] font-semibold text-[#0b1f3a]/75 [&::-webkit-details-marker]:hidden">
              What you get
              <Plus className="size-4 transition-transform group-open:rotate-45" aria-hidden />
            </summary>
            <ul className="mt-1 space-y-1.5 text-[13px] leading-relaxed text-foreground/70">
              {r.details.map((d) => (
                <li key={d} className="flex gap-2"><span aria-hidden className="mt-[0.55em] size-1 shrink-0 rounded-full bg-[#0b1f3a]/50" />{d}</li>
              ))}
            </ul>
          </details>
        </li>
      ))}
    </ol>
  );
}

/**
 * After you order (daily scan Nov 30 2026): the three steps that follow a card payment, right under the desk,
 * so a buyer sees the path before they click (pattern from retail media "start here" checklists).
 * Facts only from FLIGHT_TIMELINE (buyerComfort.ts): media credit, an insertion order names the clinic layer,
 * nothing runs until the buyer approves it. No turnaround times, no new terms.
 */
const AFTER_STEPS = [
  { t: "Pay by card", d: "Every dollar becomes media credit." },
  { t: "Get your insertion order", d: "It names the clinic layer, surface and dates." },
  { t: "Approve it, then it runs", d: "Nothing goes live before you sign off." },
] as const;

export function OrderAfter() {
  return (
    <div className="mt-5 grid gap-x-8 gap-y-3 md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-center" data-testid="home-order-after">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-foreground/50">After you order</p>
      <ol className="grid gap-2.5 md:grid-cols-3 md:gap-6">
        {AFTER_STEPS.map((s, i) => (
          <li key={s.t} className="flex items-start gap-2.5" data-testid={`home-order-after-${i + 1}`}>
            <span aria-hidden className="mt-[1px] inline-flex size-5 shrink-0 items-center justify-center rounded-full border border-[#0b1f3a]/25 text-[11px] font-semibold tabular-nums text-[#0b1f3a]/70">{i + 1}</span>
            <span className="text-[13px] leading-snug text-foreground/65"><span className="font-semibold text-[#0b1f3a]">{s.t}.</span> {s.d}</span>
          </li>
        ))}
      </ol>
      <a href="/sample-io?ref=home_desk" onClick={() => trackAttn("desk.sample_io")} className="text-[13px] font-semibold text-[#0b1f3a] underline decoration-[#0b1f3a]/30 underline-offset-4 hover:decoration-[#0b1f3a] md:whitespace-nowrap" data-testid="home-order-after-sample-io">See a sample IO <span aria-hidden>→</span></a>
    </div>
  );
}
