import { expect, test, type Page } from "@playwright/test";
import "./gameWindow";

/** Fixes from the 2026-12 game check: a new game waits for its first train, and a train needs a car. */
test.use({ viewport: { width: 1280, height: 800 } });

const dateOf = async (page: Page): Promise<string> =>
  /[A-Z][a-z]{2} \d+, \d{4}/.exec(await page.locator(".top-bar").innerText())?.[0] ?? "";

test("a new game is paused until its first train has a route; a train without cars can't be bought", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New Game" }).click();
  await page.getByRole("button", { name: "Start Game" }).click();
  await expect(page.locator(".hint-card")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Skip tips" }).click();
  const start = await dateOf(page);
  expect(start).toBe("Jan 1, 1830");

  // Phase 114: the game opens on New York and Philadelphia together. Bring New York close up into the middle: zoom right
  // in and halve that (zoom 1), then drag the town there, resting before letting go (no fling).
  await page.mouse.move(1022, 112);
  await page.mouse.wheel(0, -5000);
  await page.mouse.wheel(0, Math.LN2 / 0.0015);
  await page.waitForTimeout(150);
  await page.mouse.move(700, 200);
  await page.mouse.down();
  await page.mouse.move(318, 506, { steps: 8 });
  await page.waitForTimeout(200);
  await page.mouse.move(318, 506);
  await page.mouse.up();
  await page.waitForTimeout(500);

  // A short line west out of New York (the map is the same every time), with a station at each end.
  await page.getByRole("button", { name: "Track", exact: true }).click();
  await page.mouse.move(560, 480);
  await page.mouse.down();
  await page.mouse.move(400, 480, { steps: 8 });
  await page.mouse.move(240, 480, { steps: 8 });
  await page.mouse.up();
  await page.locator(".confirm-bar-build").click();
  await page.getByRole("button", { name: "Station", exact: true }).click();
  for (const x of [240, 560]) {
    await page.mouse.click(x, 480);
    await page.locator(".panel button", { hasText: /build/i }).last().click();
    await expect(page.locator(".panel.panel-open")).toHaveCount(0);
  }

  await page.mouse.click(240, 480);
  await page.locator(".station-buy-train-btn").click();
  const next = page.locator(".wizard-next").last();
  await next.click();
  await expect(next).toHaveText("Add cars");
  await expect(next).toBeDisabled();
  await page.locator(".car-tile-name", { hasText: "Mail car" }).click();
  await expect(next).toBeEnabled();
  await next.click();

  // The route step slid the map up; both stations are ringed on it.
  await expect(page.locator(".route-sheet")).toBeVisible();
  await page.waitForTimeout(500);
  await page.mouse.click(256, 380);
  await page.mouse.click(576, 380);
  await expect(page.locator(".route-count")).toHaveText(/^2 /);
  expect(await dateOf(page)).toBe(start);
  const buy = page.locator(".route-sheet .panel-action-build");
  await buy.click();
  // Mail has no taker at the far end, so the wizard may ask once more.
  const anyway = page.getByTestId("gap-confirm").locator("button").last();
  if (await anyway.isVisible().catch(() => false)) await anyway.click();
  await expect.poll(() => dateOf(page), { timeout: 15_000 }).not.toBe(start);
});
