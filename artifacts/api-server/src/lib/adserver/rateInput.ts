/**
 * Validation for negotiated rates and agency commission set in /ads/admin. Pure module (no I/O) so it is unit tested.
 * Rates are entered in CAD major units ("52.50") and stored as integer cents. Blank clears a value.
 */
import { PLACEMENTS, type Placement } from "./config";
import type { PlacementRates } from "./engine";

/** Sane bounds (CAD): CPM $1.00 to $500.00 per 1,000 viewable impressions, CPC $0.05 to $50.00 per click. */
export const RATE_BOUNDS = { cpmCents: [100, 50_000], cpcCents: [5, 5_000] } as const;
/** Commission is a share of delivered spend: 0% to 50%, in 0.01% steps (basis points). */
export const COMMISSION_MAX_BPS = 5_000;

export type RatesInput = {
  negotiatedCpmCents: number | null;
  negotiatedCpcCents: number | null;
  placementRates: PlacementRates | null;
  commissionBps: number | null;
};

const isBlank = (v: unknown) => v === undefined || v === null || (typeof v === "string" && v.trim() === "");

/** "52.50" / 52.5 → 5250 cents. Returns null for blank, or an error string. */
export function parseCad(v: unknown, bounds: readonly [number, number], label: string): { cents: number | null; error?: string } {
  if (isBlank(v)) return { cents: null };
  const raw = typeof v === "number" ? String(v) : String(v).trim().replace(/^\$/, "").replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return { cents: null, error: `${label} must be a positive CAD amount with at most 2 decimals.` };
  const cents = Math.round(Number(raw) * 100);
  if (cents < bounds[0] || cents > bounds[1]) return { cents: null, error: `${label} must be between $${(bounds[0] / 100).toFixed(2)} and $${(bounds[1] / 100).toFixed(2)} CAD.` };
  return { cents };
}

export function parseCommissionPct(v: unknown): { bps: number | null; error?: string } {
  if (isBlank(v)) return { bps: null };
  const raw = String(v).trim().replace(/%$/, "");
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return { bps: null, error: "Commission % must be a number with at most 2 decimals." };
  const bps = Math.round(Number(raw) * 100);
  if (bps <= 0) return { bps: null }; // 0 or blank = no commission tracked
  if (bps > COMMISSION_MAX_BPS) return { bps: null, error: `Commission can be at most ${COMMISSION_MAX_BPS / 100}%.` };
  return { bps };
}

/**
 * Body shape: { cpm, cpc, commissionPct, placements: { post_purchase: { cpm, cpc }, ... } } or the flat form fields cpm_<placement> / cpc_<placement> (all optional, blank clears).
 * The whole rate set is replaced by what is sent, so the form always shows and saves the full picture.
 */
export function parseRatesInput(b: Record<string, unknown>): { value?: RatesInput; error?: string } {
  const cpm = parseCad(b.cpm, RATE_BOUNDS.cpmCents, "CPM");
  if (cpm.error) return { error: cpm.error };
  const cpc = parseCad(b.cpc, RATE_BOUNDS.cpcCents, "CPC");
  if (cpc.error) return { error: cpc.error };
  const com = parseCommissionPct(b.commissionPct);
  if (com.error) return { error: com.error };
  const out: PlacementRates = {};
  const src: Record<string, unknown> = b.placements && typeof b.placements === "object" ? { ...(b.placements as Record<string, unknown>) } : {};
  // The admin form posts flat fields: cpm_<placement> and cpc_<placement>.
  for (const pl of PLACEMENTS) {
    if (b[`cpm_${pl}`] !== undefined || b[`cpc_${pl}`] !== undefined) src[pl] = { cpm: b[`cpm_${pl}`], cpc: b[`cpc_${pl}`] };
  }
  for (const [k, raw] of Object.entries(src)) {
    if (!(PLACEMENTS as readonly string[]).includes(k)) return { error: `Unknown placement "${k.slice(0, 40)}".` };
    const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    const pm = parseCad(o.cpm, RATE_BOUNDS.cpmCents, `${k} CPM`);
    if (pm.error) return { error: pm.error };
    const pc = parseCad(o.cpc, RATE_BOUNDS.cpcCents, `${k} CPC`);
    if (pc.error) return { error: pc.error };
    if (pm.cents !== null || pc.cents !== null) out[k as Placement] = { ...(pm.cents !== null ? { cpmCents: pm.cents } : {}), ...(pc.cents !== null ? { cpcCents: pc.cents } : {}) };
  }
  return { value: { negotiatedCpmCents: cpm.cents, negotiatedCpcCents: cpc.cents, placementRates: Object.keys(out).length ? out : null, commissionBps: com.bps } };
}

/** Normalise what is stored in the jsonb column (defensive: ignores unknown placements and bad numbers). */
export function normalizePlacementRates(v: unknown): PlacementRates | null {
  let o: unknown = v;
  if (typeof o === "string") {
    try { o = JSON.parse(o); } catch { return null; }
  }
  if (!o || typeof o !== "object") return null;
  const out: PlacementRates = {};
  for (const p of PLACEMENTS) {
    const r = (o as Record<string, { cpmCents?: unknown; cpcCents?: unknown } | undefined>)[p];
    if (!r) continue;
    const cpm = typeof r.cpmCents === "number" && r.cpmCents > 0 ? Math.round(r.cpmCents) : null;
    const cpc = typeof r.cpcCents === "number" && r.cpcCents > 0 ? Math.round(r.cpcCents) : null;
    if (cpm || cpc) out[p] = { ...(cpm ? { cpmCents: cpm } : {}), ...(cpc ? { cpcCents: cpc } : {}) };
  }
  return Object.keys(out).length ? out : null;
}

/** One-line description of a rate set, for the audit log and the admin console. */
export function describeRates(r: Pick<RatesInput, "negotiatedCpmCents" | "negotiatedCpcCents" | "placementRates" | "commissionBps">): string {
  const d = (c: number) => `$${(c / 100).toFixed(2)}`;
  const parts: string[] = [];
  parts.push(r.negotiatedCpmCents ? `CPM ${d(r.negotiatedCpmCents)}` : "CPM starter");
  parts.push(r.negotiatedCpcCents ? `CPC ${d(r.negotiatedCpcCents)}` : "CPC starter");
  for (const [k, v] of Object.entries(r.placementRates ?? {})) parts.push(`${k}: ${[v?.cpmCents ? `CPM ${d(v.cpmCents)}` : "", v?.cpcCents ? `CPC ${d(v.cpcCents)}` : ""].filter(Boolean).join(" / ")}`);
  parts.push(r.commissionBps ? `commission ${(r.commissionBps / 100).toFixed(2)}%` : "no commission");
  return parts.join(" · ");
}
