/**
 * Visitor currency for the public prices: USD for the US, CAD for Canada and everyone else, switchable.
 *
 * The server decides (GET /api/currency: ?currency, then the br_currency
 * cookie, then US -> USD, Canada -> CAD, else CAD; no country -> browser locale). A visible toggle lets anyone switch;
 * the choice is saved in a cookie and localStorage so no one is stuck.
 * The currency a visitor sees is sent with the checkout request, so the page
 * and the Stripe page always agree.
 */
import { useSyncExternalStore } from "react";

export type Currency = "usd" | "cad";
/**
 * Mirrors PUBLIC_CAD_ENABLED in api-server/src/lib/currency.ts. On since Randy, Nov 21 2026 3:34 PM ET
 * ("it is based on where you are coming from"): Canada sees CAD, everyone else USD, with a toggle.
 */
export const PUBLIC_CAD_ENABLED = true;
export const CURRENCIES: readonly Currency[] = PUBLIC_CAD_ENABLED ? (["usd", "cad"] as const) : (["usd"] as const);
export const CURRENCY_COOKIE = "br_currency";

type Prices = Record<string, Record<Currency, number>>;

/**
 * Fallback only. The live numbers come from the server (single source of truth: api-server reserveOffers
 * PUBLIC_CAD_AMOUNT_CENTS / PUBLIC_USD_AMOUNT_CENTS). CAD is the base price; USD is CAD / FXUSDCAD 1.4247
 * (Bank of Canada, Nov 27 2026) rounded to whole dollars (Randy, Nov 30 2026).
 */
const DEFAULT_PRICES: Prices = {
  "hold-190": { usd: 133, cad: 190 },
  "reserve-490": { usd: 344, cad: 490 },
};

/** The look and the category placement: CAD base with a fixed USD price. Copy names them by their CAD amount. */
export const FX_PRICED_SKUS: ReadonlyArray<readonly [sku: string, cadAmount: number]> = [
  ["hold-190", 190],
  ["reserve-490", 490],
];

/** No server answer about the country (local dev, missing header): a US browser locale picks USD, else CAD. */
export function localeCurrency(languages: readonly string[] | undefined): Currency {
  const first = (languages ?? []).find((l) => typeof l === "string" && l.length > 0) ?? "";
  return /-US$/i.test(first) ? "usd" : "cad";
}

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
let state: State = { currency: "cad", prices: DEFAULT_PRICES };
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
      const d = data as { currency?: unknown; country?: unknown; source?: unknown; prices?: Record<string, Record<string, { dueToday?: number }>> };
      const prices: Prices = { ...state.prices };
      for (const [sku, byCurrency] of Object.entries(d.prices ?? {})) {
        const usd = byCurrency?.["usd"]?.dueToday;
        const cad = byCurrency?.["cad"]?.dueToday;
        if (typeof usd === "number" && typeof cad === "number") prices[sku] = { usd, cad };
      }
      // A saved choice wins over geography; then the server's country decision; with no country, the browser locale.
      const noCountry = d.source === "default" && !d.country;
      const fromServer = noCountry ? localeCurrency(typeof navigator === "undefined" ? undefined : navigator.languages) : parseCurrency(d.currency);
      const next = readStored() ?? fromServer ?? state.currency;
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
  return (prices[sku] ?? DEFAULT_PRICES[sku] ?? DEFAULT_PRICES["reserve-490"]!)[currency];
}

/** "$190 CAD" / "$133 USD": the exact label, in the visitor's currency. */
export function priceLabel(sku: string, currency: Currency, prices?: Prices): string {
  return `$${priceFor(sku, currency, prices).toLocaleString("en-US")} ${currency.toUpperCase()}`;
}

/**
 * Rewrite look/placement price copy for the visitor's currency. Copy states the CAD base ("$190 CAD",
 * "$490", "$490 USD" in older strings); each form becomes the label in the visitor's currency
 * ("$190 CAD" or "$133 USD"). No other amount is touched. Safe to run twice.
 */
export function localizePrices(text: string, currency: Currency, prices: Prices = state.prices): string {
  let out = text;
  for (const [sku, cad] of FX_PRICED_SKUS) {
    const label = priceLabel(sku, currency, prices);
    out = out.replace(new RegExp(`\\$${cad}(?![0-9,]|\\.[0-9])(?:\\s?(?:USD|CAD)\\b)?`, "g"), label);
  }
  return out;
}

/** "Prices in CAD" / "Prices in USD" for the visitor's currency. */
export function pricesInLabel(currency: Currency): string {
  return `Prices in ${currency.toUpperCase()}`;
}

/** Hook form: `const t = usePriceText(); t("Reserve — $490")`. */
export function usePriceText(): (text: string) => string {
  const { currency, prices } = useCurrency();
  return (text: string) => localizePrices(text, currency, prices);
}

/** Non-hook form for strings built inside event handlers (chat bubbles). */
export function localizeNow(text: string): string {
  start();
  return localizePrices(text, state.currency, state.prices);
}
