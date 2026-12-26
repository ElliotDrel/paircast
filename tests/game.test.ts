import assert from "node:assert/strict";
import test from "node:test";
import { act, create, join, view, type Game } from "../lib/game";
import {
  defaults,
  teams,
  type Action,
  type Kind,
  type Options,
  type Team,
} from "../lib/types";

function send(g: Game, id: string, a: Action, now = 1000) {
  act(g, id, a, now);
}

function reject(g: Game, id: string, a: unknown, now = 1000) {
  const snapshot = structuredClone(g);
  assert.throws(
    () => send(g, id, a as Action, now),
    (e) => e instanceof Error && !(e instanceof TypeError),
  );
  assert.deepEqual(g, snapshot);
}

function lobby(table = false) {
  const g = create("R", " Robin ");
  send(g, "R", { type: "seat", id: "R", role: "operator", team: "red" });
  for (const id of ["B", "watch", ...(table ? ["desk"] : ["red", "blue"])])
    join(g, id, id);
  send(g, "B", { type: "seat", id: "B", role: "operator", team: "blue" });
  if (table)
    send(g, "R", { type: "seat", id: "desk", role: "table", team: null });
  else
    for (const team of teams)
      send(g, team, { type: "seat", id: team, team, role: "player" });
  return g;
}

function game(options: Partial<Options> = {}, table = false) {
  const g = lobby(table);
  send(g, "R", { type: "settings", options: { ...defaults, ...options } });
  send(g, "R", { type: "start" });
  send(g, "R", { type: "begin" });
  return g;
}

function clue(g: Game, id: string, count: number, text = "") {
  send(g, id, { type: "clue", count, text });
}

function tile(g: Game, kind: Kind, offset = 0) {
  const i = g.board.indexOf(g.board.filter((t) => t.kind === kind)[offset]);
  assert.ok(i >= 0);
  return i;
}

function pick(g: Game, team: Team, index: number, id: string = team) {
  send(g, id, { type: "pick", team, index });
}

function lock(g: Game, team: Team, id: string = team) {
  send(g, id, { type: "lock", team });
}

function play(g: Game, red: number[], blue: number[], reverse = false) {
  clue(g, "R", red.length || 1);
  clue(g, "B", blue.length || 1);
  for (const i of red) pick(g, "red", i);
  for (const i of blue) pick(g, "blue", i);
  lock(g, reverse ? "blue" : "red");
  assert.equal(g.phase, "picks");
  lock(g, reverse ? "red" : "blue");
}

test("host defaults, seat exclusivity, readiness and handoff", () => {
  const g = create("a", "  Ada  ");
  assert.deepEqual(g.seats[0], {
    id: "a",
    name: "Ada",
    team: null,
    role: "spectator",
  });
  send(g, "a", { type: "seat", id: "a", role: "operator", team: "red" });
  assert.throws(() => join(g, "a", "Duplicate"));
  assert.throws(() => join(g, "b", "  "));
  assert.throws(() => join(g, "b", " ada "));
  assert.throws(() => view(g, "missing"));
  join(g, "b", "Bob");
  reject(g, "b", { type: "seat", id: "a", role: "spectator", team: null });
  reject(g, "b", { type: "seat", id: "b", role: "operator", team: "red" });
  send(g, "a", { type: "seat", id: "b", role: "operator", team: "blue" });
  assert.equal(view(g, "a").canStart, false);
  reject(g, "a", { type: "start" });
  join(g, "c", "Chris");
  reject(g, "c", { type: "seat", id: "c", role: "table", team: null });
  send(g, "a", { type: "seat", id: "c", role: "table", team: null });
  reject(g, "a", { type: "seat", id: "a", role: "table", team: null });
  assert.equal(view(g, "a").canStart, true);
  reject(g, "b", { type: "remove", id: "a" });
  send(g, "a", { type: "leave" });
  assert.equal(g.host, "b");
  send(g, "b", { type: "remove", id: "c" });
  send(g, "b", { type: "leave" });
  join(g, "d", "D");
  assert.equal(g.host, "d");
});

