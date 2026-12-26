import { test, expect, type Page } from "@playwright/test";

const button = (p: Page, name: string | RegExp) =>
  p.getByRole("button", { name, exact: typeof name === "string" });

test("four friends play a full game, restore a seat and rematch", async ({
  browser,
  page: host,
}, info) => {
  const phones = [host];
  const errors: string[] = [];
  async function snapshot(p: Page, id: string) {
    expect(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBeTruthy();
    await p.screenshot({ path: info.outputPath(id + ".png"), fullPage: true });
  }
  async function sit(p: Page, name: string, url = "/", role?: RegExp) {
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(url);
    await p.getByLabel(/Your nickname/).fill(name);
    await button(p, role ? "Join room" : "Create a room").click();
    await expect(p.getByText("Pick your side")).toBeVisible();
    if (role) {
      await button(p, role).click();
      await expect(button(p, role)).toHaveCount(0);
    }
  }
  await sit(host, "Alex");
  const link = host.url();
  expect(link).toMatch(/\/\?room=[A-Z2-9]{5}$/);
  await snapshot(host, "lobby");
  for (const [name, role] of [
    ["Bea", /Be Blue.s operator/i],
    ["Cal", /Play for Red/i],
    ["Dee", /Play for Blue/i],
  ] as const) {
    const p = await browser.newPage();
    phones.push(p);
    await sit(p, name, link, role);
  }
  const [, blue, redPlayer, bluePlayer] = phones;
  await expect(button(host, "Start game")).toBeEnabled();
  await button(host, "Start game").click();
  await expect(button(blue, "Lock clue")).toBeVisible();
  const words = await host.locator(".tile-red .word").allTextContents();
  expect(words).toHaveLength(5);
  await snapshot(host, "operator");
  await redPlayer.reload();
  await expect(redPlayer.locator(".tile-plain")).toHaveCount(16);
  await expect(redPlayer.locator(".tile-red")).toHaveCount(0);
  for (let round = 0; round < 3; round++) {
    await Promise.all([host, blue].map((p) => button(p, "Lock clue").click()));
    await expect(button(redPlayer, "Lock without picking")).toBeVisible();
    const picks = words.slice(2 * round, 2 * round + 2);
    for (const [i, word] of picks.entries()) {
      await redPlayer
        .locator("button.tile")
        .filter({ hasText: new RegExp("^" + word + "$") })
        .click();
      await expect(
        button(redPlayer, new RegExp("Lock " + (i + 1) + " pick")),
      ).toBeEnabled();
    }
    if (!round) await snapshot(redPlayer, "picks");
    await expect(bluePlayer.locator(".badge-red")).toHaveCount(0);
    await button(redPlayer, /Lock \d pick/).click();
    await button(bluePlayer, "Lock without picking").click();
    await button(bluePlayer, "Lock anyway").click();
    if (round < 2) {
      await expect(button(host, "Next round")).toBeVisible();
      await button(host, "Next round").click();
    }
  }
  for (const p of phones)
    await expect(p.getByRole("heading", { name: /Red wins/i })).toBeVisible();
  await snapshot(host, "winner");
  await button(host, "Play again").click();
  await expect(button(blue, "Lock clue")).toBeVisible();
  expect(
    (await host.locator(".tile .word").allTextContents()).filter((w) =>
      words.includes(w),
    ),
  ).toEqual([]);
  expect(errors).toEqual([]);
  for (const p of phones.slice(1)) await p.context().close();
});
