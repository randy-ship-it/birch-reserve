import { withPromoMetadata } from "./adserver/promoContext";
import Stripe from "stripe";
import { ReplitConnectors } from "@replit/connectors-sdk";

type ProxyOptions = {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
};

export class StripeProxyError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly payload: unknown,
  ) {
    super(message);
  }
}

export function isStripeSecretConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
}

/**
 * Prefer the official Stripe SDK whenever STRIPE_SECRET_KEY is present so
 * Checkout Session create/retrieve/expire share the same credential path as
 * webhook verification. Fall back to the Replit Stripe connector only when no
 * secret is configured.
 */
function preferStripeSdk(): boolean {
  return isStripeSecretConfigured();
}

async function stripeProxy<T>(path: string, options?: ProxyOptions): Promise<T> {
  const response = await new ReplitConnectors().proxy("stripe", path, options);
  const payload = (await response.json()) as T & {
    error?: { message?: string };
  };
  if (!response.ok) {
    throw new StripeProxyError(
      payload.error?.message ?? `Stripe request failed (${response.status}).`,
      response.status,
      payload,
    );
  }
  return payload;
}

export function retrieveStripePrice(priceId: string): Promise<Stripe.Price> {
  if (preferStripeSdk()) {
    return getStripeClient().prices.retrieve(priceId);
  }
  return stripeProxy<Stripe.Price>(`/v1/prices/${encodeURIComponent(priceId)}`);
}

export function retrieveStripeCheckoutSession(
  sessionId: string,
): Promise<Stripe.Checkout.Session> {
  return stripeCheckoutSessionRetriever(sessionId);
}