test("only the host can reassign a pass-around device", () => {
  const g = lobby(true);
  const change = {
    type: "seat",
    id: "desk",
    role: "player",
    team: "blue",
  } as const;
  reject(g, "desk", change);
  reject(g, "desk", { ...change, role: "spectator", team: null });
  assert.equal(view(g, "desk").canStart, true);
  send(g, "R", change);
  assert.equal(view(g, "desk").canStart, false);
  assert.equal(g.seats.find((s) => s.id === "desk")?.role, "player");
});

test("shuffle balances the roster while preserving the shared table", () => {
  const g = lobby(true);
  for (const id of ["1", "2", "3", "4"]) join(g, id, id);
  reject(g, "watch", { type: "randomize" });
  send(g, "R", { type: "randomize" });
  assert.equal(g.seats.find((s) => s.id === "desk")?.role, "table");
  for (const team of teams) {
    assert.equal(
      g.seats.filter((s) => s.team === team && s.role === "operator").length,
      1,
    );
    assert.ok(g.seats.filter((s) => s.team === team).length >= 3);
  }
});

test("untrusted JSON and illegal options are rejected atomically", () => {
  const g = lobby();
  for (const a of [
    null,
    [],
    1,
    {},
    { type: "__proto__" },
    { type: "settings", options: null },
    { type: "seat", id: "R", role: "table", team: "blue" },
    { type: "seat", id: "B", role: "admin", team: null },
    { type: "seat", id: "R", role: "player", team: "constructor" },
  ])
    reject(g, "R", a);
  for (const o of [
    { rows: 2 },
    { cols: 7 },
    { rows: 3.5 },
    { targets: 1 },
    { targets: 8 },
    { shared: 5 },
    { hazards: -1 },
    { hazards: 4 },
    { typed: 1 },
    { seconds: 14 },
    { seconds: 601 },
    { seconds: "30" },
    { seconds: 15.1 },
    { rows: 3, cols: 3 },
  ])
    reject(g, "R", { type: "settings", options: { ...defaults, ...o } });
  reject(g, "B", { type: "settings", options: defaults });
  reject(g, "missing", { type: "takeHost" });
});

test("board dimensions, counts, uniqueness and clean JSON round trip", () => {
  for (const g of [
    game(),
    game({ rows: 3, cols: 3, targets: 2, shared: 4, seconds: 15 }),
    game({ rows: 4, cols: 5, targets: 6 }),
    game({ rows: 6, cols: 6, targets: 16, hazards: 3, seconds: 600 }),
  ]) {
    const { rows, cols, targets, hazards, shared } = g.options;
    assert.equal(new Set(g.board.map((t) => t.word)).size, rows * cols);
    if (cols === 6) assert.ok(g.board.every((t) => t.word.length <= 6));
    if (cols === 5) assert.ok(g.board.every((t) => t.word.length <= 7));
    for (const [kind, n] of Object.entries({
      red: targets,
      blue: targets,
      hazards,
      shared,
    }))
      assert.equal(
        g.board.filter((t) => t.kind === (kind === "hazards" ? "hazard" : kind))
          .length,
        n,
      );
    assert.deepEqual(JSON.parse(JSON.stringify(g)), g);
    assert.ok(!("previous" in view(g, "watch")));
  }
});

test("every legal board mix can be played to completion", () => {
  const g = lobby();
  const sizes = [3, 4, 5, 6];
  for (const rows of sizes)
    for (const cols of sizes)
      for (let shared = 0; shared <= 4; shared++)
        for (let hazards = 0; hazards <= 3; hazards++) {
          const spare = rows * cols - shared - hazards;
          for (let targets = 2; targets * 2 <= spare; targets++) {
            const mix = { rows, cols, shared, hazards, targets };
            for (const seconds of [0, 15, 30, 45, 60, 90, 120, 180, 300, 600])
              for (const typed of [true, false]) {
                const options = { ...mix, seconds, typed };
                send(g, "R", { type: "settings", options });
                assert.deepEqual(g.options, options);
              }
            send(g, "R", { type: "start" });
            send(g, "R", { type: "begin" });
            const indices = (kind: Kind) =>
              g.board.flatMap((t, i) => (t.kind === kind ? [i] : []));
            assert.equal(indices("neutral").length, spare - targets * 2);
            assert.equal(indices("shared").length, shared);
            assert.equal(indices("hazard").length, hazards);
            play(g, indices("red"), indices("blue"));
            assert.equal(g.winner, "draw");
            send(g, "R", { type: "lobby" });
          }
        }
});

