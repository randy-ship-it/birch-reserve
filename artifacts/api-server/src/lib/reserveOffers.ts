import { CHECKOUT_TAGLINE } from "./checkoutCopy";

export const RESERVE_CURRENCY = "usd" as const;

/** Currencies a public buyer can pay in. US visitors default to USD; everyone else to CAD (lib/currency.ts). */
export const RESERVE_CURRENCIES = ["usd", "cad"] as const;
export type ReserveCurrency = (typeof RESERVE_CURRENCIES)[number];

export function parseReserveCurrency(value: unknown): ReserveCurrency | null {
  if (typeof value !== "string") return null;
  const lower = value.trim().toLowerCase();
  return (RESERVE_CURRENCIES as readonly string[]).includes(lower)
    ? (lower as ReserveCurrency)
    : null;
}

/**
 * CAD is the base price for the two public SKUs (Randy, Nov 29 2026 10:05 PM ET: $190 and $490 CAD).
 * US buyers see and pay the USD equivalent (Randy, Nov 30 2026 9:19 AM ET: "both US and Canadian
 * visitors get correct pricing with working currency math").
 *
 * The USD list price is fixed config, not a live conversion, so the page, the Stripe page and the
 * ledger always show the same number:
 *   USD cents = CAD cents / FXUSDCAD (integer math), then rounded to whole dollars.
 * Rate: Bank of Canada Valet FXUSDCAD 1.4247 CAD per USD, observation date 2026-11-27
 * (latest published when this was set on 2026-11-30).
 *   hold-190:    19000 / 1.4247 = 13336.14 cents ($133.36) -> $133 USD
 *   reserve-490: 49000 / 1.4247 = 34393.21 cents ($343.93) -> $344 USD
 * To re-price: change PUBLIC_FX below; tests fail until PUBLIC_USD_AMOUNT_CENTS matches.
 */
export const PUBLIC_FX = {
  pair: "USDCAD",
  /** CAD per 1 USD, as published (string keeps the exact digits). */
  rate: "1.4247",
  /** The same rate x 10,000, for integer math. */
  rateX10000: 14_247,
  date: "2026-11-27",
  source: "Bank of Canada Valet API, series FXUSDCAD",
} as const;

export const PUBLIC_CAD_AMOUNT_CENTS = {
  "hold-190": 19_000,
  "reserve-490": 49_000,
} as const satisfies Record<string, number>;

/** USD list prices in cents (see PUBLIC_FX). Stored explicitly; asserted against the formula in tests. */
export const PUBLIC_USD_AMOUNT_CENTS = {
  "hold-190": 13_300,
  "reserve-490": 34_400,
} as const satisfies Record<string, number>;

/** Unrounded USD cents for a CAD amount at PUBLIC_FX (integer floor of CAD x 10000 / rateX10000). */
export function usdCentsFromCadRaw(cadCents: number, rateX10000: number = PUBLIC_FX.rateX10000): number {
  return Math.floor((cadCents * 10_000) / rateX10000);
}

/** USD list price for a CAD amount: the exact conversion rounded half-up to whole dollars, in cents. */
export function usdListCentsFromCad(cadCents: number, rateX10000: number = PUBLIC_FX.rateX10000): number {
  // Round on the exact rational value (cadCents*10000/rate) in integer math: dollars = round(cadCents*100 / rateX10000).
  const num = cadCents * 100;
  return Math.floor((num * 2 + rateX10000) / (rateX10000 * 2)) * 100;
}

/** Pre-Nov 29 2026 CAD amounts. Recognised on existing orders only; never charged again. */
export const LEGACY_CAD_AMOUNT_CENTS = {
  "hold-190": 27_000,
  "reserve-490": 69_000,
} as const satisfies Record<string, number>;

/** Pre-Nov 30 2026 USD amounts (US$190 / US$490). Recognised on existing orders only; never charged again. */
export const LEGACY_USD_AMOUNT_CENTS = {
  "hold-190": 19_000,
  "reserve-490": 49_000,
} as const satisfies Record<string, number>;

/**
 * The 7-day look and the category placement: CAD base with a fixed USD equivalent.
 * The $1,900 Starter placement and the sponsor packs keep their own tables.
 */