let stripeCheckoutSessionRetriever = (
  sessionId: string,
): Promise<Stripe.Checkout.Session> => {
  if (preferStripeSdk()) {
    return getStripeClient().checkout.sessions.retrieve(sessionId);
  }
  return stripeProxy<Stripe.Checkout.Session>(
    `/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
  );
};

export function expireStripeCheckoutSession(
  sessionId: string,
): Promise<Stripe.Checkout.Session> {
  return stripeCheckoutSessionExpirer(sessionId);
}

let stripeCheckoutSessionExpirer = (
  sessionId: string,
): Promise<Stripe.Checkout.Session> => {
  if (preferStripeSdk()) {
    return getStripeClient().checkout.sessions.expire(sessionId);
  }
  return stripeProxy<Stripe.Checkout.Session>(
    `/v1/checkout/sessions/${encodeURIComponent(sessionId)}/expire`,
    { method: "POST" },
  );
};

export function createStripeCheckoutSession(
  params: Stripe.Checkout.SessionCreateParams,
  idempotencyKey: string,
): Promise<Stripe.Checkout.Session> {
  return stripeCheckoutSessionCreator(params, idempotencyKey);
}

export type StripeTokenPaymentIntentParams = {
  amount: number;
  currency: string;
  token: string;
  metadata: Record<string, string>;
};

export type StripeDelegatedPaymentTokenKind =
  | "card_token"
  | "shared_payment_granted_token";

export function getStripeDelegatedPaymentTokenKind(
  token: string,
): StripeDelegatedPaymentTokenKind | null {
  if (/^tok_[A-Za-z0-9_]{8,200}$/.test(token)) return "card_token";
  if (/^spt_[A-Za-z0-9_]{3,200}$/.test(token)) {
    return "shared_payment_granted_token";
  }
  return null;
}

export function buildStripeTokenPaymentIntentBody(
  params: StripeTokenPaymentIntentParams,
): URLSearchParams {
  const tokenKind = getStripeDelegatedPaymentTokenKind(params.token);
  if (!tokenKind) {
    throw new Error("Unsupported delegated Stripe payment token.");
  }
  const body = new URLSearchParams();
  body.set("amount", String(params.amount));
  body.set("currency", params.currency);
  if (tokenKind === "shared_payment_granted_token") {
    body.set(
      "payment_method_data[shared_payment_granted_token]",
      params.token,
    );
  } else {
    body.set("payment_method_types[]", "card");
    body.set("payment_method_data[type]", "card");
    body.set("payment_method_data[card][token]", params.token);
  }
  body.set("confirm", "true");
  Object.entries(params.metadata ?? {}).forEach(([key, value]) => {
    if (value != null) body.set(`metadata[${key}]`, String(value));
  });
  return body;
}

export function isDefinitelyUncreatedStripePaymentIntentError(
  error: unknown,
): boolean {
  if (error instanceof StripeProxyError) {
    return (
      error.status >= 400 &&
      error.status < 500 &&
      error.status !== 409 &&
      error.status !== 429
    );
  }
  if (!error || typeof error !== "object") return false;
  const candidate = error as { type?: unknown; statusCode?: unknown };
  if (
    candidate.type !== "StripeInvalidRequestError" &&
    candidate.type !== "StripeAuthenticationError" &&
    candidate.type !== "StripePermissionError"
  ) {
    return false;
  }
  const status = candidate.statusCode;
  return (
    typeof status === "number" &&
    status >= 400 &&
    status < 500 &&
    status !== 409 &&
    status !== 429
  );
}

/**
 * True only when Stripe definitively rejected a Checkout Session create, so no
 * session exists and the reservation can be released. Rate limits, conflicts,
 * idempotency errors, network failures and 5xx stay unresolved because a
 * session may still have been created.
 */
export function isDefinitelyUncreatedStripeCheckoutError(error: unknown): boolean {
  if (error instanceof StripeProxyError) {
    return (
      error.status >= 400 &&
      error.status < 500 &&
      error.status !== 409 &&
      error.status !== 429
    );
  }
  if (!error || typeof error !== "object") return false;
  const candidate = error as { type?: unknown; statusCode?: unknown };
  if (
    candidate.type !== "StripeInvalidRequestError" &&
    candidate.type !== "StripeAuthenticationError" &&
    candidate.type !== "StripePermissionError"
  ) {
    return false;
  }
  const status = candidate.statusCode;
  return (
    typeof status === "number" &&
    status >= 400 &&
    status < 500 &&
    status !== 409 &&
    status !== 429
  );
}

export function createAndConfirmStripePaymentIntent(
  params: StripeTokenPaymentIntentParams,
  idempotencyKey: string,
): Promise<Stripe.PaymentIntent> {
  return stripePaymentIntentCreator(params, idempotencyKey);
}

export function retrieveStripePaymentIntent(
  paymentIntentId: string,
): Promise<Stripe.PaymentIntent> {
  return stripePaymentIntentRetriever(paymentIntentId);
}

export function cancelStripePaymentIntent(
  paymentIntentId: string,
): Promise<Stripe.PaymentIntent> {
  return stripePaymentIntentCanceler(paymentIntentId);
}

function defaultRetrieveStripePaymentIntent(
  paymentIntentId: string,
): Promise<Stripe.PaymentIntent> {
  if (preferStripeSdk()) {
    return getStripeClient().paymentIntents.retrieve(paymentIntentId);
  }
  return stripeProxy<Stripe.PaymentIntent>(
    `/v1/payment_intents/${encodeURIComponent(paymentIntentId)}`,
  );
}

function defaultCancelStripePaymentIntent(
  paymentIntentId: string,
): Promise<Stripe.PaymentIntent> {
  if (preferStripeSdk()) {
    return getStripeClient().paymentIntents.cancel(paymentIntentId);
  }
  return stripeProxy<Stripe.PaymentIntent>(
    `/v1/payment_intents/${encodeURIComponent(paymentIntentId)}/cancel`,
    { method: "POST" },
  );
}

function defaultCreateAndConfirmStripePaymentIntent(
  params: StripeTokenPaymentIntentParams,
  idempotencyKey: string,
): Promise<Stripe.PaymentIntent> {
  const tokenKind = getStripeDelegatedPaymentTokenKind(params.token);
  if (!tokenKind) {
    throw new Error("Unsupported delegated Stripe payment token.");
  }
  if (preferStripeSdk()) {
    const createParams: Stripe.PaymentIntentCreateParams =
      tokenKind === "shared_payment_granted_token"
        ? {
            amount: params.amount,
            currency: params.currency,
            confirm: true,
            metadata: params.metadata,
            shared_payment_granted_token: params.token,
          } as Stripe.PaymentIntentCreateParams
        : ({
            amount: params.amount,
            currency: params.currency,
            payment_method_types: ["card"],
            payment_method_data: {
              type: "card",
              card: { token: params.token },
            },
            confirm: true,
            metadata: params.metadata,
          } as unknown as Stripe.PaymentIntentCreateParams);
    return getStripeClient()
      .paymentIntents.create(createParams, { idempotencyKey })
      .catch((error: unknown) => {
        const pi = (error as { raw?: { payment_intent?: unknown }; payment_intent?: unknown })
          ?.raw?.payment_intent ??
          (error as { payment_intent?: unknown })?.payment_intent;
        if (pi && typeof pi === "object") {
          return pi as Stripe.PaymentIntent;
        }
        throw error;
      });
  }
  const body = buildStripeTokenPaymentIntentBody(params);
  return stripeProxy<Stripe.PaymentIntent>("/v1/payment_intents", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "Idempotency-Key": idempotencyKey,
      },
      body: body.toString(),
    })
    .catch((error: unknown) => {
      if (error instanceof StripeProxyError) {
        const stripeError = (error.payload as {
          error?: { payment_intent?: unknown };
        }).error;
        if (
          stripeError?.payment_intent &&
          typeof stripeError.payment_intent === "object"
        ) {
          return stripeError.payment_intent as Stripe.PaymentIntent;
        }
      }
      throw error;
    });
}

let stripePaymentIntentRetriever = defaultRetrieveStripePaymentIntent;

let stripePaymentIntentCanceler = defaultCancelStripePaymentIntent;

let stripePaymentIntentCreator = defaultCreateAndConfirmStripePaymentIntent;

function appendCheckoutSessionFormBody(
  params: Stripe.Checkout.SessionCreateParams,
): URLSearchParams {
  const body = new URLSearchParams();
  body.set("mode", params.mode ?? "payment");
  if (params.client_reference_id) {
    body.set("client_reference_id", params.client_reference_id);
  }
  if (params.customer_email) body.set("customer_email", params.customer_email);
  params.line_items?.forEach((item, index) => {
    if (typeof item.price === "string") {
      body.set(`line_items[${index}][price]`, item.price);
    } else if (item.price_data) {
      body.set(
        `line_items[${index}][price_data][currency]`,
        item.price_data.currency,
      );
      body.set(
        `line_items[${index}][price_data][unit_amount]`,
        String(item.price_data.unit_amount),
      );
      if (item.price_data.product_data?.name) {
        body.set(
          `line_items[${index}][price_data][product_data][name]`,
          item.price_data.product_data.name,
        );
      }
      if (item.price_data.product_data?.description) {
        body.set(
          `line_items[${index}][price_data][product_data][description]`,
          item.price_data.product_data.description,
        );
      }
      const productMetadata = item.price_data.product_data?.metadata;
      if (productMetadata) {
        Object.entries(productMetadata).forEach(([key, value]) => {
          if (value != null) {
            body.set(
              `line_items[${index}][price_data][product_data][metadata][${key}]`,
              String(value),
            );
          }
        });
      }
    }
    body.set(`line_items[${index}][quantity]`, String(item.quantity ?? 1));
  });
  Object.entries(params.metadata ?? {}).forEach(([key, value]) => {
    if (value != null) body.set(`metadata[${key}]`, String(value));
  });
  Object.entries(params.payment_intent_data?.metadata ?? {}).forEach(
    ([key, value]) => {
      if (value != null) {
        body.set(`payment_intent_data[metadata][${key}]`, String(value));
      }
    },
  );
  const pid = params.payment_intent_data;
  if (pid?.statement_descriptor_suffix) {
    body.set("payment_intent_data[statement_descriptor_suffix]", pid.statement_descriptor_suffix);
  }
  if (pid?.description) body.set("payment_intent_data[description]", pid.description);
  const submitText = (params.custom_text as { submit?: { message?: string } } | undefined)?.submit?.message;
  if (submitText) body.set("custom_text[submit][message]", submitText);
  if (params.success_url) body.set("success_url", params.success_url);
  if (params.cancel_url) body.set("cancel_url", params.cancel_url);
  (params.discounts ?? []).forEach((d, i) => {
    if (d.coupon) body.set(`discounts[${i}][coupon]`, d.coupon);
  });
  if (!params.discounts?.length) {
    body.set(
      "allow_promotion_codes",
      params.allow_promotion_codes === true ? "true" : "false",
    );
  }
  return body;
}

function createCheckoutSessionViaConnector(
  params: Stripe.Checkout.SessionCreateParams,
  idempotencyKey: string,
): Promise<Stripe.Checkout.Session> {
  return stripeProxy<Stripe.Checkout.Session>("/v1/checkout/sessions", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "Idempotency-Key": idempotencyKey,
    },
    body: appendCheckoutSessionFormBody(params).toString(),
  });
}

function defaultCreateStripeCheckoutSession(
  params: Stripe.Checkout.SessionCreateParams,
  idempotencyKey: string,
): Promise<Stripe.Checkout.Session> {
  params = withPromoMetadata(params);
  if (preferStripeSdk()) {
    return getStripeClient().checkout.sessions.create(params, {
      idempotencyKey,
    });
  }
  return createCheckoutSessionViaConnector(params, idempotencyKey);
}

let stripeCheckoutSessionCreator = defaultCreateStripeCheckoutSession;

export function setStripeCheckoutFunctionsForTests(overrides?: {
  create?: typeof stripeCheckoutSessionCreator;
  expire?: typeof stripeCheckoutSessionExpirer;
  retrieve?: typeof stripeCheckoutSessionRetriever;
}): void {
  if (process.env.NODE_ENV !== "test") {
    throw new Error("Stripe checkout overrides are test-only.");
  }
  stripeCheckoutSessionCreator =
    overrides?.create ?? defaultCreateStripeCheckoutSession;
  stripeCheckoutSessionExpirer =
    overrides?.expire ??
    ((sessionId) => {
      if (preferStripeSdk()) {
        return getStripeClient().checkout.sessions.expire(sessionId);
      }
      return stripeProxy<Stripe.Checkout.Session>(
        `/v1/checkout/sessions/${encodeURIComponent(sessionId)}/expire`,
        { method: "POST" },
      );
    });
  stripeCheckoutSessionRetriever =
    overrides?.retrieve ??
    ((sessionId) => {
      if (preferStripeSdk()) {
        return getStripeClient().checkout.sessions.retrieve(sessionId);
      }
      return stripeProxy<Stripe.Checkout.Session>(
        `/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
      );
    });
}