test("live seats frozen, midgame spectators and host recovery", () => {
  const g = game();
  join(g, "late", "Late");
  assert.equal(g.seats.at(-1)?.role, "spectator");
  for (const a of [
    { type: "leave" },
    { type: "randomize" },
    { type: "start" },
    { type: "next" },
    { type: "settings", options: defaults },
    { type: "remove", id: "watch" },
    { type: "seat", id: "late", team: "blue", role: "player" },
  ])
    reject(g, "R", a);
  send(g, "late", { type: "takeHost" });
  reject(g, "R", { type: "lobby" });
  send(g, "late", { type: "lobby" });
  assert.deepEqual(g.board, []);
  assert.equal(g.phase, "lobby");
  assert.equal(g.round, 0);
});

test("the host can replace a missing operator without resetting the board", () => {
  const g = game();
  const replacement = { type: "replace", id: "B", with: "watch" } as const;
  reject(g, "red", replacement);
  reject(g, "R", { ...replacement, with: "red" });
  clue(g, "R", 1);
  send(g, "R", replacement);
  assert.ok(view(g, "B").board.every((tile) => !tile.kind));
  assert.deepEqual(view(g, "watch").board, g.board);
  reject(g, "B", { type: "clue", count: 1, text: "" });
  clue(g, "watch", 1);
  assert.equal(g.phase, "picks");
  send(g, "R", { type: "replace", id: "blue", with: "B" });
  reject(g, "blue", { type: "lock", team: "blue" });
  lock(g, "blue", "B");
  lock(g, "red");
  assert.equal(g.phase, "reveal");
});

test("private operator keys, independent typed clues and immutable commitments", () => {
  const g = game({ typed: true, shared: 1 });
  assert.deepEqual(view(g, "B").board, g.board);
  for (const id of ["red", "blue", "watch"])
    assert.ok(view(g, id).board.every((t) => !("kind" in t)));
  for (const count of [0, -1, 7, 1.5, "1"])
    reject(g, "R", { type: "clue", count, text: "A" });
  for (const text of ["  ", 42, null, "a".repeat(100)])
    reject(g, "R", { type: "clue", count: 1, text });
  reject(g, "red", { type: "clue", count: 1, text: "A" });
  clue(g, "R", 6, "  Tree ");
  reject(g, "R", { type: "clue", count: 2, text: "B" });
  assert.equal(view(g, "R").clues.red?.text, "Tree");
  for (const id of ["B", "red", "watch"])
    assert.equal(view(g, id).clues.red, null);
  clue(g, "B", 1, "River");
  assert.deepEqual(view(g, "watch").clues, g.clues);
});

test("ordered team edits keep authors aligned, hide picks and freeze locks", () => {
  const g = lobby();
  join(g, "mate", "Mate");
  send(g, "mate", { type: "seat", id: "mate", team: "red", role: "player" });
  send(g, "R", { type: "start" });
  send(g, "R", { type: "begin" });
  clue(g, "B", 1);
  clue(g, "R", 2);
  const a = { type: "pick", team: "red", index: 0 };
  for (const id of ["watch", "R", "B", "blue"]) reject(g, id, a);
  for (const index of [-1, 16, "1", 0.1]) reject(g, "red", { ...a, index });
  reject(g, "red", { ...a, team: "__proto__" });
  pick(g, "red", 0);
  pick(g, "red", 1, "mate");
  reject(g, "red", { ...a, index: 2 });
  pick(g, "red", 0, "mate");
  pick(g, "red", 0);
  assert.deepEqual(view(g, "R").picks.red, []);
  assert.deepEqual(view(g, "mate").nominations.red, ["mate", "red"]);
  lock(g, "red", "mate");
  reject(g, "red", a);
  reject(g, "red", { type: "lock", team: "red" });
  for (const id of ["blue", "R", "B", "watch"]) {
    assert.deepEqual(view(g, id).picks.red, []);
    assert.deepEqual(view(g, id).nominations.red, []);
  }
  lock(g, "blue");
  assert.deepEqual(view(g, "watch").picks.red, [1, 0]);
});

