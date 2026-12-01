/**
 * Supply Partner selector types and notes-only mapping (no auto-enrolment).
 */

export type SupplyPath = "only" | "maxed";
export type SupplyInterest = "hub" | "display" | "talk";

export type SupplyPartnerValue = {
  path: SupplyPath;
  interests: SupplyInterest[];
  perfOwnSite: boolean;
};

export const DEFAULT_SUPPLY: SupplyPartnerValue = { path: "maxed", interests: [], perfOwnSite: false };

export const SUPPLY_INTERESTS: { key: SupplyInterest; label: string }[] = [
  { key: "hub", label: "Activate your own hub ($0)" },
  { key: "display", label: "Display exposure (CPM / CPC)" },
  { key: "talk", label: "Not sure yet, talk to me" },
];

const INTEREST_LABEL: Record<SupplyInterest, string> = Object.fromEntries(
  SUPPLY_INTERESTS.map((c) => [c.key, c.label]),
) as Record<SupplyInterest, string>;

export function interestsNote(v: SupplyPartnerValue): string {
  const path = v.path === "maxed" ? "Supply Partner · Distribution Maxed" : "Supply Partner Only";
  const chips = v.interests.length ? v.interests.map((k) => INTEREST_LABEL[k]).join("; ") : "no extras selected";
  const own = v.perfOwnSite ? " Also asked about putting offers on their own website." : "";
  return `Supply path: ${path}. Interest (non-committal, no commitment, no payment): ${chips}.${own}`;
}

const INTEREST_KEYS: SupplyInterest[] = ["hub", "display", "talk"];

export function isSupplyInterest(v: unknown): v is SupplyInterest {
  return typeof v === "string" && (INTEREST_KEYS as string[]).includes(v);
}

export function supplyFromSaved(raw: unknown): SupplyPartnerValue | null {
  if (!raw || typeof raw !== "object") return null;
  const x = raw as Partial<SupplyPartnerValue>;
  return {
    path: x.path === "only" ? "only" : "maxed",
    interests: Array.isArray(x.interests) ? x.interests.filter(isSupplyInterest) : [],
    perfOwnSite: Boolean(x.perfOwnSite),
  };
}

