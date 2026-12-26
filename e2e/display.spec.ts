import { test, expect, type Page } from "@playwright/test";

test("a room screen hosts without a seat and starts automatically with the timer off", async ({
  page: screen,
  browser,
}, info) => {
  await screen.setViewportSize({ width: 1366, height: 768 });
  await screen.addInitScript(() => {
    // Observe actual Web Audio cues without relying on a physical speaker.
    if (!window.AudioContext || !window.OscillatorNode) return;
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (when) {
      document.body.dataset.chime = "played";
      start.call(this, when);
    };
  });
  const button = (p: Page, name: string) =>
    p.getByRole("button", { name, exact: true });
  await screen.goto("/");
  await button(screen, "Open a room screen").click();
  await expect(screen.locator(".invite-qr svg")).toBeVisible();
  await screen.locator(".invite-qr svg").click();
  await expect(screen.getByRole("dialog")).toBeVisible();
  const enlarged = await screen.locator("dialog .qr-big svg").boundingBox();
  expect(enlarged!.width).toBeGreaterThan(400);
  await screen.keyboard.press("Escape");
  await expect(button(screen, "Guess for Red")).toHaveCount(0);
  const timer = screen.getByRole("switch", { name: "Timer" });
  await expect(timer).toBeChecked();
  await timer.click();
  await expect(timer).not.toBeChecked();
  await expect(screen.getByRole("combobox")).toHaveCount(0);
  const phones = await Promise.all(
    ["Lee", "Karim", "Dee", "Mae"].map(async (name) => {
      const p = await browser.newPage();
      await p.goto(screen.url());
      await p.getByLabel("Your nickname").fill(name);
      await button(p, "Join room").click();
      await expect(p.getByText("Pick your side")).toBeVisible();
      return p;
    }),
  );
  const shuffle = button(screen, "Shuffle teams");
  await shuffle.click();
  await expect(button(screen, "Start game")).toBeEnabled();
  const roster = screen.locator(".sides .person-name");
  const initialSeats = await roster.allTextContents();
  expect(initialSeats).toHaveLength(4);
  await shuffle.click();
  await expect(screen.getByRole("dialog")).toBeVisible();
  await screen.keyboard.press("Escape");
  await expect(screen.getByRole("dialog")).toHaveCount(0);
  await expect(roster).toHaveText(initialSeats);
  await screen.screenshot({
    path: info.outputPath("room.png"),
    fullPage: true,
  });
  await button(screen, "Start game").click();
  await expect(
    screen.getByText("This is the room screen", { exact: true }),
  ).toBeVisible();
  // The Windows WebKit build omits Web Audio. It must still offer visual instructions.
  if (await screen.evaluate(() => Boolean(window.AudioContext)))
    await expect(screen.locator("body")).toHaveAttribute(
      "data-chime",
      "played",
    );
  await button(screen, "Mute sound").click();
  await screen.reload();
  await expect(button(screen, "Mute sound")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(screen.locator(".tile-plain")).toHaveCount(16, {
    timeout: 25000,
  });
  await screen.screenshot({
    path: info.outputPath("public.png"),
    fullPage: true,
  });
  await expect(screen.locator("button.tile")).toHaveCount(0);
  for (const p of phones) await expect(p.locator(".tile")).toHaveCount(16);
  const operators = (
    await Promise.all(
      phones.map(async (p) =>
        (await button(p, "Submit clue").count()) ? p : null,
      ),
    )
  ).filter((p) => p !== null);
  expect(operators).toHaveLength(2);
  for (const p of operators) await button(p, "Submit clue").click();
  const players = phones.filter((p) => !operators.includes(p));
  for (const p of players) {
    await p.locator("button.tile").first().click();
    await button(p, "Submit 1 guess").click();
    if (p === players[0]) {
      await expect(button(p, "Edit guesses")).toBeVisible();
      await expect(screen.locator(".badge-red, .badge-blue")).toHaveCount(0);
    }
  }
  await expect(button(screen, "Next round")).toBeEnabled();
  await expect(screen.locator("body")).not.toHaveAttribute(
    "data-chime",
    "played",
  );
  await Promise.all(phones.map((p) => p.context().close()));
});
