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
  expect(host.seats[0].role).toBe("spectator");
  const [blue, red, mate] = await Promise.all(
    ["Blue", "Red", "Mate"].map((name, i) => read(i + 1, { name })),
  );
  expect((await post(4)).error).toBeTruthy();
  const teammate = await read(4, { name: "Teammate" });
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
    [host, "red", "operator"],
    [blue, "blue", "operator"],
    [red, "red", "player"],
    [mate, "blue", "player"],
    [teammate, "red", "player"],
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
  const intro = (await action(0, await read(0), { type: "start" })).room;
  expect(intro.phase).toBe("intro");
  expect(intro.board).toEqual([]);
  const start = (await action(0, intro, { type: "begin" })).room;
  expect(start.phase).toBe("clues");
  const lateStart = await action(0, intro, { type: "begin" });
  expect(lateStart.error).toBeFalsy();
  expect(lateStart.room.version).toBe(start.version);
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
  expect(double.find((r) => r.error)?.error).toContain(picks.board[2].word);
  expect((await read(2)).picks.red).toEqual([2]);
  expect((await read(3)).picks.red).toEqual([]);
  expect(
    (await action(2, picks, { type: "lock", team: "red" })).error,
  ).toBeTruthy();
  const undo = { type: "pick", team: "red", index: 2 } as const;
  const single = await read(2);
  const empty = (await action(2, single, undo)).room;
  expect(empty.picks.red).toEqual([]);
  const additions = await Promise.all([
    action(2, empty, { type: "pick", team: "red", index: 3 }),
    action(4, empty, { type: "pick", team: "red", index: 4 }),
  ]);
  expect(additions.every((r) => !r.error)).toBeTruthy();
  const latest = await read(2);
  for (const op of [0, 1]) {
    const privateView = await read(op);
    expect(privateView.picks.red).toEqual([]);
    expect(privateView.nominations.red).toEqual([]);
  }
  expect([...latest.picks.red].sort()).toEqual([3, 4]);
  expect((await read(4)).picks.red).toEqual(latest.picks.red);
  expect(latest.nominations.red).toEqual(
    latest.picks.red.map((i) => (i === 3 ? red.me : teammate.me)),
  );
  expect((await action(2, single, undo)).error).toBeTruthy();
  const full = await action(2, empty, { type: "pick", team: "red", index: 5 });
  expect(full.error).toContain(picks.board[5].word);
  expect(full.room.picks.red).toEqual(latest.picks.red);
  const locks = await Promise.all([
    action(2, latest, { type: "lock", team: "red" }),
    action(3, latest, { type: "lock", team: "blue" }),
  ]);
  expect(locks.every((r) => !r.error)).toBeTruthy();
  expect((await read(0)).phase).toBe("reveal");
  expect((await read(0)).picks.red).toEqual(latest.picks.red);
  expect((await tap()).error).toBeTruthy();
});