export function isFxPricedSku(sku: string): boolean {
  return Object.prototype.hasOwnProperty.call(PUBLIC_CAD_AMOUNT_CENTS, sku);
}

/** The currency a public SKU is charged in: always the buyer's currency (USD or CAD). */
export function offerCurrency(
  _offer: { sku: string },
  requested: ReserveCurrency,
): ReserveCurrency {
  return requested;
}

export function offerAmountCents(
  offer: { sku: string; amountCents: number },
  currency: ReserveCurrency,
): number {
  if (isFxPricedSku(offer.sku)) {
    const table = currency === "cad" ? PUBLIC_CAD_AMOUNT_CENTS : PUBLIC_USD_AMOUNT_CENTS;
    return (table as Record<string, number>)[offer.sku]!;
  }
  if (currency === "cad") {
    throw new Error(`No CAD price for ${offer.sku}.`);
  }
  return offer.amountCents;
}

/** Offer scope text with every look/placement figure in the buyer's currency. */
export function offerScope(
  offer: { sku: string; amountCents: number; scope: string },
  currency: ReserveCurrency,
): string {
  return localizeReservePriceCopy(offer.scope, currency);
}

/**
 * Rewrite look/placement price copy for one currency. "$190", "$190 CAD" and "$190 USD" become the
 * look label ("$190 CAD" or "$133 USD"); "$490" in any of those forms becomes the placement label.
 * Never touches other amounts ($1,900, $416.50, ...). Safe to run twice.
 */
export function localizeReservePriceCopy(
  html: string,
  currency: ReserveCurrency,
): string {
  let out = html;
  for (const offer of PUBLIC_RESERVE_OFFERS) {
    const base = PUBLIC_CAD_AMOUNT_CENTS[offer.sku] / 100;
    const label = offerPriceLabel(offer, currency);
    out = out.replace(
      new RegExp(`\\$${base}(?![0-9,]|\\.[0-9])(?:\\s?(?:USD|CAD)\\b)?`, "g"),
      label,
    );
  }
  return out;
}

/** "$190 USD" / "$270 CAD" — the exact label shown to the buyer. */
export function offerPriceLabel(
  offer: { sku: string; amountCents: number },
  currency: ReserveCurrency,
): string {
  const cur = offerCurrency(offer, currency);
  const cents = offerAmountCents(offer, cur);
  const whole = cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
  return `$${whole} ${cur.toUpperCase()}`;
}

type ReserveOfferShape = {
  sku: string;
  offerKey: string;
  name: string;
  amountCents: number;
  dueTodayUsd: number;
  offerType: string;
  scope: string;
  bestFor: string;
  consumesSeat: boolean;
  published: boolean;
};

/** Campaign deposit is fully refundable until this many days before the launch date written in the insertion order. */
export const PREPAY_REFUND_CUTOFF_DAYS = 14;

export const PUBLIC_RESERVE_OFFERS = [
  {
    sku: "hold-190",
    offerKey: "hold-190",
    name: "7-day category look",
    amountCents: 19_000,
    dueTodayUsd: 190,
    offerType: "category_look",
    scope:
      "Hold your category for 7 days. 100% credit if you convert to the $490 category placement within 7 days, else refund. Does not lock in a slot.",
    bestFor: "Brands that want a short look at one category before locking in a slot.",
    consumesSeat: false,
    published: true,
  },
  {
    sku: "reserve-490",
    offerKey: "reserve-490",
    name: "Category prepay",
    amountCents: 49_000,
    dueTodayUsd: 490,
    offerType: "category_seat",
    scope:
      "Prepay your category. All $490 becomes display credit in your category (not airfare). Fully refundable until 14 days before your launch date. The insertion order names the hub before anything runs. Credit expires 12 months.",
    bestFor: "Brands prepaying one category slot across listed hubs.",
    consumesSeat: true,
    published: true,
  },
] as const satisfies readonly ReserveOfferShape[];

export const DEFAULT_RESERVE_OFFER =
  PUBLIC_RESERVE_OFFERS.find((offer) => offer.sku === "reserve-490") ??
  PUBLIC_RESERVE_OFFERS[0];

