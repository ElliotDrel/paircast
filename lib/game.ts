import { deal, shuffle } from "./deck";
import {
  defaults,
  teams,
  type Action,
  type Kind,
  type Options,
  type Team,
  type Tile,
  type View,
} from "./types";

type PublicGame = Omit<View, "code" | "id" | "version" | "canTakeHost">;
export type Game = Omit<PublicGame, "me" | "reason" | "canStart" | "board"> & {
  board: (Tile & { kind: Kind })[];
  previous: string[];
};

function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

function clean(value: string, limit: number) {
  check(typeof value === "string", "Enter text.");
  const text = value.trim().replace(/\s+/g, " ");
  check(
    text.length <= limit && !/[\x00-\x1f\x7f]/.test(text),
    `Use up to ${limit} printable characters.`,
  );
  return text;
}

function settings(o: Options): Options {
  const range = (n: number, low: number, high: number) =>
    Number.isInteger(n) && n >= low && n <= high;
  check(
    o &&
      range(o.rows, 3, 6) &&
      range(o.cols, 3, 6) &&
      range(o.shared, 0, 4) &&
      range(o.hazards, 0, 3) &&
      range(o.targets, 2, (o.rows * o.cols - o.shared - o.hazards) / 2) &&
      (o.seconds === 0 || range(o.seconds, 15, 600)) &&
      typeof o.typed === "boolean",
    "Check the settings. All tiles must fit on the board.",
  );
  const { rows, cols, targets, shared, hazards, seconds, typed } = o;
  return { rows, cols, targets, shared, hazards, seconds, typed };
}

function roundState(): Pick<Game, "clues" | "ready" | "picks" | "nominations"> {
  return {
    clues: { red: null, blue: null },
    ready: { red: false, blue: false },
    picks: { red: [], blue: [] },
    nominations: { red: [], blue: [] },
  };
}

export function create(id: string, name: string, display = false): Game {
  const g: Game = {
    host: id,
    seats: [],
    options: { ...defaults },
    phase: "lobby",
    round: 0,
    board: [],
    previous: [],
    score: { red: 0, blue: 0 },
    ...roundState(),
    deadline: null,
    log: [],
    winner: null,
  };
  join(g, id, name);
  if (display) g.seats[0].role = "display";
  return g;
}

export function join(g: Game, id: string, name: string) {
  check(
    typeof id === "string" && id.trim() && !g.seats.some((s) => s.id === id),
    "Invalid seat.",
  );
  name = clean(name, 16);
  check(name, "Enter a nickname.");
  check(g.seats.length < 32, "This room is full.");
  check(
    !g.seats.some((s) => s.name.toLowerCase() === name.toLowerCase()),
    "That nickname is taken. Try another.",
  );
  g.seats.push({ id, name, role: "spectator", team: null });
  if (!g.host) g.host = id;
}

function seat(g: Game, id: string) {
  const result = g.seats.find((s) => s.id === id);
  check(result, "Seat not found.");
  return result;
}

function reason(g: Game) {
  if (
    !teams.every((t) =>
      g.seats.some((s) => s.team === t && s.role === "operator"),
    )
  )
    return "Seat one operator per team.";
  if (
    !g.seats.some((s) => s.role === "table") &&
    !teams.every((t) =>
      g.seats.some((s) => s.team === t && s.role === "player"),
    )
  )
    return "Seat a player per team or use a shared table.";
  return "";
}

function start(g: Game, now: number) {
  g.board = deal(g.options, g.previous);
  g.previous = g.board.map((tile) => tile.word);
  Object.assign(g, roundState());
  g.phase = "intro";
  g.deadline = now + 20_000;
  g.score = { red: 0, blue: 0 };
  g.round = 0;
  g.log = [];
  g.winner = null;
}

function remaining(g: Game, team: Team) {
  return g.board.filter(
    (tile) => !tile.claimed && (tile.kind === team || tile.kind === "shared"),
  ).length;
}

function timedPhase(g: Game, phase: "clues" | "picks", now: number) {
  g.phase = phase;
  g.deadline = g.options.seconds ? now + 1000 * g.options.seconds : null;
}

function nextRound(g: Game, now: number) {
  Object.assign(g, roundState());
  g.round++;
  timedPhase(g, "clues", now);
}

function beginPicks(g: Game, now: number) {
  timedPhase(g, "picks", now);
  for (const t of teams) {
    if (!g.ready[t]) g.clues[t] = null;
    g.ready[t] = !g.clues[t];
  }
  if (g.ready.red && g.ready.blue) resolve(g, now);
}