test("a new shared table inherits the pending lists without the operator key", () => {
  const g = game({}, true);
  clue(g, "R", 1);
  clue(g, "B", 1);
  pick(g, "red", tile(g, "red"), "desk");
  send(g, "R", { type: "replace", id: "desk", with: "watch" });
  assert.deepEqual(view(g, "desk").picks.red, []);
  assert.deepEqual(view(g, "watch").picks.red, g.picks.red);
  assert.ok(view(g, "watch").board.every((t) => !t.kind));
  reject(g, "desk", { type: "lock", team: "red" });
  for (const team of teams) lock(g, team, "watch");
  assert.equal(g.score.red, 1);
});

test("shared device can play both sides without seeing the key", () => {
  const g = game({}, true);
  clue(g, "R", 1);
  clue(g, "B", 1);
  for (const t of teams) {
    pick(g, t, tile(g, t), "desk");
    lock(g, t, "desk");
  }
  assert.deepEqual(g.score, { red: 1, blue: 1 });
  assert.equal(view(g, "desk").board.filter((t) => t.kind).length, 2);
});

test("opponent scores once and stops the list, neutral stops without scoring", () => {
  const g = game();
  const r = tile(g, "red"),
    b = tile(g, "blue"),
    n = tile(g, "neutral");
  const copy = structuredClone(g);
  for (const state of [g, copy]) play(state, [b, r], [b, n, r], state === copy);
  assert.deepEqual(g, copy);
  assert.deepEqual(g.score, { red: 0, blue: 1 });
  assert.equal(g.board[n].claimed, "spent");
  assert.ok(g.log[0].includes(`Red stopped at ${g.board[b].word} (Blue word)`));
  assert.ok(g.log[0].includes(`Blue stopped at ${g.board[n].word} (neutral)`));
  assert.equal(g.board[r].claimed, undefined);
  reject(g, "B", { type: "next" });
  send(g, "R", { type: "next" });
  reject(g, "B", { type: "clue", count: 5, text: "" });
  clue(g, "B", 4);
  clue(g, "R", 1);
  reject(g, "red", { type: "pick", team: "red", index: b });
  assert.equal(g.round, 2);
});

test("hazard after a stop cancels the entire list, preserving the other team's shared point", () => {
  const g = game({ shared: 1 });
  const s = tile(g, "shared"),
    h = tile(g, "hazard"),
    r = tile(g, "red");
  play(g, [r, s, tile(g, "neutral"), h], [s]);
  assert.deepEqual(g.score, { red: 0, blue: 1 });
  assert.equal(g.board[h].claimed, "spent");
  assert.equal(g.board[r].claimed, undefined);
  assert.match(g.log[0], /Red hit a hazard/);
});

test("shared ties consume one tile, stopped picks cannot block a shared claim", () => {
  const g = game({ shared: 2 });
  const a = tile(g, "shared"),
    b = tile(g, "shared", 1);
  play(g, [a, tile(g, "neutral"), b], [b, a]);
  assert.equal(g.board[a].claimed, "spent");
  assert.ok(g.log[0].includes(`${g.board[a].word} tied, no points`));
  assert.equal(g.board[b].claimed, "blue");
  assert.deepEqual(g.score, { red: 0, blue: 1 });
});

test("simultaneous finish resolves all points, draw or higher score, rematch avoids repeats", () => {
  for (const extra of [false, true]) {
    const g = game({ targets: 2, shared: 1 });
    const old = new Set(g.board.map((t) => t.word));
    play(
      g,
      [
        tile(g, "red"),
        tile(g, "red", 1),
        ...(extra ? [tile(g, "shared")] : []),
      ],
      [tile(g, "blue"), tile(g, "blue", 1)],
    );
    assert.equal(g.phase, "over");
    assert.equal(g.winner, extra ? "red" : "draw");
    assert.deepEqual(view(g, "watch").board, g.board);
    if (!extra) {
      send(g, "R", { type: "leave" });
      assert.equal(g.host, "B");
      continue;
    }
    send(g, "R", { type: "start" });
    assert.ok(g.board.every((t) => !old.has(t.word)));
    assert.equal(g.winner, null);
    assert.deepEqual(g.score, { red: 0, blue: 0 });
    assert.deepEqual(g.log, []);
  }
});

