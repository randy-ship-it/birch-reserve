/**
 * ONE FORM intake, the default on /intake (Randy voice 8:30 AM + via Emma 9:34 AM ET, Nov 19 2026).
 * - Default /intake top selector (Dec 1 2026): two Supply Partner cards. Roles stay supplier-only so nobody is
 *   silently enrolled as a hub or display buyer. Interest chips and the quiet own-site path are recorded in notes.
 *   The /intake/supplier preset is unchanged. Category / area placements keep their own page. Visitor copy never says
 *   advertiser / publisher / sponsor.
 * - Fast first: website + work email + one button. Shared answers (brand, location, categories, SKUs, audience) are
 *   optional here and asked ONCE for both sides. Role-specific detail comes after the submit (IntakeDetails), prefilled,
 *   updating the same record. Friday is contacted only on the final click (server routes add the secret).
 */
import { HubDemandCard } from "@/components/br/hundred";
import { PromoBox } from "@/components/br/promo-box";
import { skinText } from "@/lib/siteSkin";
import { IntakeWarnings } from "@/components/br/intake-warnings";
import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { ArrowRight, Check, ChevronDown, Loader2, ShieldAlert } from "lucide-react";
import type { IntakeRole } from "../../../../api-server/src/lib/overhaul/brandIntake";
import { FRIDAY_CATEGORIES } from "../../../../api-server/src/lib/kitCalc/fridayV12";
import { HELD_COPY, PARTIAL_EMAIL_RE, adapterMode, fridayIntake, reportPath, saveRef, type IntakeRef } from "@/lib/fridayBrandIntake";
import { basePayload } from "@/components/br/intake-kit";
import { LeadGatesStatus, PrimaryCta } from "@/components/br/intake-sell";
import { DEFAULT_MARKET, MarketPicker } from "@/components/br/intake-geo";
import type { Market } from "../../../../api-server/src/lib/kitCalc/channelGeo";
import { errorDetail, fieldStart, trackIntake, type IntakeSide } from "@/lib/intakeTrack";
import { reviewGates, type LeadGates } from "@/lib/fridayBrandIntake";
import { savePrefill } from "@/lib/intakePrefill";
import { birchHref } from "@/lib/shareTrack";
import { hubEstimateNote } from "@/lib/hubEstimateNote";
import { FastReport, type QuickResult } from "@/components/br/fast-report";
import { numOrU, type SharedAnswers } from "@/components/br/intake-details";
import { Details } from "@/components/br/details";
import { cleanPhysical, inLocationReach, type PhysicalAnswer } from "../../../../api-server/src/lib/overhaul/inLocation";
import { FieldError, SavedNote, StepHeader } from "@/components/br/form-steps";
import { clearSaved, fieldError, loadSaved, saveForm } from "@/lib/form-save";
import { AdActivation } from "@/components/br/ad-activation";
import { PERF_ONLY_PROGRAM_NOTE } from "../../../../api-server/src/lib/overhaul/performanceOnly";
import { DEFAULT_SUPPLY, SupplyPartnerCards, interestsNote, supplyFromSaved, type SupplyPartnerValue } from "@/components/br/supply-partner-cards";
import { AdvertiseOnlyPanel, IntakeLanePicker } from "@/components/br/advertise-only-panel";
import { advertiseNichesFromSaved, advertiseNote, type AdvertiseNiche, type IntakeLane } from "@/components/br/advertise-only";
import { DemandAsk, PathBuyNow, PathPicker, SupplierDone, SupplierFees, VerticalPicker, anyPath, brandFromUrl, hubSlugOf, pathLabels, pathsFromUrl, rolesForPaths, verticalCats, verticalLabels, type IntakePreset, type PathKey, type Paths, type VerticalKey } from "@/components/br/supplier-mode";
import { RESERVE_HREF, lookHref } from "@/components/br/pricing";
import { BuyJourney } from "@/components/br/journey";
import { priceLabels, useAvailability } from "@/components/br/prime-hero";

/** "Do you have physical locations?" (Randy, Nov 19 2026 10:54 AM ET): yes/no; if yes, how many + monthly visitors. */
export type PhysForm = { has: boolean | null; locations: string; visitors: string; basis: "per_location" | "total" };
export const EMPTY_PHYS: PhysForm = { has: null, locations: "", visitors: "", basis: "per_location" };
export const physOf = (p: PhysForm): PhysicalAnswer | undefined => (p.has === null ? undefined : cleanPhysical({ has: p.has, locations: numOrU(p.locations), visitors_month: numOrU(p.visitors), basis: p.basis }) ?? undefined);
const fmt = (n: number) => n.toLocaleString("en-US");

