/**
 * Visitor currency for the public prices: CAD for Canada, USD elsewhere, switchable.
 *
 * The server decides (GET /api/currency: ?currency, then the br_currency
 * cookie, then Canada -> CAD, else USD). A visible toggle lets anyone switch;
 * the choice is saved in a cookie and localStorage so no one is stuck.
 * The currency a visitor sees is sent with the checkout request, so the page
 * and the Stripe page always agree.
 */
import { createContext, useContext, useSyncExternalStore } from "react";

export type Currency = "usd" | "cad";
/**
 * Mirrors PUBLIC_CAD_ENABLED in api-server/src/lib/currency.ts. On since Randy, Nov 21 2026 3:34 PM ET
 * ("it is based on where you are coming from"): Canada sees CAD, everyone else USD, with a toggle.
 */
export const PUBLIC_CAD_ENABLED = true;
export const CURRENCIES: readonly Currency[] = PUBLIC_CAD_ENABLED ? (["usd", "cad"] as const) : (["usd"] as const);
export const CURRENCY_COOKIE = "br_currency";

type Prices = Record<string, Record<Currency, number>>;

/** Fallback only. The live numbers come from the server (single source of truth). */
const DEFAULT_PRICES: Prices = {
  "hold-190": { usd: 190, cad: 190 },
  "reserve-490": { usd: 490, cad: 490 },
};

/**
 * Randy, Nov 29 2026 10:05 PM ET: "charge $190 and $490 CAD at checkout" for every buyer. The 7-day look and the
 * category placement price, label and charge in CAD whatever the visitor's currency; the visitor's currency still
 * decides every other price (the Starter, sponsor packs, blocks).
 */
export const CAD_ONLY_SKUS: ReadonlySet<string> = new Set(["hold-190", "reserve-490"]);

export function parseCurrency(value: unknown): Currency | null {
  const v = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (v === "usd") return "usd";
  // Old ?currency=cad links and saved CAD choices fall back to USD while CAD is off.
  if (v === "cad") return PUBLIC_CAD_ENABLED ? "cad" : "usd";
  return null;
}

function readStored(): Currency | null {
  try {
    const fromStorage = parseCurrency(window.localStorage.getItem(CURRENCY_COOKIE));
    if (fromStorage) return fromStorage;
  } catch {
    /* storage can be blocked */
  }
  const m = document.cookie.match(new RegExp(`(?:^|; )${CURRENCY_COOKIE}=([^;]+)`));
  return m ? parseCurrency(decodeURIComponent(m[1]!)) : null;
}

function persist(currency: Currency): void {
  try {
    window.localStorage.setItem(CURRENCY_COOKIE, currency);
  } catch {
    /* ignore */
  }
  document.cookie = `${CURRENCY_COOKIE}=${currency}; Path=/; Max-Age=31536000; SameSite=Lax${
    window.location.protocol === "https:" ? "; Secure" : ""
  }`;
}

type State = { currency: Currency; prices: Prices };
let state: State = { currency: "usd", prices: DEFAULT_PRICES };
let started = false;
const listeners = new Set<() => void>();

function emit(next: State): void {
  state = next;
  listeners.forEach((l) => l());
}

function start(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  const params = new URLSearchParams(window.location.search);
  const forced = parseCurrency(params.get("currency"));
  const stored = forced ?? readStored();
  if (forced) persist(forced);
  if (stored) emit({ ...state, currency: stored });
  void fetch(`/api/currency${forced ? `?currency=${forced}` : ""}`, {
    cache: "no-store",
    credentials: "same-origin",
  })
    .then((r) => (r.ok ? r.json() : null))
    .then((data: unknown) => {
      if (!data || typeof data !== "object") return;
      const d = data as { currency?: unknown; prices?: Record<string, Record<string, { dueToday?: number }>> };
      const prices: Prices = { ...state.prices };
      for (const [sku, byCurrency] of Object.entries(d.prices ?? {})) {
        const usd = byCurrency?.["usd"]?.dueToday;
        const cad = byCurrency?.["cad"]?.dueToday;
        if (typeof usd === "number") prices[sku] = { usd, cad: typeof cad === "number" ? cad : usd };
      }
      // A saved choice wins over geography; otherwise take the server's decision.
      const next = readStored() ?? parseCurrency(d.currency) ?? state.currency;
      emit({ currency: next, prices });
    })
    .catch(() => undefined);
}

