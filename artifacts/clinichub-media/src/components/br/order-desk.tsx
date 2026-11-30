import { ArrowRight, Plus } from "lucide-react";
import { trackAttn } from "@/lib/attention";
import { priceFor } from "@/lib/currency";

/**
 * BR-89 (Randy, Nov 29 2026): the homepage opens as an order desk. Pick a placement, order it.
 * Every price is CAD with the same numbers as before ($190, $490, $1,900). Amounts are unchanged.
 * Detail lives in the folded rows. Copy rules: no reserve/lock wording, no guarantees, premium placements only.
 */
const cad = (n: number) => `$${n.toLocaleString("en-US")} CAD`;

type Row = {
  key: "look" | "reserve" | "exclusive";
  name: string;
  amount: number;
  line: string;
  cta: string;
  href: string;
  attn: string;
  details: string[];
  featured?: boolean;
};

export function OrderDesk() {
  const rows: Row[] = [
    {
      key: "look",
      name: "7-day look",
      amount: priceFor("hold-190", "usd"),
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
      amount: priceFor("reserve-490", "usd"),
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
      key: "exclusive",
      name: "Starter placement",
      amount: 1900,
      line: "The first step into a dedicated package.",
      cta: "Order the starter",
      href: "/starter?ref=home_desk&currency=cad", // the homepage is CAD, so the Starter opens in CAD (same $1,900)
      attn: "desk.starter",
      details: [
        "Counts in full toward a $5K–$50K CAD dedicated package in your category.",
        "Set on your insertion order. Nothing runs before you sign.",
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
            <span className="font-display text-[2.75rem] leading-none tracking-tight text-[#0b1f3a] md:text-5xl" data-testid={`home-strip-${r.key}-price`}>${r.amount.toLocaleString("en-US")}</span>
            <span className="text-[13px] font-semibold text-foreground/55">CAD</span>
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
            <span>{r.cta} · {cad(r.amount)}</span>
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
