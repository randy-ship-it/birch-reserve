import { expect, test } from "@playwright/test";

test("Scale-facing intake (?ref=scale) defines a Hub and keeps the short form", async ({ page }) => {
  await page.goto("/intake?ref=scale&mock=1");
  const landing = page.getByTestId("intake-landing");
  await expect(landing.getByTestId("hub-definition")).toBeVisible();
  await expect(landing.getByTestId("hub-definition")).toContainText("co-branded Scale clinic storefront");
  await expect(landing.getByTestId("hub-definition")).toContainText("earn from day 1");
  await expect(page.locator("text=Buy space now, book a big block, or get your free kit.")).toHaveCount(0);
  await expect(page.getByTestId("two-lane")).toHaveCount(0);
  await expect(page.getByTestId("kit-divider")).toHaveCount(0);
  await expect(page.getByTestId("intake-next-step")).toHaveCount(0);
  await expect(page.getByTestId("intake-gtm-setup")).toHaveCount(0);
  await expect(page.getByTestId("pulse-row")).toHaveCount(0);
  await expect(page.getByTestId("intake-short-form")).toBeVisible();
  await expect(page.getByTestId("intake-website")).toBeVisible();
  await expect(page.getByTestId("intake-email")).toBeVisible();
  await expect(page.getByTestId("intake-submit")).toBeVisible();
  await expect(page.getByTestId("intake-lane-picker")).toBeVisible();
  await expect(page.getByTestId("intake-lane-supplier")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("supply-partner-selector")).toBeVisible();
  await expect(page.getByTestId("supply-path-maxed")).toContainText("Supply Partner · Distribution Maxed");
  await expect(page.getByTestId("supply-path-maxed")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("supply-path-only")).toContainText("Supply Partner Only");
  await expect(page.getByTestId("supply-interest-hub")).toBeVisible();
  await expect(page.getByText("Interested only. No commitment, no payment.")).toBeVisible();
  await page.getByTestId("intake-reserve-space-link").click();
  await expect(page.getByTestId("two-lane")).toBeVisible();
});

test("default Birch intake keeps the reserve/block hero and does not show the Scale Hub definition", async ({ page }) => {
  await page.goto("/intake?mock=1");
  await expect(page.getByTestId("intake-landing")).toBeVisible();
  await expect(page.getByTestId("hub-definition")).toHaveCount(0);
  await expect(page.getByText("Buy space now, book a big block, or get your free kit.")).toBeVisible();
  await expect(page.getByTestId("two-lane")).toBeVisible();
  await expect(page.getByTestId("intake-short-form")).toBeVisible();
  await expect(page.getByTestId("intake-website")).toBeVisible();
  await expect(page.getByTestId("intake-email")).toBeVisible();
  await expect(page.getByTestId("intake-submit")).toBeVisible();
});

test("Advertise only hides supply cards, shows niche chips, and mock-submits as kit-only", async ({ page }) => {
  await page.goto("/intake?ref=scale&mock=1");
  await page.getByTestId("intake-lane-advertise").click();
  await expect(page.getByTestId("intake-lane-advertise")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("supply-partner-selector")).toHaveCount(0);
  await expect(page.getByTestId("advertise-only-panel")).toBeVisible();
  await expect(page.getByTestId("advertise-niche-md_weight")).toBeVisible();
  await expect(page.getByTestId("advertise-niche-premium_recovery")).toBeVisible();
  await page.getByTestId("advertise-niche-md_weight").click();
  await page.getByTestId("advertise-niche-postpartum").click();
  await expect(page.getByTestId("advertise-only-details")).toBeVisible();
  await expect(page.getByTestId("intake-short-form")).toHaveAttribute("data-roles", "kit");
  await page.getByTestId("intake-website").fill("example-brand.test");
  await page.getByTestId("intake-email").fill("qa+advertise@example.com");
  await page.getByTestId("intake-submit").click();
  await expect(page.getByTestId("intake-short-done")).toBeVisible({ timeout: 15_000 });
});