const UNPUBLISHED_LEGACY_OFFERS = [
  {
    sku: "reserve-899",
    offerKey: "reserve-899",
    name: "Legacy category reserve",
    amountCents: 89_900,
    dueTodayUsd: 899,
    offerType: "legacy_reservation_credit",
    scope:
      "Unpublished legacy SKU. Existing Stripe Checkout sessions still match. Not offered on public pages.",
    bestFor: "Existing reservations only.",
    consumesSeat: true,
    published: false,
  },
  {
    sku: "reserve-990",
    offerKey: "reserve-990",
    name: "Legacy Access Reserve",
    amountCents: 99_000,
    dueTodayUsd: 990,
    offerType: "legacy_reservation_credit",
    scope: "Unpublished previous public SKU. Existing reservations remain payable.",
    bestFor: "Existing reservations only.",
    consumesSeat: true,
    published: false,
  },
  {
    sku: "pilot-4900",
    offerKey: "pilot-4900",
    name: "Legacy Placement Pilot",
    amountCents: 490_000,
    dueTodayUsd: 4_900,
    offerType: "legacy_reservation_credit",
    scope: "Unpublished previous public SKU. Existing reservations remain payable.",
    bestFor: "Existing reservations only.",
    consumesSeat: true,
    published: false,
  },
  {
    sku: "network-9900",
    offerKey: "network-9900",
    name: "Legacy Network Pilot",
    amountCents: 990_000,
    dueTodayUsd: 9_900,
    offerType: "legacy_reservation_credit",
    scope: "Unpublished previous public SKU. Existing reservations remain payable.",
    bestFor: "Existing reservations only.",
    consumesSeat: true,
    published: false,
  },
  {
    sku: "seat-1900",
    offerKey: "splash-1900",
    name: "Legacy Birch Reserve seat",
    amountCents: 190_000,
    dueTodayUsd: 1_900,
    offerType: "legacy_reservation_credit",
    scope: "Legacy first-right reservation credit.",
    bestFor: "Existing reservations only.",
    consumesSeat: true,
    published: false,
  },
] as const satisfies readonly ReserveOfferShape[];

/** Shown in the machine catalog, never as a public hero or new checkout SKU. */
export const CATALOG_LEGACY_OFFERS = UNPUBLISHED_LEGACY_OFFERS.filter(
  (offer) => offer.sku === "reserve-899",
);

export const LEGACY_CAD_OFFER_KEY = "splash_ad_1900_cad";

export type PublicReserveOffer = (typeof PUBLIC_RESERVE_OFFERS)[number];
export type ReserveOffer = PublicReserveOffer | (typeof UNPUBLISHED_LEGACY_OFFERS)[number];

const PAYABLE_USD_OFFERS = [
  ...PUBLIC_RESERVE_OFFERS,
  ...UNPUBLISHED_LEGACY_OFFERS,
] as const;

export const SEAT_OFFER_KEYS = [
  ...PAYABLE_USD_OFFERS.filter((offer) => offer.consumesSeat).map(
    (offer) => offer.offerKey,
  ),
  LEGACY_CAD_OFFER_KEY,
] as const;

export const LIFECYCLE_OFFER_KEYS = [
  ...PAYABLE_USD_OFFERS.map((offer) => offer.offerKey),
  LEGACY_CAD_OFFER_KEY,
] as const;

/** Seat-consuming keys. Hold-190 is payable but excluded so it does not eat an 8-seat. */
export const INVENTORY_OFFER_KEYS = SEAT_OFFER_KEYS;

export function getPublicReserveOfferBySku(value: unknown): PublicReserveOffer | null {
  return PUBLIC_RESERVE_OFFERS.find((offer) => offer.sku === value) ?? null;
}

export function getPublicReserveOfferByKey(value: unknown): PublicReserveOffer | null {
  return PUBLIC_RESERVE_OFFERS.find((offer) => offer.offerKey === value) ?? null;
}

