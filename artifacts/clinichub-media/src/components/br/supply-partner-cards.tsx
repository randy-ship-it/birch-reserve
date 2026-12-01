/**
 * Default /intake top selector (replaces the program radios + role checkboxes).
 *
 * Mapping (non-committal — do not auto-enrol as a hub or display buyer):
 *  - Both paths keep roles.supplier = true, roles.hub = false, roles.accelerate = false.
 *  - Interest chips are recorded in `interests` and appended to payload.notes via interestsNote().
 *  - The quiet "own website" link sets perfOnly, same as today's performance-only program.
 */
import { useState } from "react";
import { DEFAULT_SUPPLY, SUPPLY_INTERESTS, interestsNote, type SupplyInterest, type SupplyPath, type SupplyPartnerValue } from "@/components/br/supply-partner";

export type { SupplyPath, SupplyInterest, SupplyPartnerValue } from "@/components/br/supply-partner";
export { DEFAULT_SUPPLY, SUPPLY_INTERESTS, interestsNote, isSupplyInterest, supplyFromSaved } from "@/components/br/supply-partner";

export function SupplyPartnerCards({
  value,
  onChange,
}: {
  value: SupplyPartnerValue;
  onChange: (v: SupplyPartnerValue) => void;
}) {
  const setPath = (path: SupplyPath) => onChange({ ...value, path, interests: path === "maxed" ? value.interests : [] });
  const toggle = (key: SupplyInterest) => {
    const next = value.interests.includes(key) ? value.interests.filter((k) => k !== key) : [...value.interests, key];
    onChange({ ...value, path: "maxed", interests: next });
  };
  const card = (on: boolean, recommended = false) =>
    `relative flex min-h-11 w-full cursor-pointer flex-col rounded-2xl border p-5 text-left text-[#0b1f3a] outline-none transition focus-visible:ring-2 focus-visible:ring-[#0b1f3a] focus-visible:ring-offset-2 ${recommended ? "pt-8" : ""} ${on ? "border-[#0b1f3a] bg-white shadow-[inset_0_0_0_1.5px_#0b1f3a]" : "border-foreground/15 bg-white hover:border-foreground/40"}`;

  return (
    <div className="mb-1" data-testid="supply-partner-selector">
      <div className="grid gap-3 md:grid-cols-2 md:items-stretch" role="radiogroup" aria-label="How you'd like to work with us">
        <div
          className={card(value.path === "only")}
          role="radio"
          aria-checked={value.path === "only"}
          tabIndex={0}
          data-testid="supply-path-only"
          onClick={() => setPath("only")}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setPath("only");
            }
          }}
        >
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-emerald-700">Pay on results</p>
          <h3 className="mt-1.5 text-[17px] font-bold leading-snug tracking-tight">Supply Partner Only</h3>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-foreground/70">Your products and services are placed with our clinic partners and the Scale network (200+). You pay on results.</p>
        </div>
        <div
          className={card(value.path === "maxed", true)}
          role="radio"
          aria-checked={value.path === "maxed"}
          tabIndex={0}
          data-testid="supply-path-maxed"
          onClick={(e) => {
            if ((e.target as HTMLElement).closest("[data-chip]")) return;
            setPath("maxed");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setPath("maxed");
            }
          }}
        >
          <span className="absolute -top-2.5 right-4 rounded-full bg-[#0b1f3a] px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-white">Recommended</span>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-emerald-700">Most brands want this</p>
          <h3 className="mt-1.5 text-[17px] font-bold leading-snug tracking-tight">Supply Partner · Distribution Maxed</h3>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-foreground/70">Everything in Supply Partner Only, plus optional ways to go further. Pick any interest below — or none.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {SUPPLY_INTERESTS.map((c) => {
              const on = value.interests.includes(c.key);
              return (
                <button
                  key={c.key}
                  type="button"
                  data-chip={c.key}
                  data-testid={`supply-interest-${c.key}`}
                  role="switch"
                  aria-checked={on}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggle(c.key);
                  }}
                  className={`inline-flex min-h-11 items-center rounded-full border px-3.5 text-[13px] font-semibold outline-none transition focus-visible:ring-2 focus-visible:ring-[#0b1f3a] focus-visible:ring-offset-2 ${on ? "border-[#0b1f3a] bg-[#0b1f3a] text-white" : "border-foreground/15 bg-white text-[#0b1f3a] hover:border-foreground/40"}`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-[13px] leading-snug text-foreground/60">Interested only. No commitment, no payment. We'll follow up with options.</p>
        </div>
      </div>
      <p className="mt-3 rounded-xl bg-foreground/[0.04] px-3.5 py-3 text-[13.5px] leading-relaxed text-foreground/75">Your own hub is a branded site where your audience can book care and buy products. It costs nothing to set up.</p>
      <p className="mt-1 text-[13.5px] leading-relaxed text-foreground/60">
        Rather put offers on your own website, not through clinic partners?{" "}
        <button
          type="button"
          data-testid="supply-perf-own-site"
          className="inline-flex min-h-11 items-center font-semibold text-[#0b1f3a] underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-[#0b1f3a] focus-visible:ring-offset-2"
          onClick={() => onChange({ ...value, perfOwnSite: !value.perfOwnSite })}
        >
          Tell us — we'll follow up.
        </button>
      </p>
      {value.perfOwnSite ? (
        <p className="mt-2 rounded-xl bg-lime-50 px-3.5 py-3 text-[13.5px] font-semibold leading-snug text-[#0b1f3a]" data-testid="perf-only-note">
          Noted: you'd rather put offers on your own website. We'll follow up about that. You can still choose a path above and get your kit.
        </p>
      ) : null}
    </div>
  );
}

export function useSupplyPartner(initial: SupplyPartnerValue = DEFAULT_SUPPLY) {
  const [value, setValue] = useState<SupplyPartnerValue>(initial);
  return { value, setValue, note: interestsNote(value) };
}
