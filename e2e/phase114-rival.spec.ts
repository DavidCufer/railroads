/** Phase 114: three opponents on New Game, on any map, with what they are after in the panel; their headlines stay clear of panels and go. */
import { expect, test, type Page } from "@playwright/test";
import "./gameWindow";

const PHONE = { width: 800, height: 360 };

const fits = async (page: Page): Promise<void> => {
  for (const id of ["none", "crane", "vane", "stahl"]) {
    const box = (await page.getByTestId(`rival-${id}`).boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    await expect(page.getByTestId(`rival-${id}`)).toBeInViewport({ ratio: 1 });
  }
  await expect(page.locator(".new-game-start-btn")).toBeInViewport({ ratio: 1 });
};

test("New Game offers none or one of three, on both tabs, and remembers the choice", async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  await page.goto("/");
  await page.getByRole("button", { name: "New Game" }).click();
  await expect(page.getByTestId("rival-none")).toHaveAttribute("aria-checked", "true");
  await page.getByTestId("rival-vane").click();
  await fits(page);
  await page.screenshot({ path: "docs/screenshots/phase-114-rival-new-game.png" });
  await page.getByRole("button", { name: "Random", exact: true }).click();
  await fits(page);
  await page.screenshot({ path: "docs/screenshots/phase-114-rival-new-game-random.png" });
  await page.reload();
  await page.getByRole("button", { name: "New Game" }).click();
  await expect(page.getByTestId("rival-vane")).toHaveAttribute("aria-checked", "true");
});

test("a rival on another map: its panel says what it is after, and no headline lies over it", async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  await page.goto("/?debug=1&debugHud=0");
  await page.waitForFunction(() => window.__game !== undefined);
  await page.evaluate(() => {
    const g = window.__game!;
    g.regenerate({ seed: 1, region: "gb", difficulty: "normal", rival: "stahl" });
    g.setSpeed(0);
    g.runDays(30 * 30);
    g.setSpeed(1);
  });
  const ok = page.locator(".new-engine-ok");
  const slip = page.locator(".headline").first();
  await expect(slip.or(ok).first()).toBeVisible();
  if (await ok.isVisible()) await ok.click();
  await expect(slip).toBeVisible();
  await page.evaluate(() => window.__game!.setSpeed(0));
  expect((await slip.boundingBox())!.height).toBeLessThan(130);
  await page.screenshot({ path: "docs/screenshots/phase-114-rival-headline.png" });
  await page.locator(".rival-button").click();
  const panel = page.locator(".rival-panel");
  await expect(panel).toContainText("Stahl Coal & Freight");
  await expect(panel).toContainText("Bruno Stahl");
  await expect(panel.getByTestId("rival-project")).toBeVisible();
  await expect(page.locator(".headline")).toHaveCount(0);
  await page.waitForTimeout(500);
  await page.screenshot({ path: "docs/screenshots/phase-114-rival-panel.png" });
});

test("a headline goes by itself", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto("/?debug=1&debugHud=0");
  await page.waitForFunction(() => window.__game !== undefined);
  await page.evaluate(() => {
    const g = window.__game!;
    g.regenerate({ seed: 1, region: "us-west", difficulty: "normal", rival: true });
    g.setSpeed(0);
    g.runDays(30 * 13);
    g.setSpeed(1);
  });
  const ok = page.locator(".new-engine-ok");
  const slip = page.locator(".headline").first();
  await expect(slip.or(ok).first()).toBeVisible();
  if (await ok.isVisible()) await ok.click();
  await expect(slip).toBeVisible();
  await page.evaluate(() => window.__game!.setSpeed(0));
  await expect(page.locator(".headline")).toHaveCount(0, { timeout: 30_000 });
});
