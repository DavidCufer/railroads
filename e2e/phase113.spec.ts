/** Phase 113: the rival railway – the switch on New Game, its lines on the map, a headline, its panel and buying it. */
import { expect, test, type Page } from "@playwright/test";
import "./gameWindow";

const PHONE = { width: 800, height: 360 };

interface Rival {
  status: string;
  quarters: number;
  bid?: { dueTick: number };
  towns: Array<{ cityId: number; tile: number; playerShare?: number }>;
  lines: Array<{ openedTick?: number }>;
}
interface State {
  ticks: number;
  cash: number;
  rival?: Rival;
  trains: unknown[];
}
const rivalOf = (page: Page): Promise<Rival | undefined> =>
  page.evaluate(() => (window.__game!.getState() as unknown as State).rival);

async function westWithRival(page: Page, months: number): Promise<void> {
  await page.setViewportSize(PHONE);
  await page.goto("/?debug=1&debugHud=0");
  await page.waitForFunction(() => window.__game !== undefined);
  await page.evaluate((n) => {
    const g = window.__game!;
    g.regenerate({ seed: 1, region: "us-west", difficulty: "normal", rival: true });
    g.setSpeed(0);
    g.runDays(30 * n);
  }, months);
}
/** Closes the card of a new engine, which stands before headlines and buttons. */
async function engineCardAway(page: Page): Promise<void> {
  const ok = page.locator(".new-engine-ok");
  if (await ok.isVisible()) await ok.click();
}
const lookAt = (page: Page, town: number, zoom: number): Promise<void> =>
  page.evaluate(
    ([i, z]) => {
      const g = window.__game!;
      const tile = (g.getState() as unknown as State).rival!.towns[i!]!.tile;
      const w = g.getMap().width;
      g.camera.setZoom(z!);
      const c = g.camera.getCenter();
      g.camera.pan(
        (c.x - ((tile % w) + 0.5) * 32) * z!,
        (c.y - (Math.floor(tile / w) + 0.5) * 32) * z!,
      );
    },
    [town, zoom],
  );

test("New Game offers the rival on the American West only, off unless chosen", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto("/");
  await page.getByRole("button", { name: "New Game" }).click();
  const option = page.getByTestId("rival-option");
  await page.locator(".region-card").first().click();
  await expect(option).toHaveCount(0);
  await page.locator(".region-card", { hasText: "West" }).click();
  await expect(option).toHaveAttribute("aria-checked", "false");
  await expect(page.locator(".new-game-start-btn")).toBeInViewport({ ratio: 1 });
  await option.click();
  await expect(option).toHaveAttribute("aria-checked", "true");
  expect((await option.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.screenshot({ path: "docs/screenshots/phase-113-new-game.png" });
});

test("a game without a rival has no trace of one", async ({ page }) => {
  await page.goto("/?debug=1");
  await page.waitForFunction(() => window.__game !== undefined);
  expect(await rivalOf(page)).toBeUndefined();
  await expect(page.locator(".rival-button")).toBeHidden();
});

test("the rival builds, makes headlines, and its panel sells it in quarters", async ({ page }) => {
  await westWithRival(page, 48);
  const rival = (await rivalOf(page))!;
  expect(rival.status).toBe("running");
  expect(rival.lines.filter((l) => l.openedTick !== undefined).length).toBeGreaterThan(1);
  await page.evaluate(() => window.__game!.setSpeed(1));
  await expect(page.locator(".new-engine-scrim, .headline").first()).toBeVisible();
  await engineCardAway(page);
  const slip = page.locator(".headline").first();
  await expect(slip).toBeVisible();
  await page.evaluate(() => window.__game!.setSpeed(0));
  await expect(slip.locator(".headline-telegram")).toContainText("STOP.");
  await lookAt(page, 0, 1.4);
  await page.waitForTimeout(500);
  await page.screenshot({ path: "docs/screenshots/phase-113-headline.png" });
  while ((await page.locator(".headline").count()) > 0)
    await page.locator(".headline-close").click();

  await page.evaluate(() => {
    const s = window.__game!.getState() as unknown as State;
    s.cash = 5e6;
    s.rival!.towns[0]!.playerShare = 0.6;
  });
  await page.locator(".rival-button").click();
  const panel = page.locator(".rival-panel");
  await expect(panel).toContainText("Rocky Mountain & Pacific");
  await expect(panel.locator(".rival-town")).toContainText("60 % yours");
  await page.waitForTimeout(500); // it slides in
  await page.screenshot({ path: "docs/screenshots/phase-113-panel.png" });
  const buy = page.locator(".rival-buy");
  for (let i = 1; i <= 4; i++) {
    await buy.click();
    expect((await rivalOf(page))!.quarters).toBe(i - 1); // the first tap only asks
    await buy.click();
    expect((await rivalOf(page))!.quarters).toBe(i);
  }
  expect((await rivalOf(page))!.status).toBe("bought");
  const trains = await page.evaluate(
    () => (window.__game!.getState() as unknown as State).trains.length,
  );
  expect(trains).toBeGreaterThan(0);
  await page.evaluate(() => window.__game!.setSpeed(1));
  await expect(page.locator(".headline", { hasText: "The West is yours" })).toBeVisible();
});

test("a bid is shown with its date, and a sold company ends the game", async ({ page }) => {
  await westWithRival(page, 30);
  await page.evaluate(() => {
    const s = window.__game!.getState() as unknown as State;
    s.rival!.bid = { dueTick: s.ticks + 24 * 720 };
  });
  await page.evaluate(() => window.__game!.setSpeed(0));
  await page.waitForTimeout(300);
  await engineCardAway(page);
  await page.locator(".rival-button").click();
  await expect(page.getByTestId("rival-bid")).toContainText("They will buy your company");
  await page.evaluate(() => {
    const s = window.__game!.getState() as unknown as State & { finance: { bankrupt: boolean } };
    s.rival!.status = "tookOver";
    s.finance.bankrupt = true;
  });
  await expect(page.locator(".game-over-card")).toContainText("Your company was bought");
});