test("timers enforce exact deadlines, pass missing clue and auto-lock picks", () => {
  const g = game({ seconds: 15 });
  assert.equal(g.deadline, 16000);
  clue(g, "R", 1);
  send(g, "watch", { type: "tick" }, 15999);
  assert.equal(g.phase, "clues");
  reject(g, "B", { type: "clue", count: 1, text: "" }, 16000);
  send(g, "watch", { type: "tick" }, 16000);
  assert.equal(g.deadline, 31000);
  assert.deepEqual(g.ready, { red: false, blue: true });
  reject(g, "blue", { type: "lock", team: "blue" }, 17000);
  send(g, "red", { type: "pick", team: "red", index: tile(g, "red") }, 17000);
  send(g, "watch", { type: "tick" }, 31000);
  assert.equal(g.score.red, 1);
  assert.equal(g.deadline, 41000);
  send(g, "R", { type: "next" }, 32000);
  send(g, "R", { type: "tick" }, 47000);
  assert.equal(g.phase, "reveal");
  assert.match(g.log[0], /Round 2/);
  assert.equal(g.log.length, 2);
});

test("untimed decisions still advance automatically after a reveal", () => {
  const g = game({ seconds: 0 });
  send(g, "watch", { type: "tick" }, 900000);
  play(g, [], []);
  assert.equal(g.phase, "reveal");
  assert.deepEqual(g.score, { red: 0, blue: 0 });
  send(g, "watch", { type: "tick" }, 11000);
  assert.equal(g.phase, "clues");
  assert.equal(g.round, 2);
  assert.equal(g.deadline, null);
});

test("a dedicated public screen remains public through shuffle, intro and private decisions", () => {
  const g = create("display", "Room screen", true);
  for (const name of ["A", "B", "C", "D"]) join(g, name, name);
  reject(g, "display", {
    type: "seat",
    id: "display",
    role: "operator",
    team: "red",
  });
  send(g, "display", { type: "randomize" });
  assert.equal(g.seats[0].role, "display");
  send(g, "display", { type: "start" });
  assert.equal(g.phase, "intro");
  assert.equal(g.deadline, 21000);
  for (const s of g.seats) assert.deepEqual(view(g, s.id).board, []);
  const operators = g.seats.filter((s) => s.role === "operator");
  const player = g.seats.find((s) => s.role === "player")!;
  reject(g, operators[0].id, { type: "clue", count: 1, text: "" });
  reject(g, player.id, { type: "begin" });
  send(g, player.id, { type: "tick" }, 21000);
  assert.equal(g.phase, "clues");
  assert.equal(g.deadline, 81000);
  for (const s of operators)
    send(g, s.id, { type: "clue", count: 1, text: "" }, 22000);
  send(g, player.id, { type: "pick", team: player.team!, index: 0 }, 23000);
  const screen = view(g, "display");
  assert.ok(screen.board.every((tile) => !tile.kind));
  assert.deepEqual(screen.picks, { red: [], blue: [] });
  assert.deepEqual(screen.nominations, { red: [], blue: [] });
  reject(g, "display", { type: "lock", team: player.team });
});

test("only the submitting role can reopen its side before the other team finishes", () => {
  const g = game({ typed: true });
  const edit = { type: "edit", team: "red" } as const;
  clue(g, "R", 1, "Fishing");
  for (const id of ["B", "red", "watch"]) reject(g, id, edit);
  send(g, "R", edit);
  assert.equal(view(g, "R").clues.red?.text, "Fishing");
  assert.equal(view(g, "red").clues.red, null);
  clue(g, "R", 3, "Water");
  clue(g, "B", 1, "Moon");
  assert.equal(g.clues.red?.count, 3);
  reject(g, "R", edit);
  pick(g, "red", 0);
  lock(g, "red");
  for (const id of ["R", "blue", "watch"]) reject(g, id, edit);
  send(g, "red", edit);
  pick(g, "red", 1);
  lock(g, "red");
  lock(g, "blue");
  reject(g, "red", edit);
  assert.deepEqual(view(g, "R").picks.red, [0, 1]);
});

test("a withdrawn clue stays private on timeout and the skipped team cannot reopen", () => {
  const g = game({ seconds: 15, typed: true });
  clue(g, "R", 1, "Secret");
  send(g, "R", { type: "edit", team: "red" });
  clue(g, "B", 1, "River");
  send(g, "watch", { type: "tick" }, 16000);
  assert.equal(g.phase, "picks");
  assert.equal(g.clues.red, null);
  reject(g, "red", { type: "edit", team: "red" }, 16001);
});