function resolve(g: Game, now: number) {
  // Trace each list independently. Only effective picks participate in collisions.
  const hits = new Map<number, Team[]>();
  const notes: string[] = [];
  for (const t of teams) {
    const name = t === "red" ? "Red" : "Blue";
    const picks = g.picks[t];
    const hazards = picks.filter((i) => g.board[i].kind === "hazard");
    if (hazards.length) {
      for (const i of hazards) g.board[i].claimed = "spent";
      notes.push(`${name} hit a hazard`);
      continue;
    }
    if (!picks.length) notes.push(`${name} passed`);
    for (const i of picks) {
      hits.set(i, [...(hits.get(i) ?? []), t]);
      const { kind, word } = g.board[i];
      if (kind !== t && kind !== "shared") {
        const reason =
          kind === "neutral"
            ? "neutral"
            : kind === "red"
              ? "Red word"
              : "Blue word";
        notes.push(`${name} stopped at ${word} (${reason})`);
        break;
      }
    }
  }
  const before = { ...g.score };
  for (const [i, pickers] of hits) {
    const tile = g.board[i];
    if (tile.kind === "shared" && pickers.length > 1)
      notes.push(`${tile.word} tied, no points`);
    tile.claimed =
      tile.kind === "shared"
        ? pickers.length === 1
          ? pickers[0]
          : "spent"
        : tile.kind === "neutral" || tile.kind === "hazard"
          ? "spent"
          : tile.kind;
    if (tile.claimed !== "spent") g.score[tile.claimed]++;
  }
  const { red, blue } = g.score;
  const summary = [
    `Round ${g.round} · Red +${red - before.red}, Blue +${blue - before.blue}`,
    ...notes,
  ];
  g.log.unshift(summary.join(" · "));
  g.log = g.log.slice(0, 12);
  g.deadline = now + 10_000;
  g.phase = "reveal";
  if (Math.max(red, blue) >= g.options.targets) {
    g.deadline = null;
    g.phase = "over";
    g.winner = red === blue ? "draw" : red > blue ? "red" : "blue";
  }
}

