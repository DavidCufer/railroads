import { expect, test, type Page } from "@playwright/test";
import "./gameWindow";
import { centerOn, lineWithTrain, PHONE_VIEWPORT } from "./p30bHelpers";

/** Phase 103: sound. The browser really runs the audio graph; what has played is read through the debug hook. */

const audio = (
  page: Page,
): Promise<{ level: string; state: string; loops: string[]; played: string[] }> =>
  page.evaluate(() => window.__game!.getAudio());

test("nothing sounds before the first tap; then a train is heard, but not from far away", async ({
  page,
}) => {
  await lineWithTrain(page);
  await page.evaluate(() => window.__game!.setSpeed(4));
  await page.waitForTimeout(500);
  expect((await audio(page)).state).toBe("none");

  await page.mouse.click(400, 300);
  await expect.poll(async () => (await audio(page)).state).toBe("running");
  await expect
    .poll(async () => (await audio(page)).played, { timeout: 20_000 })
    .toEqual(expect.arrayContaining(["steamToot", "chuffA", "chuffB", "clack"]));
  expect((await audio(page)).loops).not.toContain("wavesLoop"); // inland

  // Out at sea there are waves; from far away there is nothing.
  const sea = await page.evaluate(() => {
    const m = window.__game!.getMap() as unknown as {
      width: number;
      height: number;
      terrain: Uint8Array;
    };
    const wet = (x: number, y: number): boolean => m.terrain[y * m.width + x] === 6; // water
    for (let y = 8; y < m.height - 8; y++)
      for (let x = 14; x < m.width - 14; x++) {
        let n = 0;
        for (let dx = -12; dx <= 12; dx += 4)
          for (let dy = -4; dy <= 4; dy += 4) if (wet(x + dx, y + dy)) n++;
        if (n >= 20) return { x, y };
      }
    return null;
  });
  expect(sea).not.toBeNull();
  await centerOn(page, sea!.x, sea!.y, 1);
  await expect.poll(async () => (await audio(page)).loops).toContain("wavesLoop");
  await centerOn(page, sea!.x, sea!.y, 0.4);
  await expect.poll(async () => (await audio(page)).loops).toEqual([]);
});

test("the settings choose off, low or normal, and the choice is kept", async ({ page }) => {
  await page.setViewportSize(PHONE_VIEWPORT);
  // The switch of older versions was off by default, so its "false" does not silence the game.
  await page.addInitScript(() => {
    if (!localStorage.getItem("railroads.settings"))
      localStorage.setItem("railroads.settings", JSON.stringify({ units: "kmh", sound: false }));
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  const row = page.locator(".option-row", { hasText: "Sound" });
  await expect(row.locator(".segmented-btn.active")).toHaveText("Normal");
  await row.getByRole("button", { name: "Low" }).click();
  await expect(row.locator(".segmented-btn.active")).toHaveText("Low");
  await page.waitForTimeout(400);
  await page.screenshot({ path: "docs/screenshots/phase-103-settings.png" });
  await row.getByRole("button", { name: "Off" }).click();
  await page.reload();
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(row.locator(".segmented-btn.active")).toHaveText("Off");
});
