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
  await button(host, /Be Red.s operator/i).click();
  const link = host.url();
  expect(link).toMatch(/\/\?room=[A-Z2-9]{5}$/);
  await snapshot(host, "lobby");
  for (const [name, role] of [
    ["Bea", /Be Blue.s operator/i],
    ["Cal", /Guess for Red/i],
    ["Dee", /Guess for Blue/i],
  ] as const) {
    const p = await browser.newPage();
    phones.push(p);
    await sit(p, name, link, role);
  }
  const [, blue, redPlayer, bluePlayer] = phones;
  await expect(button(host, "Start game")).toBeEnabled();
  await button(host, "Start game").click();
  for (const p of phones) {
    await expect(p.getByText("How a round works")).toBeVisible();
    await expect(p.locator(".example .word")).toHaveText([
      "Moon",
      "Toast",
      "Owl",
      "Piano",
    ]);
    const example = await p.locator(".intro .example").boundingBox();
    const countdown = await p.locator(".lobby-dock").boundingBox();
    expect(example!.y + example!.height).toBeLessThanOrEqual(countdown!.y + 1);
  }
  await snapshot(redPlayer, "instructions");
  await button(redPlayer, "Keep rules open").click();
  const rules = redPlayer.getByRole("dialog", { name: "How to play" });
  await expect(rules).toBeVisible();
  await button(host, "Start now").click();
  await expect(button(blue, "Submit clue")).toBeVisible();
  await expect(redPlayer.locator(".board-wrap .tile")).toHaveCount(16);
  await expect(rules).toBeVisible();
  await button(redPlayer, "Close").click();
  await expect(host.locator(".tile-red")).toHaveCount(5);
  const words = await host.locator(".tile-red .word").allTextContents();
  expect(words).toHaveLength(5);
  await snapshot(host, "operator");
  await redPlayer.reload();
  await expect(redPlayer.locator(".tile-plain")).toHaveCount(16);
  await expect(redPlayer.locator(".tile-red")).toHaveCount(0);
  // Hold the first pick until the second tap is visible, even on a fast network.
  let release!: () => void;
  const firstTap = new Promise<void>((resolve) => {
    release = resolve;
  });
  let writes = 0;
  await redPlayer.route("**/api/room", async (route) => {
    if (
      route.request().postDataJSON()?.action?.type === "pick" &&
      ++writes === 1
    )
      await firstTap;
    await route.continue();
  });
  for (let round = 0; round < 3; round++) {
    await Promise.all(
      [host, blue].map((p) => button(p, "Submit clue").click()),
    );
    await expect(button(redPlayer, "Submit no guesses")).toBeVisible();
    const picks = words.slice(2 * round, 2 * round + 2);
    for (const word of picks) {
      await redPlayer
        .locator("button.tile")
        .filter({ hasText: new RegExp("^" + word + "$") })
        .click();
    }
    if (!round) {
      try {
        await expect(redPlayer.locator(".badge-red")).toHaveCount(2);
        await expect(button(redPlayer, /Saving/)).toBeDisabled();
      } finally {
        release();
      }
      await expect(button(redPlayer, "Submit 2 guesses")).toBeEnabled();
      await redPlayer.reload();
      await expect(redPlayer.locator(".pick-list-red li")).toHaveText(
        picks.map((word) => new RegExp(word)),
      );
    }
    if (!round) await snapshot(redPlayer, "picks");
    await expect(bluePlayer.locator(".badge-red")).toHaveCount(0);
    await button(redPlayer, /Submit \d guess/).click();
    await expect(button(redPlayer, "Edit guesses")).toBeVisible();
    if (!round) {
      await expect(host.getByText("Red has submitted")).toBeVisible();
      await expect(host.locator(".badge-red")).toHaveCount(0);
      await button(redPlayer, "Edit guesses").click();
      await button(redPlayer, "Submit 2 guesses").click();
      await expect(button(redPlayer, "Edit guesses")).toBeVisible();
    }
    await button(bluePlayer, "Submit no guesses").click();
    await button(bluePlayer, "Submit none").click();
    if (round < 2) {
      await expect(button(host, "Next round")).toBeVisible();
      if (round === 0) {
        await snapshot(host, "results");
        await expect(button(blue, "Submit clue")).toBeVisible({
          timeout: 15500,
        });
      } else await button(host, "Next round").click();
    }
  }
  for (const p of phones)
    await expect(p.getByRole("heading", { name: /Red wins/i })).toBeVisible();
  await snapshot(host, "winner");
  await button(host, "Play again").click();
  await button(host, "Start now").click();
  await expect(button(blue, "Submit clue")).toBeVisible();
  await expect(host.locator(".tile")).toHaveCount(16);
  expect(
    (await host.locator(".tile .word").allTextContents()).filter((w) =>
      words.includes(w),
    ),
  ).toEqual([]);
  expect(errors).toEqual([]);
  for (const p of phones.slice(1)) await p.context().close();
});