export function setStripePaymentIntentFunctionForTests(
  create?: typeof stripePaymentIntentCreator,
): void {
  if (process.env.NODE_ENV !== "test") {
    throw new Error("Stripe payment intent overrides are test-only.");
  }
  stripePaymentIntentCreator =
    create ?? defaultCreateAndConfirmStripePaymentIntent;
}

export function setStripePaymentIntentRetrieverForTests(
  retrieve?: (paymentIntentId: string) => Promise<Stripe.PaymentIntent>,
): void {
  stripePaymentIntentRetriever =
    retrieve ?? defaultRetrieveStripePaymentIntent;
}

export function setStripePaymentIntentCancelerForTests(
  cancel?: (paymentIntentId: string) => Promise<Stripe.PaymentIntent>,
): void {
  if (process.env.NODE_ENV !== "test") {
    throw new Error("Stripe payment intent overrides are test-only.");
  }
  stripePaymentIntentCanceler =
    cancel ?? defaultCancelStripePaymentIntent;
}

/**
 * Server-side Stripe SDK client using STRIPE_SECRET_KEY from host secrets.
 * Prefer this path for Checkout Sessions and webhooks so create/retrieve/expire
 * and signature verification use the same SBG account credentials.
 * Never move this lookup to the browser or cache a client across requests.
 */
export function getStripeClient(): Stripe {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    throw new Error("Stripe is not connected.");
  }

  return new Stripe(secretKey);
}


/** Fixed-amount, once-per-order USD coupon used for the Street 100 net price. Created on first use with a stable id. */
export async function ensureUsdAmountOffCoupon(id: string, amountCents: number, name: string): Promise<string> {
  const get = (): Promise<Stripe.Coupon> =>
    preferStripeSdk()
      ? getStripeClient().coupons.retrieve(id)
      : stripeProxy<Stripe.Coupon>(`/v1/coupons/${encodeURIComponent(id)}`);
  try {
    const c = await get();
    if (c.amount_off === amountCents && c.currency === "usd" && c.valid !== false) return c.id;
    throw new Error("coupon mismatch");
  } catch (err) {
    if (err instanceof Error && err.message === "coupon mismatch") throw err;
    const body = new URLSearchParams({ id, amount_off: String(amountCents), currency: "usd", duration: "once", name });
    if (preferStripeSdk()) {
      return (await getStripeClient().coupons.create({ id, amount_off: amountCents, currency: "usd", duration: "once", name })).id;
    }
    return (await stripeProxy<Stripe.Coupon>("/v1/coupons", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: body.toString() })).id;
  }
}
