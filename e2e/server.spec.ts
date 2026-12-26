import { randomBytes } from "node:crypto";
import { test, expect } from "@playwright/test";
import type { Action, View } from "../lib/types";

test("server rejects stale locks, duplicate taps and impersonation under concurrent writes", async ({
  request,
}) => {
  const tokens = Array.from({ length: 5 }, () =>
    randomBytes(32).toString("hex"),
  );
  let code: string | undefined = undefined;
  async function post(index: number, fields: object = {}) {
    const response = await request.post("/api/room", {
      data: { token: tokens[index], code, ...fields },
    });
    return (await response.json()) as { room: View; error?: string };
  }
  async function read(i: number, fields: object = {}) {
    const result = await post(i, fields);
    expect(result.error).toBeFalsy();
    return result.room;
  }
  const action = (i: number, base: View, action: Action) =>
    post(i, {
      version: base.version,
      action,
      expected:
        action.type === "lock" || action.type === "pick"
          ? base.picks[action.team]
          : undefined,
    });
  const host = await read(0, { name: "Host" });
  code = host.code;
  const [blue, red, mate] = await Promise.all(
    ["Blue", "Red", "Mate"].map((name, i) => read(i + 1, { name })),
  );
  expect((await post(4)).error).toBeTruthy();
  expect(
    (
      await action(3, mate, {
        type: "seat",
        id: mate.me,
        role: "table",
        team: null,
      })
    ).error,
  ).toBeTruthy();
  for (const [seat, team, role] of [
    [blue, "blue", "operator"],
    [red, "red", "player"],
    [mate, "blue", "player"],
  ] as const) {
    expect(
      (
        await action(0, await read(0), {
          type: "seat",
          id: seat.me,
          team,
          role,
        })
      ).error,
    ).toBeFalsy();
  }
  const start = (await action(0, await read(0), { type: "start" })).room;
  expect(start.phase).toBe("clues");
  expect(start.board.every((t) => t.kind)).toBeTruthy();
  const player = await read(2);
  expect(player.board.some((t) => "kind" in t)).toBeFalsy();
  expect((await action(2, player, { type: "takeHost" })).error).toBeTruthy();
  const clues = await Promise.all(
    [0, 1].map((i) => action(i, start, { type: "clue", count: 2, text: "" })),
  );
  expect(clues.every((r) => !r.error)).toBeTruthy();
  const picks = await read(2);
  expect(picks.phase).toBe("picks");
  const tap = () => action(2, picks, { type: "pick", team: "red", index: 2 });
  const double = await Promise.all([tap(), tap()]);
  expect(double.filter((r) => r.error)).toHaveLength(1);
  expect((await read(2)).picks.red).toEqual([2]);
  expect((await read(3)).picks.red).toEqual([]);
  expect(
    (await action(2, picks, { type: "lock", team: "red" })).error,
  ).toBeTruthy();
  const latest = await read(2);
  const locks = await Promise.all([
    action(2, latest, { type: "lock", team: "red" }),
    action(3, latest, { type: "lock", team: "blue" }),
  ]);
  expect(locks.every((r) => !r.error)).toBeTruthy();
  expect((await read(0)).phase).toBe("reveal");
  expect((await tap()).error).toBeTruthy();
});
