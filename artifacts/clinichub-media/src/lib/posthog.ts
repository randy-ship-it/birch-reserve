/**
 * PostHog analytics (click insights, heatmaps, session replay) shared with Scale Health.
 *
 * Uses the first-party /ingest reverse proxy (configured in scripts/vercel-build.mjs)
 * so analytics and replay assets stay same-origin under birchreserve.net.
 * Skips localhost, 127.0.0.1, and *.vercel.app preview domains to keep production data clean.
 */
import posthog, { type PostHog, type PostHogConfig } from "posthog-js";

export const DEFAULT_POSTHOG_KEY = "phc_mR3KuQJdPDNKt9BCfcSvMqxg486v2qNpVjGaVydkU7kD";
export const POSTHOG_SITE = "birchreserve.net";
export const POSTHOG_API_HOST = "/ingest";
export const POSTHOG_UI_HOST = "https://us.posthog.com";

export type PostHogClientLike = Pick<PostHog, "init" | "register" | "capture">;

export function shouldSkipPostHogHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  if (!host) return true;
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host === "[::1]"
  ) {
    return true;
  }
  if (host === "vercel.app" || host.endsWith(".vercel.app")) {
    return true;
  }
  return false;
}

export function resolvePostHogKey(env?: Record<string, string | undefined>): string {
  const raw =
    env !== undefined
      ? env.VITE_POSTHOG_KEY
      : typeof import.meta !== "undefined" && import.meta.env
        ? (import.meta.env.VITE_POSTHOG_KEY as string | undefined)
        : undefined;
  return (raw ?? "").trim() || DEFAULT_POSTHOG_KEY;
}

export function buildPostHogConfig(): Partial<PostHogConfig> {
  return {
    api_host: POSTHOG_API_HOST,
    ui_host: POSTHOG_UI_HOST,
    autocapture: true,
    capture_pageview: true,
    capture_pageleave: true,
    enable_heatmaps: true,
    capture_heatmaps: true,
    disable_session_recording: false,
    session_recording: {
      maskAllInputs: true,
    },
    person_profiles: "identified_only",
  };
}

let initialized = false;
let activeClient: PostHogClientLike = posthog;

export function isPostHogInitialized(): boolean {
  return initialized;
}

export function initPostHog(options?: {
  hostname?: string;
  env?: Record<string, string | undefined>;
  client?: PostHogClientLike;
}): boolean {
  if (initialized) return true;
  const hostname =
    options?.hostname ?? (typeof window !== "undefined" ? window.location.hostname : "");
  if (shouldSkipPostHogHost(hostname)) return false;

  const key = resolvePostHogKey(options?.env);
  const client = options?.client ?? posthog;
  try {
    client.init(key, buildPostHogConfig());
    client.register({ site: POSTHOG_SITE });
    activeClient = client;
    initialized = true;
    return true;
  } catch {
    /* analytics must never break the page */
    return false;
  }
}

export function capturePostHogPageview(url?: string): void {
  if (!initialized) return;
  try {
    const currentUrl =
      url ?? (typeof window !== "undefined" ? window.location.href : undefined);
    activeClient.capture(
      "$pageview",
      currentUrl ? { $current_url: currentUrl } : undefined,
    );
  } catch {
    /* analytics must never break the page */
  }
}

export function resetPostHogForTests(): void {
  initialized = false;
  activeClient = posthog;
}