export function LocationsQuestion({ value: p, onChange, side }: { value: PhysForm; onChange: (p: PhysForm) => void; side: IntakeSide }) {
  const seg = (on: boolean) => `inline-flex min-h-11 items-center rounded-full px-4 text-sm font-bold transition ${on ? "bg-[#0b1f3a] text-white" : "bg-white text-foreground/75 ring-1 ring-foreground/15 hover:ring-foreground/40"}`;
  const reach = inLocationReach(physOf(p));
  return (
    <div className="mt-4 border-t border-foreground/10 pt-4" data-testid="intake-locations">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-sm font-semibold text-[#0b1f3a]">Physical locations?</span>
        <button type="button" aria-pressed={p.has === true} onClick={() => { onChange({ ...p, has: true }); trackIntake(side, "field_start", "locations", { dedupe: true }); }} className={seg(p.has === true)} data-testid="locations-yes">Yes</button>
        <button type="button" aria-pressed={p.has === false} onClick={() => onChange({ ...p, has: false })} className={seg(p.has === false)} data-testid="locations-no">No</button>
      </div>
      {p.has ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-[8rem_1fr]">
          <label className="block min-w-0"><span className="text-[11px] font-bold uppercase tracking-wide text-foreground/55">Locations</span>
          <input data-testid="locations-count" aria-label="Number of locations" inputMode="numeric" value={p.locations} onChange={(e) => onChange({ ...p, locations: e.target.value })} placeholder="e.g. 12" className={`mt-0.5 ${small}`} /></label>
          <label className="block min-w-0"><span className="text-[11px] font-bold uppercase tracking-wide text-foreground/55">Visitors a month (est.)</span>
          <div className="mt-0.5 flex min-w-0 gap-2">
            <input data-testid="locations-visitors" aria-label="Estimated visitors a month" inputMode="numeric" value={p.visitors} onChange={(e) => onChange({ ...p, visitors: e.target.value })} placeholder="e.g. 3000" className={`${small} min-w-0`} />
            <div className="flex shrink-0 rounded-xl bg-white p-0.5 ring-1 ring-foreground/15" role="radiogroup" aria-label="Visitors are">
              {(["per_location", "total"] as const).map((b) => (
                <button key={b} type="button" role="radio" aria-checked={p.basis === b} onClick={() => onChange({ ...p, basis: b })} data-testid={`locations-basis-${b}`} className={`inline-flex min-h-11 items-center rounded-lg px-2.5 text-xs font-bold ${p.basis === b ? "bg-[#0b1f3a] text-white" : "text-foreground/70"}`}>{b === "total" ? "total" : "each"}</button>
              ))}
            </div>
          </div></label>
          {reach ? <p className="text-[12px] text-foreground/65 sm:col-span-2" data-testid="locations-reach">≈ {fmt(reach.monthlyVisits)} in-person visits a month. Shown in your kit as In-location display.</p> : null}
        </div>
      ) : null}
    </div>
  );
}

const hostOf = (w: string) => w.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").split(/[/?#]/)[0]!.toLowerCase().slice(0, 80) || "your site";
const input = "h-12 w-full rounded-xl border border-foreground/20 bg-white px-3 text-base outline-none focus:border-foreground focus:ring-2 focus:ring-accent";
const small = "h-11 w-full rounded-xl border border-foreground/20 bg-white px-3 text-sm outline-none focus:border-foreground";
const ERR: Record<string, string> = { fast_needs_website_email: "Add your website and a work email to get your free Monetization Kit.", too_fast: "One sec: give it a moment and try again.", email: "Use a valid work email.", website: "Add your website.", individual_data: "Please keep it to business-level details (no customer names or contacts).", rate_limited: "Too many tries. Please wait a minute." };

export type OneFormRoles = { supplier: boolean; hub: boolean; accelerate: boolean };
export const rolesOf = (r: OneFormRoles): IntakeRole[] => [...(r.supplier ? (["supplier"] as const) : []), ...(r.hub ? (["publisher"] as const) : []), ...(r.supplier && r.accelerate ? (["kit"] as const) : [])];
const EMPTY_SHARED: SharedAnswers = { brand: "", categories: [], skus: "", audience: "" };

