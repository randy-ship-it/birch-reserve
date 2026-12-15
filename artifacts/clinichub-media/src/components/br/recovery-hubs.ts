import { liveHubs } from "../../../../api-server/src/lib/hubLadder.ts";

/**
 * /intake only (SHD-6b, Dec 15 2026): real recovery hubs that are live on scalehealth.ca.
 * Names and links come from the live tier of the shared hub ladder, so nothing here is invented.
 * Visuals are captures of each live hub page with no partner-network branding.
 */
export const RECOVERY_HUBS_HEADING = "Recovery hubs, live now";
export const RECOVERY_HUBS_SUBLINE = "Real recovery hubs on scalehealth.ca. Tap a card to visit the hub.";
export const OTHER_CATEGORIES_SOON = "Other categories are coming soon.";

const DETAIL: Record<string, { line: string; img: string }> = {
  "dr-ho": { line: "Physio and pain relief for patients, right after they book or buy", img: "/hub-gallery/thumbs/drho-recovery.webp" },
  sole: { line: "Foot pain support for active footwear buyers", img: "/hub-gallery/thumbs/sole-layer.webp" },
  "calm-joints": { line: "Physio by video or in person for joint pain", img: "/hub-gallery/thumbs/calmjoints.webp" },
};

export type RecoveryHub = { key: string; name: string; line: string; img: string; url: string };

export const RECOVERY_HUBS: RecoveryHub[] = liveHubs()
  .filter((h) => DETAIL[h.key])
  .map((h) => ({ key: h.key, name: h.name, line: DETAIL[h.key].line, img: DETAIL[h.key].img, url: h.scaleHref ?? h.href ?? "" }));

/**
 * /intake only (SHD-6d): clean captures for Activating cards whose shared banner shows a top-menu
 * item or a stat. Fresh captures of the same hub pages, cropped below the menu and away from stats.
 * Jack Health and Jill Health keep their shared banners (already clean).
 */
export const INTAKE_ACTIVATING_BANNERS: Record<string, string> = {
  "effortless-admin": "/hub-banners/intake/effortless-admin.webp",
  nutriprocan: "/hub-banners/intake/nutriprocan.webp",
  "roll-recovery": "/hub-banners/intake/roll-recovery.webp",
  "bird-and-be": "/hub-banners/intake/bird-and-be.webp",
};