export function act(g: Game, id: string, action: Action, now: number): void {
  const me = seat(g, id);
  check(
    action && typeof action === "object" && !Array.isArray(action),
    "Invalid action.",
  );
  check(Number.isSafeInteger(now), "Invalid time.");
  const host = id === g.host;
  const idle = g.phase === "lobby" || g.phase === "over";
  const expired = g.deadline !== null && now >= g.deadline;
  switch (action.type) {
    case "replace": {
      check(host && !idle, "Only the host can replace someone during play.");
      const outgoing = seat(g, action.id);
      const incoming = seat(g, action.with);
      check(
        outgoing.role !== "spectator" &&
          outgoing.role !== "display" &&
          incoming.role === "spectator",
        "Choose a player and a watcher.",
      );
      incoming.role = outgoing.role;
      incoming.team = outgoing.team;
      outgoing.role = "spectator";
      outgoing.team = null;
      return;
    }
    case "takeHost": // The API checks host inactivity.
      g.host = id;
      return;
    case "leave":
    case "remove": {
      check(
        idle && (action.type === "leave" || host),
        "Cannot remove this seat now.",
      );
      const target = action.type === "remove" ? seat(g, action.id) : me;
      g.seats.splice(g.seats.indexOf(target), 1);
      if (target.id === g.host) g.host = g.seats[0]?.id ?? "";
      return;
    }
    case "lobby":
      check(host, "Only the host can return to the lobby.");
      Object.assign(g, roundState(), {
        phase: "lobby",
        deadline: null,
        board: [],
        score: { red: 0, blue: 0 },
        round: 0,
        winner: null,
        log: [],
      });
      return;
    case "seat": {
      check(
        g.phase === "lobby" && (host || action.id === id),
        "Cannot change this seat now.",
      );
      const target = seat(g, action.id);
      check(target.role !== "display", "The room screen stays public.");
      const { role, team } = action;
      check(
        host || (target.role !== "table" && role !== "table"),
        "Only the host can change the pass-around device.",
      );
      check(
        role === "operator" || role === "player"
          ? teams.includes(team as Team)
          : (role === "table" || role === "spectator") && team === null,
        "Invalid role or team.",
      );
      check(
        !g.seats.some(
          (s) =>
            s !== target &&
            (role === "table" || role === "operator") &&
            s.role === role &&
            s.team === team,
        ),
        "That seat is taken.",
      );
      Object.assign(target, { role, team });
      return;
    }
    case "randomize": {
      check(
        host && g.phase === "lobby",
        "Only the lobby host can shuffle seats.",
      );
      const roster = shuffle(
        g.seats.filter((s) => s.role !== "table" && s.role !== "display"),
      );
      roster.forEach((s, i) => {
        s.role = i < 2 ? "operator" : "player";
        s.team = teams[i % 2];
      });
      return;
    }
    case "settings":
      check(
        host && g.phase === "lobby",
        "Only the lobby host can change settings.",
      );
      g.options = settings(action.options);
      return;
    case "start": {
      check(host && idle, "Cannot start now.");
      const problem = reason(g);
      check(!problem, problem);
      start(g, now);
      return;
    }
    case "begin":
    case "next": {
      check(
        host && g.phase === (action.type === "begin" ? "intro" : "reveal"),
        "Cannot start now.",
      );
      nextRound(g, now);
      return;
    }
    case "tick":
      if (!expired) return;
      if (g.phase === "intro" || g.phase === "reveal") nextRound(g, now);
      else if (g.phase === "clues") beginPicks(g, now);
      else if (g.phase === "picks") {
        g.ready = { red: true, blue: true };
        resolve(g, now);
      }
      return;
    case "edit": {
      const t = action.team;
      check(
        !expired && teams.includes(t) && g.ready[t] && g.clues[t],
        "Nothing to edit.",
      );
      const canEdit =
        g.phase === "clues"
          ? me.role === "operator" && me.team === t
          : g.phase === "picks" &&
            (me.role === "table" || (me.role === "player" && me.team === t));
      check(canEdit, "You cannot change that submission.");
      g.ready[t] = false;
      return;
    }
    case "clue": {
      const t = me.team;
      check(
        !expired &&
          g.phase === "clues" &&
          me.role === "operator" &&
          t &&
          !g.ready[t],
        "Cannot submit a clue now.",
      );
      const { count } = action;
      check(
        Number.isInteger(count) && count >= 1 && count <= remaining(g, t),
        "Invalid clue count.",
      );
      const text = clean(action.text === undefined ? "" : action.text, 40);
      check(!g.options.typed || text, "Enter a clue.");
      g.clues[t] = { count, text };
      g.ready[t] = true;
      if (g.ready.red && g.ready.blue) beginPicks(g, now);
      return;
    }
    case "pick":
    case "lock": {
      const t = action.team;
      check(
        !expired &&
          g.phase === "picks" &&
          teams.includes(t) &&
          !g.ready[t] &&
          (me.role === "table" || (me.role === "player" && me.team === t)),
        "Cannot pick for this team now.",
      );
      if (action.type === "lock") {
        g.ready[t] = true;
        if (g.ready.red && g.ready.blue) resolve(g, now);
        return;
      }
      const i = action.index;
      check(
        Number.isInteger(i) &&
          i >= 0 &&
          i < g.board.length &&
          !g.board[i].claimed,
        "Choose an available tile.",
      );
      const pos = g.picks[t].indexOf(i);
      if (pos >= 0) {
        g.picks[t].splice(pos, 1);
        g.nominations[t].splice(pos, 1);
      } else {
        check(
          g.picks[t].length < (g.clues[t]?.count ?? 0),
          "Clue limit reached.",
        );
        g.picks[t].push(i);
        g.nominations[t].push(id);
      }
      return;
    }
    default:
      throw new Error("Invalid action.");
  }
}

export function view(g: Game, id: string): PublicGame {
  const me = seat(g, id);
  const {
    host,
    seats,
    options,
    phase,
    round,
    board,
    score,
    clues,
    ready,
    picks,
    nominations,
    deadline,
    log,
    winner,
  } = g;
  const problem = reason(g);
  const result: PublicGame = structuredClone({
    host,
    seats,
    options,
    phase,
    round,
    board,
    score,
    clues,
    ready,
    picks,
    nominations,
    deadline,
    log,
    winner,
    me: id,
    reason: problem,
    canStart: !problem && (g.phase === "lobby" || g.phase === "over"),
  });
  if (g.phase === "intro") result.board = [];
  if (me.role !== "operator" && g.phase !== "over") {
    for (const tile of result.board) if (!tile.claimed) delete tile.kind;
  }
  for (const t of teams) {
    if (g.phase === "clues" && !(me.role === "operator" && me.team === t))
      result.clues[t] = null;
    if (
      g.phase === "picks" &&
      me.role !== "table" &&
      !(me.role === "player" && me.team === t)
    ) {
      result.picks[t] = [];
      result.nominations[t] = [];
    }
  }
  return result;
}
