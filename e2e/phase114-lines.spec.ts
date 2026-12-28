import { expect, test, type Page } from "@playwright/test";
import "./gameWindow";

const PHONE_VIEWPORT = { width: 800, height: 360 };

/** Phase 114: the Line tool takes a new player from a fresh map to a train that earns. */

async function townPoint(page: Page, name: string): Promise<{ x: number; y: number }> {
  return page.evaluate((town) => {
    const g = window.__game!;
    const city = g.getCities().find((c) => c.name === town)!;
    const w = g.getCityWorldCenter(city.id)!;
    return g.tileScreenPoint(Math.floor(w.x / 32), Math.floor(w.y / 32));
  }, name);
}

async function fresh(page: Page, region: string, startYear: number, from: string): Promise<void> {
  await page.setViewportSize(PHONE_VIEWPORT);
  await page.addInitScript(() => window.localStorage.setItem("railroads.hintsSeen", "1"));
  await page.goto("/?debug=1&debugHud=0");
  await page.waitForFunction(() => window.__game);
  await page.evaluate(
    ([region, startYear, from]) => {
      const g = window.__game!;
      g.regenerate({ seed: 1, region: region as "gb", startYear: startYear as number });
      const city = g.getCities().find((c) => c.name === from)!;
      const w = g.getCityWorldCenter(city.id)!;
      g.camera.setCenter(w.x, w.y);
    },
    [region, startYear, from] as const,
  );
}

const MAPS = [
  { region: "gb", year: 1840, from: "London", to: "Birmingham" },
  { region: "us-east", year: 1900, from: "New York", to: "Baltimore" },
];

for (const map of MAPS) {
  test(`four taps from a fresh map to a train that earns: ${map.region} ${map.year}`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await fresh(page, map.region, map.year, map.from);
    const started = Date.now();
    let taps = 0;
    await page.getByRole("button", { name: "Line", exact: true }).click(); // 1
    taps++;
    const a = await townPoint(page, map.from);
    await page.mouse.click(a.x, a.y); // 2
    taps++;
    await expect(page.locator(".line-asking")).toBeVisible();
    await page.waitForTimeout(600); // the marks come in, and the view may zoom out to them
    const b = await townPoint(page, map.to);
    await page.mouse.click(b.x, b.y); // 3
    taps++;
    await expect(page.getByTestId("line-price")).toContainText("$");
    await expect(page.getByTestId("line-earn")).toContainText("a year");
    await page.locator(".line-build").click(); // 4
    taps++;
    await expect(page.getByText("Train 1 is running")).toBeVisible();
    expect(Date.now() - started).toBeLessThan(30_000);
    expect(taps).toBeLessThanOrEqual(5);
    const built = await page.evaluate(() => ({
      stations: window.__game!.getStations().length,
      trains: window.__game!.getTrains().length,
    }));
    expect(built).toEqual({ stations: 2, trains: 1 });
    await expect(page.locator(".line-bar")).toHaveCount(0);
    const cash = await page.evaluate(() => window.__game!.getCash());
    await page.evaluate(() => window.__game!.runDays(400));
    expect(await page.evaluate(() => window.__game!.getCash())).toBeGreaterThan(cash);
  });
}

test("a drag does the same, and one undo takes the whole line back", async ({ page }) => {
  await fresh(page, "us-west", 1860, "Sacramento");
  await page.evaluate(() => {
    window.__game!.camera.setZoom(0.6);
  });
  await page.getByRole("button", { name: "Line", exact: true }).click();
  const before = await page.evaluate(() => window.__game!.getCash());
  await page.waitForTimeout(300);
  const a = await townPoint(page, "Sacramento");
  const b = await townPoint(page, "San Francisco");
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up();
  await page.locator(".line-build").click();
  await page.locator(".undo-build").click();
  const after = await page.evaluate(() => ({
    cash: window.__game!.getCash(),
    stations: window.__game!.getStations().length,
    trains: window.__game!.getTrains().length,
    edges: window.__game!.getTrackEdges().length,
  }));
  expect(after).toEqual({ cash: before, stations: 0, trains: 0, edges: 0 });
});

test("hand-built track offers its stations once, in the bar already there", async ({ page }) => {
  await fresh(page, "us-west", 1860, "Sacramento");
  await page.evaluate(() => {
    window.__game!.camera.setZoom(0.6);
  });
  await page.getByRole("button", { name: "Track", exact: true }).click();
  await page.waitForTimeout(300);
  const a = await townPoint(page, "Sacramento");
  const b = await townPoint(page, "San Francisco");
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Build with stations" }).click();
  expect(await page.evaluate(() => window.__game!.getStations().length)).toBe(2);
  await expect(page.locator(".panel.panel-open")).toHaveCount(0);
});
