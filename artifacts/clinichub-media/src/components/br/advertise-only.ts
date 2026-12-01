/**
 * Advertise-only intake path (Randy, Dec 1 2026): a pure advertiser, no supply.
 * Display and native placements on the private commerce network, priced by CPM / CPC,
 * on one or more clinic layers that fit the buyer's customer niches.
 * Interest only — recorded in notes, no silent enrolment, no booking, no payment.
 */

export type IntakeLane = "supplier" | "advertise";

export type AdvertiseNiche =
  | "md_weight"
  | "postpartum"
  | "hormonal"
  | "menopause"
  | "sports"
  | "chronic_pain"
  | "sleep"
  | "premium_recovery";

export const ADVERTISE_NICHES: { key: AdvertiseNiche; label: string }[] = [
  { key: "md_weight", label: "MD-referred weight management" },
  { key: "postpartum", label: "Postpartum" },
  { key: "hormonal", label: "Hormonal health" },
  { key: "menopause", label: "Menopause" },
  { key: "sports", label: "Sports injury recovery" },
  { key: "chronic_pain", label: "Chronic pain" },
  { key: "sleep", label: "Sleep" },
  { key: "premium_recovery", label: "Premium recovery buyers" },
];

const NICHE_LABEL: Record<AdvertiseNiche, string> = Object.fromEntries(
  ADVERTISE_NICHES.map((c) => [c.key, c.label]),
) as Record<AdvertiseNiche, string>;

const NICHE_KEYS: AdvertiseNiche[] = ADVERTISE_NICHES.map((c) => c.key);

export function isAdvertiseNiche(v: unknown): v is AdvertiseNiche {
  return typeof v === "string" && (NICHE_KEYS as string[]).includes(v);
}

export function advertiseNichesFromSaved(raw: unknown): AdvertiseNiche[] {
  return Array.isArray(raw) ? raw.filter(isAdvertiseNiche) : [];
}

export function advertiseNote(niches: AdvertiseNiche[]): string {
  const picked = niches.length ? niches.map((k) => NICHE_LABEL[k]).join("; ") : "no niches selected yet";
  return `Advertise only (no supply): display and native ads, priced by CPM or CPC, on one or more hubs that fit the private commerce network. Niches: ${picked}. Interest only, no commitment, no payment.`;
}

export const ADVERTISE_ONLY_TAG = "Advertise only (no supply)";

export function isAdvertiseOnlyBlurb(blurb: string | null | undefined): boolean {
  return typeof blurb === "string" && /Advertise only \(no supply\)/i.test(blurb);
}