/** Current visitor currency without subscribing (pair with useCurrency() to re-render on change). */
export function currentCurrency(): Currency {
  start();
  return state.currency;
}

export function setCurrency(requested: Currency): void {
  const currency: Currency = PUBLIC_CAD_ENABLED ? requested : "usd";
  persist(currency);
  emit({ ...state, currency });
}

function subscribe(listener: () => void): () => void {
  start();
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function useCurrency(): { currency: Currency; setCurrency: (c: Currency) => void; prices: Prices } {
  const snapshot = useSyncExternalStore(subscribe, () => state, () => state);
  return { currency: snapshot.currency, setCurrency, prices: snapshot.prices };
}

export function priceFor(sku: string, currency: Currency, prices: Prices = state.prices): number {
  const cur: Currency = CAD_ONLY_SKUS.has(sku) ? "cad" : currency;
  return (prices[sku] ?? DEFAULT_PRICES[sku] ?? DEFAULT_PRICES["reserve-490"]!)[cur];
}

/** "$190 CAD" / "$490 CAD" for every visitor (the look and the category placement are CAD-only). */
export function priceLabel(sku: string, currency: Currency, prices?: Prices): string {
  const cur: Currency = CAD_ONLY_SKUS.has(sku) ? "cad" : currency;
  return `$${priceFor(sku, cur, prices).toLocaleString("en-US")} ${cur.toUpperCase()}`;
}

/**
 * Rewrite hard-coded USD price copy for the visitor's currency. "$490 USD" and a
 * bare "$490" become the CAD seat price; "$190" likewise. USD copy is unchanged.
 */
export function localizePrices(text: string, currency: Currency, prices: Prices = state.prices): string {
  // Nov 29 2026: the look and the category placement read CAD for every visitor, so both currencies get the CAD labels.
  void currency;
  let out = text;
  for (const [sku, usd] of [["hold-190", 190], ["reserve-490", 490]] as const) {
    const label = priceLabel(sku, currency, prices);
    out = out.split(`$${usd} USD`).join(label);
    // "(?! CAD)": an amount already labelled CAD is left alone.
    out = out.replace(new RegExp(`\\$${usd}(?![0-9,]|\\.[0-9]| CAD)`, "g"), label);
  }
  return out;
}

/**
 * BR-89 (Randy, Nov 29 2026): the homepage order desk shows every price in CAD with the same numbers
 * ($190, $490, $1,900 become $190 CAD, $490 CAD, $1,900 CAD). Amounts are unchanged; only the label moves.
 */
export const CadSameNumbersContext = createContext(false);

export function cadSameNumbers(text: string): string {
  return text
    .replace(/\$(190|490|1,900)(?:\s?USD)(?![A-Z])/g, "$$$1 CAD")
    .replace(/\$(190|490|1,900)(?![0-9,]|\.[0-9]| CAD| USD)/g, "$$$1 CAD");
}

/** Hook form: `const t = usePriceText(); t("Reserve — $490")`. */
export function usePriceText(): (text: string) => string {
  const { currency, prices } = useCurrency();
  const cad = useContext(CadSameNumbersContext);
  if (cad) return cadSameNumbers;
  return (text: string) => localizePrices(text, currency, prices);
}

/** Non-hook form for strings built inside event handlers (chat bubbles). */
export function localizeNow(text: string): string {
  start();
  return localizePrices(text, state.currency, state.prices);
}
