/**
 * First-step Supplier vs Advertise-only picker, plus the advertise-only niche panel.
 * Supplier still renders the existing Supply Partner cards unchanged.
 */
import type { KeyboardEvent } from "react";
import { ADVERTISE_NICHES, type AdvertiseNiche, type IntakeLane } from "@/components/br/advertise-only";
import { Details } from "@/components/br/details";

const laneCard = (on: boolean) =>
  `relative flex min-h-11 w-full cursor-pointer flex-col rounded-2xl border p-5 text-left text-[#0b1f3a] outline-none transition focus-visible:ring-2 focus-visible:ring-[#0b1f3a] focus-visible:ring-offset-2 ${on ? "border-[#0b1f3a] bg-white shadow-[inset_0_0_0_1.5px_#0b1f3a]" : "border-foreground/15 bg-white hover:border-foreground/40"}`;

export function IntakeLanePicker({ value, onChange }: { value: IntakeLane; onChange: (v: IntakeLane) => void }) {
  const pick = (v: IntakeLane) => onChange(v);
  const onKey = (v: IntakeLane) => (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pick(v);
    }
  };
  return (
    <div className="mb-3" data-testid="intake-lane-picker">
      <p className="mb-2 text-[13px] font-semibold text-[#0b1f3a]">How would you like to start?</p>
      <div className="grid gap-3 md:grid-cols-2 md:items-stretch" role="radiogroup" aria-label="How would you like to start?">
        <div
          className={laneCard(value === "supplier")}
          role="radio"
          aria-checked={value === "supplier"}
          tabIndex={0}
          data-testid="intake-lane-supplier"
          onClick={() => pick("supplier")}
          onKeyDown={onKey("supplier")}
        >
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-emerald-700">Pay on results</p>
          <h3 className="mt-1.5 text-[17px] font-bold leading-snug tracking-tight">Supplier</h3>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-foreground/70">Place your products with clinic partners on the private commerce network. You pay on results.</p>
        </div>
        <div
          className={laneCard(value === "advertise")}
          role="radio"
          aria-checked={value === "advertise"}
          tabIndex={0}
          data-testid="intake-lane-advertise"
          onClick={() => pick("advertise")}
          onKeyDown={onKey("advertise")}
        >
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-emerald-700">Display and native</p>
          <h3 className="mt-1.5 text-[17px] font-bold leading-snug tracking-tight">Advertise only</h3>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-foreground/70">Want exposure, without supplying products? Premium, targeted placements on hubs your customers already use.</p>
        </div>
      </div>
    </div>
  );
}

export function AdvertiseOnlyPanel({ niches, onChange }: { niches: AdvertiseNiche[]; onChange: (v: AdvertiseNiche[]) => void }) {
  const toggle = (key: AdvertiseNiche) => onChange(niches.includes(key) ? niches.filter((k) => k !== key) : [...niches, key]);
  return (
    <div className="mb-1" data-testid="advertise-only-panel">
      <div className="rounded-2xl border border-[#0b1f3a] bg-white p-5 shadow-[inset_0_0_0_1.5px_#0b1f3a]">
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-emerald-700">Private commerce network</p>
        <h3 className="mt-1.5 text-[17px] font-bold leading-snug tracking-tight text-[#0b1f3a]">Display and native ads on hubs that fit</h3>
        <p className="mt-1.5 text-[13.5px] leading-relaxed text-foreground/70">Premium, targeted placements — priced by CPM or CPC — on one or more clinic layers your customers already use. Pick the niches that fit. We'll follow up with options.</p>
        <p className="mt-3 text-[13px] font-semibold text-[#0b1f3a]">Niches (one or more)</p>
        <div className="mt-2 flex flex-wrap gap-2" data-testid="advertise-niches">
          {ADVERTISE_NICHES.map((c) => {
            const on = niches.includes(c.key);
            return (
              <button
                key={c.key}
                type="button"
                data-testid={`advertise-niche-${c.key}`}
                role="switch"
                aria-checked={on}
                onClick={() => toggle(c.key)}
                className={`inline-flex min-h-11 items-center rounded-full border px-3.5 text-[13px] font-semibold outline-none transition focus-visible:ring-2 focus-visible:ring-[#0b1f3a] focus-visible:ring-offset-2 ${on ? "border-[#0b1f3a] bg-[#0b1f3a] text-white" : "border-foreground/15 bg-white text-[#0b1f3a] hover:border-foreground/40"}`}
              >
                {c.label}
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-[13px] leading-snug text-foreground/60">Interest only. No commitment, no payment.</p>
        <Details label="How this works" testId="advertise-only-details" className="mt-2 text-[13.5px] leading-relaxed text-foreground/70">
          <p className="pt-2">Highly targeted sub-niches within health and wellness — for example, people referred by a physician for weight management, or high-value customers buying premium recovery products. We match you to clinic layers that fit. Nothing is booked or charged until you approve an insertion order. A planning conversation, not a guarantee.</p>
        </Details>
      </div>
    </div>
  );
}