/** BR-83: a quiet track-and-knob switch; the button keeps role="switch" + aria-checked. Text stays for screen-reader-free tests via data-static-toggle. */
function Switch({ on }: { on: boolean }) {
  return (
    <span aria-hidden data-static-toggle data-state={on ? "on" : "off"} className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition ${on ? "bg-[#0b1f3a]" : "bg-foreground/20"}`}>
      <span className={`absolute left-0.5 size-5 rounded-full bg-white shadow transition-transform ${on ? "translate-x-4" : ""}`} />
      <span className="sr-only">{on ? "On" : "Off"}</span>
    </span>
  );
}

/** Optional agency-partner intros: same On/Off pill as Accelerate, restyled for the light form surface (Randy, Nov 24 2026). */
function AgencyPartnerToggle({ on, onClick }: { on: boolean; onClick: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={onClick} data-testid="intake-agency-partner" className="mt-4 flex w-full items-center gap-3 border-t border-foreground/10 pt-4 text-left text-[#0b1f3a] transition">
      <span className="min-w-0 flex-1">
        <span className="text-sm font-semibold">Want intros to our agency partners?</span>
        <span className="mt-0.5 block text-[12px] leading-snug text-foreground/60">Creative, new distribution channels, full-service ad buying, and end-to-end campaign management.</span>
      </span>
      <Switch on={on} />
    </button>
  );
}

/** preset "supplier" (/intake/supplier): exposure ladder instead of role cards, brand prefill (?brand=), quiet fees, own hub as pending approval. No preset = the default /intake, unchanged. */
export function IntakeShortForm({ onExpand, preset }: { onExpand?: (side: IntakeSide) => void; preset?: IntakePreset }) {
  const sup = preset === "supplier";
  const [r, setR] = useState<OneFormRoles>({ supplier: true, hub: false, accelerate: false });
  // Performance only (quiet own-site link, or ?program=performance-only) sends the supplier role alone and tags the lead in notes.
  const [perfOnly, setPerfOnly] = useState<boolean>(() => !sup && typeof window !== "undefined" && new URLSearchParams(window.location.search).get("program") === "performance-only");
  const [supply, setSupply] = useState<SupplyPartnerValue>(() => ({ ...DEFAULT_SUPPLY, perfOwnSite: !sup && typeof window !== "undefined" && new URLSearchParams(window.location.search).get("program") === "performance-only" }));
  const [lane, setLane] = useState<IntakeLane>("supplier");
  const [niches, setNiches] = useState<AdvertiseNiche[]>([]);
  const advertise = !sup && lane === "advertise";
  // Supplier preset paths (Nov 26 2026): pick some or all; categories multi-select; optional demand question.
  const [paths, setPaths] = useState<Paths>(() => (sup ? pathsFromUrl() : { supply: true, hub: false, display: false, ads: false }));
  const [verts, setVerts] = useState<VerticalKey[]>([]);
  const [demand, setDemand] = useState(false);
  const price = priceLabels(useAvailability());
  const togglePath = (k: PathKey) => { setPaths((c) => ({ ...c, [k]: !c[k] })); trackIntake("advertiser", "field_start", k === "hub" ? "add_hub" : k === "supply" ? "supplier" : "accelerate", { dedupe: true }); };
  const toggleVert = (k: VerticalKey) => setVerts((c) => (c.includes(k) ? c.filter((x) => x !== k) : [...c, k]));
  const supHub = sup && paths.hub;
  const roles: IntakeRole[] = sup ? rolesForPaths(paths) : advertise ? (["kit"] as IntakeRole[]) : rolesOf(r);
  const side = sup ? (paths.hub && !paths.supply && !paths.display && !paths.ads ? "publisher" : "advertiser") : "advertiser";
  const [market, setMarketRaw] = useState<Market>(DEFAULT_MARKET);
  const [marketTouched, setMarketTouched] = useState(false);
  const setMarket = (m: Market) => { setMarketTouched(true); setMarketRaw(m); };
  const [shared, setShared] = useState<SharedAnswers>(() => (sup ? { ...EMPTY_SHARED, brand: brandFromUrl() } : EMPTY_SHARED));
  const [phys, setPhys] = useState<PhysForm>(EMPTY_PHYS);
  const [agencyPartner, setAgencyPartner] = useState(false);
  const [more, setMore] = useState(false);
  const [website, setWebsite] = useState("");
  const [email, setEmail] = useState("");
  const [hp, setHp] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ ref: IntakeRef; held: boolean; gates: LeadGates | null } | null>(null);
  const [quick, setQuick] = useState<QuickResult | null>(null);
  const t0 = useRef(Date.now());
  useEffect(() => trackIntake(side, "view", "intake", { dedupe: true }), [side]);
  // Drop-off nudge resume link (Randy, Nov 19 2026 10:54 AM ET): /intake?resume=<signed token> reopens the form
  // prefilled (email, website, roles). ?mock=1&resume=demo shows the prefilled state on previews without the API.
  const [resumed, setResumed] = useState(false);
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("resume");
    if (!t) return;
    const apply = (x: { email?: string; website?: string; roles?: string[] }) => {
      if (x.email) setEmail(x.email);
      if (x.website) setWebsite(x.website);
      if (x.roles?.length) {
        const adsOnly = x.roles.includes("kit") && !x.roles.includes("supplier") && !x.roles.includes("publisher");
        if (adsOnly && !sup) { setLane("advertise"); setR({ supplier: false, hub: false, accelerate: false }); }
        else setR((c) => ({ supplier: x.roles!.includes("supplier") || (!x.roles!.includes("publisher") && c.supplier), hub: x.roles!.includes("publisher"), accelerate: x.roles!.includes("kit") }));
      }
      setResumed(true);
      trackIntake(side, "step_complete", "resume", { dedupe: true });
    };
    if (t === "demo" && adapterMode() === "mock") return apply({ email: "test+resume@silverbirchgrowth.com", website: "example-brand.com", roles: ["supplier", "publisher"] });
    fetch(`/v1/kit-resume?t=${encodeURIComponent(t)}`).then((r) => (r.ok ? r.json() : null)).then((x) => x && apply(x)).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Save-as-you-type (Randy, voice, Nov 21 2026): a refresh keeps the answers. This browser only; cleared on submit.
  // A ?resume= link wins over local answers.
  const SAVE_KEY = `intake:${sup ? "supplier" : "default"}`;
  const [localRestored, setLocalRestored] = useState(false);
  const [touched, setTouched] = useState<{ website?: boolean; email?: boolean }>({});
  const loaded = useRef(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("resume")) { loaded.current = true; return; }
    const x = loadSaved<{ website: string; email: string; r: OneFormRoles; phys: PhysForm; shared: SharedAnswers; agencyPartner?: boolean; paths?: Paths; verts?: VerticalKey[]; demand?: boolean; supply?: SupplyPartnerValue; lane?: IntakeLane; niches?: AdvertiseNiche[] }>(SAVE_KEY);
    if (x && (x.website || x.email)) {
      if (x.website) setWebsite(String(x.website));
      if (x.email) setEmail(String(x.email));
      if (sup && x.r && typeof x.r === "object" && (x.r.supplier || x.r.hub)) setR({ supplier: Boolean(x.r.supplier), hub: Boolean(x.r.hub), accelerate: Boolean(x.r.accelerate) });
      if (!sup) {
        const restored = supplyFromSaved(x.supply);
        if (restored) { setSupply(restored); setPerfOnly(restored.perfOwnSite); }
        if (x.lane === "advertise") { setLane("advertise"); setR({ supplier: false, hub: false, accelerate: false }); }
        else setR({ supplier: true, hub: false, accelerate: false });
        setNiches(advertiseNichesFromSaved(x.niches));
      }
      if (x.phys && typeof x.phys === "object") setPhys({ ...EMPTY_PHYS, ...x.phys });
      if (x.shared && typeof x.shared === "object") setShared((cur) => ({ ...cur, ...x.shared, categories: Array.isArray(x.shared!.categories) ? x.shared!.categories.slice(0, 3) : cur.categories }));
      if (typeof x.agencyPartner === "boolean") setAgencyPartner(x.agencyPartner);
      if (sup && x.paths && typeof x.paths === "object") setPaths({ supply: Boolean(x.paths.supply), hub: Boolean(x.paths.hub), display: Boolean(x.paths.display), ads: Boolean(x.paths.ads) });
      if (sup && Array.isArray(x.verts)) setVerts(x.verts.filter((v): v is VerticalKey => ["recovery", "longevity", "sleep", "fitness", "nutrition"].includes(String(v))));
      if (sup && typeof x.demand === "boolean") setDemand(x.demand);
      setLocalRestored(true);
    }
    loaded.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!loaded.current || submitted.current) return;
    if (website.trim() || email.trim()) saveForm(SAVE_KEY, { website, email, r, phys, shared, agencyPartner, ...(sup ? { paths, verts, demand } : { supply, lane, niches }) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [website, email, r, phys, shared, agencyPartner, paths, verts, demand, supply, lane, niches]);
  const startOver = () => { clearSaved(SAVE_KEY); setWebsite(""); setEmail(""); setPhys(EMPTY_PHYS); setAgencyPartner(false); setShared(sup ? { ...EMPTY_SHARED, brand: brandFromUrl() } : EMPTY_SHARED); setLocalRestored(false); setTouched({}); if (!sup) { setSupply(DEFAULT_SUPPLY); setPerfOnly(false); setLane("supplier"); setNiches([]); setR({ supplier: true, hub: false, accelerate: false }); } };
  const fieldErrs = { website: fieldError("website", website), email: fieldError("email", email) };
  const toggleCat = (k: string) => setShared((s) => ({ ...s, categories: s.categories.includes(k) ? s.categories.filter((x) => x !== k) : s.categories.length >= 3 ? s.categories : [...s.categories, k] }));

  // Supplier preset blurb lines (land in the lead blurb; Friday v1 has no fields for these).
  const supNotes = () => [
    `Supplier intake (/intake/supplier) paths: ${pathLabels(paths).join(", ") || "none picked"}${paths.hub ? " (own clinic layer pending approval)" : ""}.`,
    ...(verts.length ? [`Categories: ${verticalLabels(verts).join(", ")}.`] : []),
    ...(demand ? ["Demand inquiry: asked what demand / interest we see for their categories."] : []),
    ...(paths.display ? ["CPC requested (no published CPC price yet)."] : []),
    ...(hubEstimateNote() ? [hubEstimateNote()!] : []),
  ];
  const buildPayload = () => ({
    ...basePayload(roles[0]!),
    roles,
    ...(marketTouched && market.sells_in.length ? { market } : {}),
    ...(shared.brand.trim() ? { company_name: shared.brand.trim() } : {}),
    agency_partner_interest: agencyPartner,
    shared: { categories: sup && verts.length ? verticalCats(verts) : shared.categories, skus: numOrU(shared.skus), audience_customers: numOrU(shared.audience), ...(physOf(phys) ? { physical: physOf(phys) } : {}) },
    // Supplier preset + own hub: the hub is created as pending_approval (Randy or Jon approve; never auto-publish).
    ...(sup ? {} : { notes: [...(advertise ? [advertiseNote(niches)] : [...(perfOnly ? [PERF_ONLY_PROGRAM_NOTE] : []), interestsNote(supply)]), ...(hubEstimateNote() ? [hubEstimateNote()!] : [])] }),
    ...(sup ? { notes: supNotes() } : {}),
    ...(supHub ? { hub_request: { role: "supplier" as const, status: "pending_approval" as const, ...(shared.brand.trim() ? { hub_name: shared.brand.trim().slice(0, 120) } : {}), ...(hubSlugOf(shared.brand.trim() || hostOf(website).split(".")[0]!) ? { hub_slug: hubSlugOf(shared.brand.trim() || hostOf(website).split(".")[0]!) } : {}) } } : {}),
  });
  // Partial lead (Randy via Emma, Nov 19 2026 10:21 AM ET): once the email is valid, save what's filled in
  // (debounced) and keep updating the SAME record. It stays "abandoned" until the final click flips it to submitted.
  // Never without a valid email; never for the honeypot. ?mock=1 keeps it in this browser.
  const partialRef = useRef<IntakeRef | null>(null);
  const partialBusy = useRef<Promise<void> | null>(null);
  const partialSig = useRef("");
  const submitted = useRef(false);
  const emailOk = PARTIAL_EMAIL_RE.test(email.trim());
  const partialKey = JSON.stringify([email.trim(), website.trim(), roles, shared, phys, agencyPartner, marketTouched ? market : null, sup ? [paths, verts, demand] : [supply, lane, niches]]);
  useEffect(() => {
    if (!emailOk || hp || submitted.current || partialKey === partialSig.current) return;
    const t = window.setTimeout(() => {
      if (submitted.current) return;
      const run = async () => {
        await partialBusy.current;
        if (submitted.current || partialKey === partialSig.current) return;
        try {
          partialRef.current = await fridayIntake().partial(partialRef.current, buildPayload(), { email: email.trim(), website: website.trim() });
          partialSig.current = partialKey;
          trackIntake(side, "step_complete", "partial_saved", { dedupe: true });
        } catch {
          /* a failed partial save never blocks the form; the final click still sends everything */
        }
      };
      partialBusy.current = run();
    }, 1200);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partialKey, emailOk, hp]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (hp) return setDone({ ref: { id: "", editToken: "", reportToken: "", version: 0 }, held: false, gates: null }); // honeypot: send nothing
    if (fieldErrs.website || fieldErrs.email) {
      setTouched({ website: true, email: true });
      (document.querySelector(fieldErrs.website ? '[data-testid="intake-website"]' : '[data-testid="intake-email"]') as HTMLElement | null)?.focus();
      return;
    }
    trackIntake(side, "step_complete", "contact");
    if (advertise) trackIntake("advertiser", "submit", "advertise_only");
    else if (sup ? paths.supply && !paths.hub && !paths.display && !paths.ads : r.supplier && !r.hub && !r.accelerate) trackIntake("advertiser", "submit", "supply_only");
    setBusy(true);
    submitted.current = true;
    try {
      const api = fridayIntake();
      const payload = buildPayload();
      await partialBusy.current; // a partial save in flight finishes first, so the final click reuses its record
      const contact = { email: email.trim(), website: website.trim(), elapsed_ms: Date.now() - t0.current };
      const fr = partialRef.current ? await api.finishPartial(partialRef.current, payload, contact) : await api.fast(payload, contact);
      const { ref: next, sub, autofill } = fr;
      saveRef(roles[0]!, next);
      clearSaved(SAVE_KEY);
      if (sup ? paths.display || paths.ads : r.supplier && r.accelerate) saveRef("kit", next); // Expanded (kit builder) upgrades this same record
      const af = autofill?.fields ?? {};
      const afMarket = af.geo?.value?.sells?.length ? { sells_in: af.geo.value.sells.filter((c): c is "CA" | "US" => c === "CA" || c === "US"), ships_to: (af.geo.value.ships ?? af.geo.value.sells).filter((c): c is "CA" | "US" => c === "CA" || c === "US"), regions: [] } : undefined;
      savePrefill({ website: website.trim(), email: email.trim(), market: marketTouched ? market : afMarket ?? market, category: shared.categories[0] ?? af.category?.value, categorySource: shared.categories[0] ? "typed" : af.category ? "site" : "default", brand: shared.brand.trim() || af.company_name?.value, aov: af.avg_cart_usd?.value, needs: autofill?.needs_input, physical: physOf(phys) });
      setDone({ ref: next, held: sub.public_mirror === "held", gates: reviewGates(sub, sub.mock) });
      // RDGDH engagement (Friday /br-t.js beacon): confirmed intake, label only, no form values.
      (window as unknown as { fridayTrack?: (k: string, l: string) => void }).fridayTrack?.("form_done", sup ? "supplier-intake" : "scale-intake");
      setQuick({ side, roles, host: hostOf(website), autofill, fallback: fr.fallback, typedMarket: marketTouched ? market : null, held: sub.public_mirror === "held", ref: next, payload, contact: { email: email.trim(), website: website.trim() }, shared, brand: shared.brand.trim() || null, category: shared.categories[0] ?? null, physical: physOf(phys) ?? null });
      trackIntake(side, "submit", "fast");
      trackIntake(side, "view", "quick_report");
    } catch (x) {
      submitted.current = false;
      trackIntake(side, "submit_error", errorDetail((x as Error).message));
      setErr(ERR[(x as Error).message] ?? "Couldn't send that. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (done && quick)
    return (
      <>
      {sup ? <SupplierDone brand={quick.brand ?? ""} paths={paths} demand={demand} /> : null}
      {sup && (paths.display || paths.ads) ? <div className="mb-4 rounded-xl border border-foreground/15 bg-white p-5 md:p-6"><BuyJourney where="intake_supplier_done" title="Don't wait. Buy a small slot now." testId="supplier-done-journey" /></div> : null}
      {sup && supHub ? <div className="mb-4" data-testid="intake-activation-step"><AdActivation role="supplier" email={quick.contact?.email ?? ""} company={quick.brand ?? ""} hubSlug={hubSlugOf(quick.brand ?? "")} fridayId={quick.ref?.id ?? ""} /></div> : null}
      <FastReport
        q={quick}
        onAddDetail={() => {
          trackIntake(side, "cta_click", "add_detail");
          trackIntake(side, "mode", "expanded");
          if (onExpand) onExpand(side);
          else window.location.assign(birchHref("/brand-kit#my-kit"));
        }}
      />
      {/* BR-81 (Randy, Nov 27 2026): brands see one next step first; the hub ad-activation form is one tap away, below the report. */}
      {sup ? null : <div className="mt-4" data-testid="intake-activation-step"><Details label="Have your own site or clinic layer? Turn on ads there too" testId="intake-activation-more"><AdActivation role="brand" email={quick.contact?.email ?? ""} company={quick.brand ?? ""} fridayId={quick.ref?.id ?? ""} /></Details></div>}
      </>
    );
  if (done)
    return (
      <div data-testid="intake-short-done" className="rounded-xl border border-foreground/15 bg-white p-6 md:p-8">
        <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-800"><Check className="size-3.5" />Received · pending review</p>
        <h2 className="mt-3 font-display text-3xl">{skinText("Thanks. A person at Birch Reserve reviews every request.")}</h2>
        <p className="mt-2 text-sm text-muted-foreground">Nothing is booked, charged or accepted automatically.</p>
        <LeadGatesStatus gates={done.gates} />
        <IntakeWarnings />
        {done.held ? <p className="mt-3 flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900" data-testid="intake-held"><ShieldAlert className="size-4 shrink-0" />{HELD_COPY}</p> : null}
        <div className="mt-5"><PrimaryCta side={side} where="done" /></div>
        {!done.held && done.ref.reportToken && !done.ref.legacy ? <Link href={reportPath(done.ref.reportToken)} className="mt-4 inline-block text-sm font-semibold underline" data-testid="intake-report-link">Open your report</Link> : null}
      </div>
    );

  return (
    <form onSubmit={submit} noValidate data-testid="intake-short-form" data-trk-form={sup ? "supplier-intake" : "scale-intake"} data-roles={roles.join(",")} className="rounded-xl border border-foreground/15 bg-white p-5 md:p-8">
      <StepHeader step={1} total={2} title={sup ? "Pick your path" : "Your free kit"} hint={sup ? "Pick some or all, add your website and work email, then press the green button." : advertise ? "Pick the niches that fit, add your website and work email, then press Get my free Monetization Kit." : perfOnly ? "Add your website and work email, then press Get my free Monetization Kit." : "Choose a path, add your website and work email, then press Get my free Monetization Kit."} testId="intake-steps" />
      <SavedNote show={localRestored && !resumed} onClear={startOver} />
      {sup ? (
        <div data-testid="supplier-step-paths">
          <PathPicker value={paths} onToggle={togglePath} />
          <PathBuyNow paths={paths} look={price.look} seat={price.seat} lookHref={lookHref("supplier_intake_path")} reserveHref={RESERVE_HREF} />
          <VerticalPicker value={verts} onToggle={toggleVert} />
          <DemandAsk on={demand} onClick={() => setDemand((v) => !v)} />
        </div>
      ) : null}
      {!sup ? (
        <div className="mb-4">
          <IntakeLanePicker value={lane} onChange={(v) => { setLane(v); setR(v === "advertise" ? { supplier: false, hub: false, accelerate: false } : { supplier: true, hub: false, accelerate: false }); trackIntake("advertiser", "field_start", v === "advertise" ? "advertise_only" : "role", { dedupe: true }); }} />
          {advertise ? (
            <AdvertiseOnlyPanel niches={niches} onChange={setNiches} />
          ) : (
            <SupplyPartnerCards value={supply} onChange={(v) => { setSupply(v); setPerfOnly(v.perfOwnSite); setR({ supplier: true, hub: false, accelerate: false }); trackIntake("advertiser", "field_start", "role", { dedupe: true }); }} />
          )}
        </div>
      ) : null}
      {resumed ? <p className="mt-3 rounded-xl bg-lime-50 p-3 text-sm font-semibold text-[#0b1f3a]" data-testid="intake-resumed">Welcome back. We saved your answers: check them and get your kit.</p> : null}
      <LocationsQuestion value={phys} onChange={setPhys} side={side} />

      <div className={`mt-4 grid items-start gap-3 ${sup ? "md:grid-cols-[1fr_1fr_1fr_auto]" : "md:grid-cols-[1fr_1fr_auto]"}`}>
        {sup ? <input data-testid="intake-brand" aria-label="Brand name" value={shared.brand} onFocus={fieldStart(side, "brand")} onChange={(e) => setShared({ ...shared, brand: e.target.value })} placeholder="Brand name" autoComplete="organization" className={input} /> : null}
        <div className="min-w-0">
          <input data-testid="intake-website" aria-label="Website" required value={website} onFocus={fieldStart(side, "website")} onBlur={() => website.trim() && setTouched((t) => ({ ...t, website: true }))} onChange={(e) => setWebsite(e.target.value)} placeholder="yourbrand.com" autoComplete="url" inputMode="url" autoCapitalize="none" spellCheck={false} aria-invalid={touched.website && fieldErrs.website ? true : undefined} className={`${input} ${touched.website && fieldErrs.website ? "border-[#b42318]" : ""}`} />
          <FieldError msg={touched.website ? fieldErrs.website : ""} />
        </div>
        <div className="min-w-0">
          <input data-testid="intake-email" aria-label="Work email" required type="email" value={email} onFocus={fieldStart(side, "email")} onBlur={() => email.trim() && setTouched((t) => ({ ...t, email: true }))} onChange={(e) => setEmail(e.target.value)} placeholder="you@yourbrand.com" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false} aria-invalid={touched.email && fieldErrs.email ? true : undefined} className={`${input} ${touched.email && fieldErrs.email ? "border-[#b42318]" : ""}`} />
          <FieldError msg={touched.email ? fieldErrs.email : ""} />
        </div>
        <button type="submit" disabled={busy} data-testid="intake-submit" className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-lime-300 px-6 text-base font-bold text-[#0b1f3a] transition hover:bg-[#0b1f3a] hover:text-white">
          {busy ? <Loader2 className="size-5 animate-spin" /> : null} {supHub ? "Create my hub" : sup && !anyPath(paths) ? "Ask about demand" : sup ? "Get started" : "Get my free Monetization Kit"} <ArrowRight className="size-5" />
        </button>
      </div>
      <PromoBox quiet />
      <input tabIndex={-1} aria-hidden autoComplete="off" name="company_url" value={hp} onChange={(e) => setHp(e.target.value)} className="absolute -left-[9999px] h-0 w-0 opacity-0" />
      {err ? <p className="mt-2 text-sm font-semibold text-red-700" data-testid="intake-error">{err}</p> : null}

      <button type="button" onClick={() => setMore((v) => !v)} aria-expanded={more} data-testid="intake-more-toggle" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-foreground/70 underline-offset-2 hover:underline">
        <ChevronDown className={`size-4 transition ${more ? "rotate-180" : ""}`} />More detail (optional)
      </button>
      {more ? (
        <div className="mt-3 grid gap-3 rounded-2xl bg-foreground/[0.03] p-3 md:grid-cols-2" data-testid="intake-shared">
          {sup ? null : <input data-testid="shared-brand" aria-label="Brand name" value={shared.brand} onFocus={fieldStart(side, "brand")} onChange={(e) => setShared({ ...shared, brand: e.target.value })} placeholder="Brand name" className={small} />}
          <div className="grid grid-cols-2 gap-3">
            <input data-testid="shared-skus" aria-label="Products or SKUs" inputMode="numeric" value={shared.skus} onChange={(e) => setShared({ ...shared, skus: e.target.value })} placeholder="Products / SKUs" className={small} />
            <input data-testid="shared-audience" aria-label="Customers (audience size)" inputMode="numeric" value={shared.audience} onChange={(e) => setShared({ ...shared, audience: e.target.value })} placeholder="Customers (approx.)" className={small} />
          </div>
          <div className="md:col-span-2">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-foreground/60">Categories (up to 3)</span>
            <div className="mt-1 flex flex-wrap gap-1.5" data-testid="shared-categories">
              {FRIDAY_CATEGORIES.map((c) => {
                const on = shared.categories.includes(c.key);
                return <button key={c.key} type="button" onClick={() => toggleCat(c.key)} data-testid={`shared-cat-${c.key}`} className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${on ? "bg-[#0b1f3a] text-white" : "bg-white text-foreground/75 ring-1 ring-foreground/15 hover:ring-foreground/40"}`}>{c.label}</button>;
              })}
            </div>
          </div>
          <div className="md:col-span-2"><MarketPicker value={market} onChange={setMarket} side={side} compact /></div>
        </div>
      ) : null}

      <AgencyPartnerToggle on={agencyPartner} onClick={() => setAgencyPartner((v) => !v)} />

      <div className="mt-4 border-t border-foreground/10 pt-3 text-[13px]" data-testid="intake-secondary">
        <a href="/intake/sponsor" className="text-foreground/60 underline-offset-2 hover:underline" data-testid="intake-sponsor-link">Want a bigger category or area placement? See the options</a>
      </div>
      {supHub ? <HubDemandCard className="mt-4" /> : null}
      {sup ? <SupplierFees /> : null}
      <Details testId="intake-fine"><p>Business-level only, no customer data. Every figure is an estimate, reviewed by a person. Nothing is booked or charged. Optional answers are asked once and used for both sides.</p></Details>
    </form>
  );
}
