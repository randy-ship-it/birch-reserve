/**
 * CAD base price + fixed USD price for the 7-day look and the category placement (Randy, Nov 30 2026).
 * USD = CAD / FXUSDCAD (Bank of Canada 1.4247, 2026-11-27), integer cents, rounded to whole dollars.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {
  PUBLIC_CAD_AMOUNT_CENTS,
  PUBLIC_FX,
  PUBLIC_RESERVE_OFFERS,
  PUBLIC_USD_AMOUNT_CENTS,
  getPayableReserveOffer,
  localizeReservePriceCopy,
  offerAmountCents,
  offerCurrency,
  offerPriceLabel,
  reserveCheckoutLineItem,
  usdCentsFromCadRaw,
  usdListCentsFromCad,
} from "../src/lib/reserveOffers";
import { decideCurrency } from "../src/lib/currency";
import { priceLadder } from "../src/lib/priceLadder";
import { withLocalizedPriceCopy } from "../src/lib/publicSeo";
import {
  localeCurrency,
  localizePrices,
  priceFor,
  priceLabel as clientPriceLabel,
} from "../../clinichub-media/src/lib/currency";

const look = PUBLIC_RESERVE_OFFERS.find((o) => o.sku === "hold-190")!;
const seat = PUBLIC_RESERVE_OFFERS.find((o) => o.sku === "reserve-490")!;

test("FX config: Bank of Canada FXUSDCAD 1.4247 on 2026-11-27, integer form matches the published string", () => {
  assert.equal(PUBLIC_FX.rate, "1.4247");
  assert.equal(PUBLIC_FX.date, "2026-11-27");
  assert.equal(PUBLIC_FX.rateX10000, 14_247);
  assert.equal(Math.round(Number(PUBLIC_FX.rate) * 10_000), PUBLIC_FX.rateX10000);
});

test("CAD base stays C$190 / C$490", () => {
  assert.deepEqual({ ...PUBLIC_CAD_AMOUNT_CENTS }, { "hold-190": 19_000, "reserve-490": 49_000 });
});

test("raw USD conversion in integer cents: 19000/1.4247 = 13336, 49000/1.4247 = 34393", () => {
  assert.equal(usdCentsFromCadRaw(19_000), 13_336); // $133.3614...
  assert.equal(usdCentsFromCadRaw(49_000), 34_393); // $343.9320...
  // Cross-check against floating point to 2 decimals.
  assert.equal((19_000 / 1.4247 / 100).toFixed(2), "133.36");
  assert.equal((49_000 / 1.4247 / 100).toFixed(2), "343.93");
});

test("USD list prices are the conversion rounded to whole dollars and match the stored table exactly", () => {
  assert.equal(usdListCentsFromCad(19_000), 13_300);
  assert.equal(usdListCentsFromCad(49_000), 34_400);
  for (const sku of Object.keys(PUBLIC_CAD_AMOUNT_CENTS) as Array<keyof typeof PUBLIC_CAD_AMOUNT_CENTS>) {
    assert.equal(PUBLIC_USD_AMOUNT_CENTS[sku], usdListCentsFromCad(PUBLIC_CAD_AMOUNT_CENTS[sku]), sku);
    assert.equal(PUBLIC_USD_AMOUNT_CENTS[sku] % 100, 0, `${sku} is whole dollars`);
    // Rounding never moves the price by more than 50 cents from the exact conversion.
    const exact = (PUBLIC_CAD_AMOUNT_CENTS[sku] * 10_000) / PUBLIC_FX.rateX10000;
    assert.ok(Math.abs(PUBLIC_USD_AMOUNT_CENTS[sku] - exact) <= 50, sku);
  }
});

test("rounding is half-up on the exact value", () => {
  // 1.0000 rate: identity. 2.0000 rate: C$3.00 -> US$1.50 -> $2.
  assert.equal(usdListCentsFromCad(19_000, 10_000), 19_000);
  assert.equal(usdListCentsFromCad(300, 20_000), 200);
  assert.equal(usdListCentsFromCad(298, 20_000), 100); // $1.49 -> $1
});

test("each currency charges its own amount; currency is never forced", () => {
  assert.equal(offerCurrency(look, "usd"), "usd");
  assert.equal(offerCurrency(seat, "cad"), "cad");
  assert.equal(offerAmountCents(look, "cad"), 19_000);
  assert.equal(offerAmountCents(seat, "cad"), 49_000);
  assert.equal(offerAmountCents(look, "usd"), 13_300);
  assert.equal(offerAmountCents(seat, "usd"), 34_400);
  assert.equal(offerPriceLabel(look, "cad"), "$190 CAD");
  assert.equal(offerPriceLabel(seat, "cad"), "$490 CAD");
  assert.equal(offerPriceLabel(look, "usd"), "$133 USD");
  assert.equal(offerPriceLabel(seat, "usd"), "$344 USD");
});

test("Stripe line item: inline price_data in the buyer's currency with the exact displayed amount", () => {
  const prev = { ...process.env };
  // Old Price IDs carry old amounts; they must never be used for these two SKUs.
  process.env.STRIPE_PRICE_HOLD_190 = "price_old_usd_190";
  process.env.STRIPE_PRICE_RESERVE_490_CAD = "price_old_cad_690";
  try {
    for (const [offer, cur, cents] of [
      [look, "usd", 13_300],
      [look, "cad", 19_000],
      [seat, "usd", 34_400],
      [seat, "cad", 49_000],
    ] as const) {
      const li = reserveCheckoutLineItem(offer, cur);
      assert.ok("price_data" in li, `${offer.sku} ${cur} uses inline price_data`);
      assert.equal(li.price_data.currency, cur);
      assert.equal(li.price_data.unit_amount, cents);
      assert.equal(li.quantity, 1);
      // The description never shows the other currency's figure.
      const other = cur === "usd" ? "CAD" : "USD";
      assert.ok(!li.price_data.product_data.description.includes(other), li.price_data.product_data.description);
    }
  } finally {
    process.env = prev;
  }
});

test("webhook/ledger matching: new USD and CAD amounts match; pre-Nov 30 US$190/490 orders still match; others do not", () => {
  assert.equal(getPayableReserveOffer("hold-190", 13_300, "usd")?.sku, "hold-190");
  assert.equal(getPayableReserveOffer("reserve-490", 34_400, "usd")?.sku, "reserve-490");
  assert.equal(getPayableReserveOffer("hold-190", 19_000, "cad")?.sku, "hold-190");
  assert.equal(getPayableReserveOffer("reserve-490", 49_000, "cad")?.sku, "reserve-490");
  assert.equal(getPayableReserveOffer("reserve-490", 49_000, "usd")?.sku, "reserve-490"); // legacy US$490
  assert.equal(getPayableReserveOffer("reserve-490", 34_393, "usd"), null);
  assert.equal(getPayableReserveOffer("reserve-490", 34_400, "cad"), null);
});

test("price copy: CAD copy becomes USD labels, never mixed, other amounts untouched, idempotent", () => {
  const src = "A $190 CAD 7-day look or a $490 CAD category placement. All $490 is credit. Starter $1,900. Agency pays $416.50.";
  const usd = localizeReservePriceCopy(src, "usd");
  assert.equal(usd, "A $133 USD 7-day look or a $344 USD category placement. All $344 USD is credit. Starter $1,900. Agency pays $416.50.");
  assert.equal(localizeReservePriceCopy(usd, "usd"), usd);
  const cad = localizeReservePriceCopy(src, "cad");
  assert.equal(cad, "A $190 CAD 7-day look or a $490 CAD category placement. All $490 CAD is credit. Starter $1,900. Agency pays $416.50.");
  assert.equal(localizeReservePriceCopy(cad, "cad"), cad);
  assert.equal(localizeReservePriceCopy("$190 USD", "cad"), "$190 CAD");
  // Scope text in USD carries USD figures only.
  assert.ok(!PUBLIC_RESERVE_OFFERS.some((o) => /CAD/.test(localizeReservePriceCopy(o.scope, "usd"))));
});

test("no-JS shell: 'Prices in' line and prices follow the currency", () => {
  const shell = '<p>Prices in CAD: a $190 CAD 7-day category look or a $490 CAD category placement.</p><meta content="... placement. Priced in USD." />';
  assert.equal(
    withLocalizedPriceCopy(shell, "usd"),
    '<p>Prices in USD: a $133 USD 7-day category look or a $344 USD category placement.</p><meta content="... placement. Prices in USD." />',
  );
  assert.equal(
    withLocalizedPriceCopy(shell, "cad"),
    '<p>Prices in CAD: a $190 CAD 7-day category look or a $490 CAD category placement.</p><meta content="... placement. Prices in CAD." />',
  );
});

test("price ladder labels per currency", () => {
  assert.deepEqual(priceLadder("usd").slice(0, 2).map((s) => s.price), ["$133 USD", "$344 USD"]);
  assert.deepEqual(priceLadder("cad").slice(0, 2).map((s) => s.price), ["$190 CAD", "$490 CAD"]);
});

const req = (headers: Record<string, string>, query: Record<string, string> = {}) => ({ headers, query }) as never;

test("auto-detect: US -> USD, Canada -> CAD, elsewhere and unknown -> CAD; query and saved cookie win", () => {
  assert.equal(decideCurrency(req({ "x-vercel-ip-country": "US" })).currency, "usd");
  assert.equal(decideCurrency(req({ "x-vercel-ip-country": "CA" })).currency, "cad");
  assert.equal(decideCurrency(req({ "x-vercel-ip-country": "GB" })).currency, "cad");
  assert.equal(decideCurrency(req({})).currency, "cad");
  assert.equal(decideCurrency(req({ "x-vercel-ip-country": "US", cookie: "br_currency=cad" })).currency, "cad");
  assert.equal(decideCurrency(req({ "x-vercel-ip-country": "CA", cookie: "br_currency=usd" })).currency, "usd");
  assert.equal(decideCurrency(req({ "x-vercel-ip-country": "CA", cookie: "br_currency=cad" }, { currency: "usd" })).currency, "usd");
});

test("client: same numbers as the server, browser-locale fallback, DOM copy rewrite", () => {
  assert.equal(priceFor("hold-190", "usd"), PUBLIC_USD_AMOUNT_CENTS["hold-190"] / 100);
  assert.equal(priceFor("reserve-490", "usd"), PUBLIC_USD_AMOUNT_CENTS["reserve-490"] / 100);
  assert.equal(priceFor("hold-190", "cad"), 190);
  assert.equal(priceFor("reserve-490", "cad"), 490);
  assert.equal(clientPriceLabel("reserve-490", "usd"), offerPriceLabel(seat, "usd"));
  assert.equal(clientPriceLabel("hold-190", "cad"), offerPriceLabel(look, "cad"));
  assert.equal(localeCurrency(["en-US", "en"]), "usd");
  assert.equal(localeCurrency(["en-CA"]), "cad");
  assert.equal(localeCurrency(["fr-FR"]), "cad");
  assert.equal(localeCurrency([]), "cad");
  const src = "Start with the $190 CAD 7-day look or the $490 category placement ($190 / $490 CAD).";
  assert.equal(localizePrices(src, "usd"), "Start with the $133 USD 7-day look or the $344 USD category placement ($133 USD / $344 USD).");
  assert.equal(localizePrices(src, "cad"), "Start with the $190 CAD 7-day look or the $490 CAD category placement ($190 CAD / $490 CAD).");
});
