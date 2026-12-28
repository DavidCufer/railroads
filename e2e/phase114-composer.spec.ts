import { expect, test, type Page } from "@playwright/test";
import "./gameWindow";
import { lineWithTrain, PHONE_VIEWPORT } from "./p30bHelpers";

/** Phase 114: the soundtrack. The browser really schedules the notes; what plays is read through the debug hook. */

const music = (page: Page) => page.evaluate(() => window.__game!.getMusic());

test("the era's music starts with the first tap, goes on while paused, and the menu switches it", async ({
  page,
}) => {
  await lineWithTrain(page);
  await page.setViewportSize(PHONE_VIEWPORT);
  expect((await music(page)).state).toBe("none");
  await page.evaluate(() => window.__game!.setSpeed(0));
  await page.mouse.click(400, 180);
  await expect.poll(async () => (await music(page)).state).toBe("running");
  await expect.poll(async () => (await music(page)).notes, { timeout: 20_000 }).toBeGreaterThan(5);
  const playing = await music(page);
  expect(["parlour", "ballad", "rag", "swing", "modern"]).toContain(playing.piece);
  expect(playing.bufferBytes).toBeLessThan(8_000_000);

  await page.getByRole("button", { name: "Menu" }).click();
  const row = page.getByTestId("menu-music");
  await expect(row).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: "test-results/phase114-composer-menu.png" });
  await row.click();
  await expect.poll(async () => (await music(page)).state).toBe("suspended");
  expect((await music(page)).level).toBe("off");
  await row.click();
  await expect.poll(async () => (await music(page)).state).toBe("running");
  expect((await music(page)).level).toBe("normal");
});

test("music and sound are chosen apart, and the choice is kept", async ({ page }) => {
  await page.setViewportSize(PHONE_VIEWPORT);
  // Settings saved before there was music.
  await page.addInitScript(() => {
    if (!localStorage.getItem("railroads.settings"))
      localStorage.setItem("railroads.settings", JSON.stringify({ units: "kmh", sound: "off" }));
  });
  await page.goto("/?debug=1");
  await page.mouse.click(400, 180);
  await expect.poll(async () => (await music(page)).level).toBe("normal");
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  const row = page.locator(".option-row", { hasText: "Music" });
  await expect(row.locator(".segmented-btn.active")).toHaveText("Normal");
  await row.getByRole("button", { name: "Low" }).click();
  await expect(row.locator(".segmented-btn.active")).toHaveText("Low");
  await page.screenshot({ path: "test-results/phase114-composer-settings.png" });
  await page.reload();
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(row.locator(".segmented-btn.active")).toHaveText("Low");
});

type Books = {
  ticks: number;
  pendingNews: unknown[];
  finance: { negativeCashMonths: number };
};

test("an alarm ducks the music and money trouble has its own", async ({ page }) => {
  await lineWithTrain(page);
  await page.mouse.click(400, 180);
  await expect.poll(async () => (await music(page)).notes, { timeout: 20_000 }).toBeGreaterThan(0);
  // The news of it rings the alarm bell, and the music steps back under it.
  await page.evaluate(() => {
    const state = window.__game!.getState() as Books;
    state.finance.negativeCashMonths = 1;
    state.pendingNews.push({ kind: "insolvent", monthsLeft: 2, tick: state.ticks });
    window.__game!.setSpeed(1);
  });
  await expect.poll(async () => (await music(page)).ducked).toBe(true);
  await expect.poll(async () => (await music(page)).piece).toBe("trouble");
  await page.evaluate(() => {
    (window.__game!.getState() as Books).finance.negativeCashMonths = 0;
  });
  await expect.poll(async () => (await music(page)).piece).not.toBe("trouble");
});

test("the title tune plays on the title screen and its sub-screens, not in the game", async ({
  page,
}) => {
  // The debug hook with the title screen opened over it, as after "Main menu".
  await page.goto("/?debug=1");
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByTestId("menu-main").click();
  // the title's own button: the menu panel's "Settings" row is still sliding out for a moment
  await page.locator(".title-btn", { hasText: "Settings" }).click();
  await expect.poll(async () => (await music(page)).piece).toBe("title");
  await expect.poll(async () => (await music(page)).notes, { timeout: 20_000 }).toBeGreaterThan(0);
  // Switched off here, the in-game menu says so.
  const row = page.locator(".option-row", { hasText: "Music" });
  await row.getByRole("button", { name: "Off" }).click();
  await expect.poll(async () => (await music(page)).state).toBe("suspended");
});