export function getPayableReserveOffer(
  offerKey: string,
  amountCents: number,
  currency: string,
): ReserveOffer | null {
  if (currency === "cad") {
    return (
      PUBLIC_RESERVE_OFFERS.find(
        (offer) =>
          offer.offerKey === offerKey &&
          (PUBLIC_CAD_AMOUNT_CENTS[offer.sku] === amountCents ||
            // Orders placed before Nov 29 2026 at C$270 / C$690 stay readable (status pages, receipts).
            LEGACY_CAD_AMOUNT_CENTS[offer.sku] === amountCents),
      ) ?? null
    );
  }
  if (currency !== RESERVE_CURRENCY) return null;
  const fxUsd = PUBLIC_RESERVE_OFFERS.find(
    (offer) => offer.offerKey === offerKey && PUBLIC_USD_AMOUNT_CENTS[offer.sku] === amountCents,
  );
  if (fxUsd) return fxUsd;
  // Orders placed before Nov 30 2026 at US$190 / US$490 still match below (amountCents is the old USD figure).
  return (
    PAYABLE_USD_OFFERS.find(
      (offer) => offer.offerKey === offerKey && offer.amountCents === amountCents,
    ) ?? null
  );
}

export function consumesInventorySeat(offerKey: string): boolean {
  return offerKey !== "hold-190";
}

export function isPayableOfferKey(value: string): boolean {
  return LIFECYCLE_OFFER_KEYS.includes(value as (typeof LIFECYCLE_OFFER_KEYS)[number]);
}

export function isInventoryOfferKey(value: string): boolean {
  return isPayableOfferKey(value);
}

/** Env names only. Live Price IDs stay in host secrets and are never committed. */
const STRIPE_PRICE_ENV_BY_SKU: Record<string, string> = {
  "hold-190": "STRIPE_PRICE_HOLD_190",
  "reserve-490": "STRIPE_PRICE_RESERVE_490",
  "reserve-899": "STRIPE_PRICE_RESERVE_899",
};

/** Optional CAD Price IDs. When unset, CAD checkout uses inline price_data in cad. */
const STRIPE_CAD_PRICE_ENV_BY_SKU: Record<string, string> = {
  "hold-190": "STRIPE_PRICE_HOLD_190_CAD",
  "reserve-490": "STRIPE_PRICE_RESERVE_490_CAD",
};

export function stripePriceIdForSku(
  sku: string,
  currency: ReserveCurrency = RESERVE_CURRENCY,
): string | null {
  const envName = (currency === "cad"
    ? STRIPE_CAD_PRICE_ENV_BY_SKU
    : STRIPE_PRICE_ENV_BY_SKU)[sku];
  if (!envName) return null;
  const value = process.env[envName]?.trim();
  return value ? value : null;
}

type CheckoutLineOffer = {
  sku: string;
  offerKey: string;
  name: string;
  amountCents: number;
  offerType: string;
  scope: string;
};

export function reserveCheckoutLineItem(
  offer: CheckoutLineOffer,
  currency: ReserveCurrency = RESERVE_CURRENCY,
):
  | { price: string; quantity: 1 }
  | {
      price_data: {
        currency: ReserveCurrency;
        unit_amount: number;
        product_data: {
          name: string;
          description: string;
          metadata: { sku: string; offerKey: string; offerType: string };
        };
      };
      quantity: 1;
    } {
  // The look and the category placement charge C$190 / C$490 or US$133 / US$344 (PUBLIC_FX).
  // Their saved Stripe Price IDs carry old amounts (US$190/490, C$270/690), so they are never used:
  // the line item is built inline from the tables above, so the page, Stripe and the ledger agree.
  const fxPriced = isFxPricedSku(offer.sku);
  const price = fxPriced ? null : stripePriceIdForSku(offer.sku, currency);
  if (price) return { price, quantity: 1 };
  return {
    price_data: {
      currency,
      unit_amount: offerAmountCents(offer, currency),
      product_data: {
        name: `Birch Reserve — ${offer.name}`,
        description: `${CHECKOUT_TAGLINE} ${offerScope(offer, currency)}`,
        metadata: {
          sku: offer.sku,
          offerKey: offer.offerKey,
          offerType: offer.offerType,
        },
      },
    },
    quantity: 1,
  };
}
