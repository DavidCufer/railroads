import { expect, test, type Page } from "@playwright/test";
import "./gameWindow";

/** Phase 102: the map's art — mountain relief, cargo badges, the whole map in view, towns by era. */

test.use({ viewport: { width: 800, height: 360 }, deviceScaleFactor: 2 });

const shot = (name: string): string => `docs/screenshots/phase-102-${name}.png`;

async function open(page: Page, region: string, startYear: number): Promise<void> {
  await page.goto("/?debug=1");
  await page.waitForFunction(() => window.__game !== undefined);
  await page.evaluate(
    ({ region, startYear }) => {
      window.__game!.regenerate({ seed: 1, region, startYear });
      window.__game!.setSpeed(0);
    },
    { region, startYear },
  );
}

async function look(page: Page, x: number, y: number, zoom: number): Promise<void> {
  await page.evaluate(
    ([x, y, zoom]) => {
      window.__game!.camera.setZoom(zoom!);
      window.__game!.camera.setCenter((x! + 0.5) * 32, (y! + 0.5) * 32);
    },
    [x, y, zoom],
  );
  await page.waitForTimeout(700);
}

test("a phone can zoom out until the whole width of the map is in view", async ({ page }) => {
  await open(page, "central-eu", 1900);
  const map = await page.evaluate(() => {
    const m = window.__game!.getMap();
    return { width: m.width, height: m.height };
  });
  await look(page, map.width / 2, map.height / 2, 0.0001);
  const zoom = await page.evaluate(() => window.__game!.camera.getZoom());
  expect(zoom).toBeLessThan(0.25);
  expect(map.width * 32 * zoom).toBeCloseTo(800, 0);
  await page.screenshot({ path: shot("whole-map") });
});

test("mountains, badges and a smooth river", async ({ page }) => {
  await open(page, "central-eu", 1840);
  await look(page, 138, 196, 1);
  await page.screenshot({ path: shot("mountains") });
  await look(page, 142, 140, 0.25);
  await page.screenshot({ path: shot("overview") });
});

for (const year of [1840, 1900, 1950]) {
  test(`a town of ${year}`, async ({ page }) => {
    await open(page, "central-eu", year);
    const at = await page.evaluate(() => {
      const g = window.__game!;
      const biggest = g
        .getCities()
        .slice()
        .sort((p, q) => q.population - p.population)[0]!;
      const c = g.getCityWorldCenter(biggest.id)!;
      return { x: c.x / 32, y: c.y / 32 };
    });
    await look(page, at.x, at.y, 2);
    await page.screenshot({ path: shot(`town-${year}`) });
  });
}
