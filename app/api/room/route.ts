import { createHash, randomInt, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { create, join, act, view, type Game } from "../../../lib/game";
import type { Action, Team } from "../../../lib/types";

type Snapshot = { game: Game; hostSeen: number; phaseStart: number };
type Row = {
  id: string;
  code: string;
  version: number;
  state: Snapshot;
  updated_at: string;
};
type Input = {
  display?: boolean;
  code?: string;
  name?: string;
  token: string;
  version?: number;
  action?: Action;
  expected?: number[];
};
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const lease = 90_000;
const ttl = 24 * 60 * 60 * 1000;
const fail = (error: string, status = 400) =>
  Response.json({ error }, { status });
const seatId = (token: string, room: string) =>
  createHash("sha256")
    .update(room + token)
    .digest("hex")
    .slice(0, 32);
const lastSeen = (row: Row) => Date.parse(row.updated_at);

function respond(row: Row, me: string, error?: string) {
  const { id, code, version, state } = row;
  const room = {
    ...view(state.game, me),
    id,
    code,
    version,
    canTakeHost: me !== state.game.host && Date.now() - state.hostSeen >= lease,
  };
  return Response.json(
    { room, error, now: Date.now() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
function same(a: number[], b?: number[]) {
  return (
    Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i])
  );
}

// The browser sends an action, never a replacement snapshot. All writes race
// against the version read here. A retry must preserve the caller's intent.
export async function POST(req: Request) {
  if (!req.headers.get("content-type")?.startsWith("application/json"))
    return fail("Send JSON.", 415);
  const raw = await req.text();
  if (raw.length > 4096) return fail("Request too large.", 413);
  let body: Input;
  try {
    body = JSON.parse(raw);
  } catch {
    return fail("Invalid request.");
  }
  if (
    !body ||
    typeof body.token !== "string" ||
    !/^[a-f0-9]{64}$/.test(body.token)
  )
    return fail("Missing seat.", 401);
  const { code, token, name, action, version, expected } = body;
  if (
    name !== undefined &&
    (typeof name !== "string" || !name.trim() || name.length > 16)
  )
    return fail("Use a name between 1 and 16 characters.");
  try {
    const db = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SECRET_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    if (code === undefined && name !== undefined) {
      const id = randomUUID(),
        me = seatId(token, id);
      let game: Game;
      try {
        game = create(me, name, body.display === true);
      } catch (e) {
        return fail((e as Error).message);
      }
      for (let tries = 0; tries < 4; tries++) {
        const code = Array.from(
          { length: 5 },
          () => alphabet[randomInt(alphabet.length)],
        ).join("");
        const state: Snapshot = { game, hostSeen: Date.now(), phaseStart: 0 };
        const { data, error } = await db
          .from("rooms")
          .insert({ id, code, state })
          .select()
          .single<Row>();
        if (error?.code === "23505") continue;
        if (error) throw error;
        // Reads enforce expiry immediately. Reclaim idle rows without a scheduler.
        after(async () => {
          const { error } = await db
            .from("rooms")
            .delete()
            .lt("updated_at", new Date(Date.now() - ttl).toISOString());
          if (error) console.warn("Could not prune expired rooms.");
        });
        return respond(data, me);
      }
      return fail("Couldn’t reserve a room. Try again.", 503);
    }
    if (typeof code !== "string" || !/^[A-Z2-9]{5}$/.test(code))
      return fail("Enter the five-character room code.");
    for (let attempt = 0; attempt < 5; attempt++) {
      const { data: row, error } = await db
        .from("rooms")
        .select()
        .eq("code", code)
        .maybeSingle<Row>();
      if (error) throw error;
      const now = Date.now();
      if (!row || now - lastSeen(row) > ttl)
        return fail("Room expired or not found. Check the code.", 404);
      const me = seatId(token, row.id);
      const { game, hostSeen, phaseStart } = row.state;
      const seated = game.seats.some((s) => s.id === me);
      const expired = game.deadline !== null && game.deadline <= now;
      const host = game.host;
      const phase = game.phase;
      // A host tap and the automatic countdown can advance the same screen.
      const advancing =
        me === host && (action?.type === "begin" || action?.type === "next");
      const stale = () =>
        respond(row, me, "Things changed. Check the board and try again.");
      let message: string | undefined;
      if (!seated && !name)
        return fail("Your seat is no longer in this room.", 403);
      if (!seated && name) {
        try {
          join(game, me, name);
        } catch (e) {
          return fail((e as Error).message);
        }
      } else if (
        expired &&
        !["takeHost", "lobby", "replace"].includes(action?.type ?? "")
      ) {
        // Room management remains available across a deadline. Only a move
        // for the previous phase must be dropped as the clock runs out.
        act(game, me, { type: "tick" }, now);
        if (action && action.type !== "tick" && !advancing)
          message = "Time’s up. The round has moved on.";
      } else if (action && action.type !== "tick") {
        if (typeof version !== "number" || version > row.version)
          return stale();
        if (version < phaseStart)
          return advancing && phase === "clues" ? respond(row, me) : stale();
        if (action.type === "takeHost" && now - hostSeen < lease)
          return fail("The host is still connected.");
        if (action.type === "pick" || action.type === "lock") {
          const team: Team = action.team;
          if (team !== "red" && team !== "blue") return fail("Choose a team.");
          const visible = view(game, me).picks[team];
          if (!same(visible, expected)) {
            // Independent additions can follow a teammate's picks. Never turn
            // a second tap into an undo or lock a list the player hasn't seen.
            if (action.type !== "pick" || !Array.isArray(expected))
              return stale();
            const { index } = action;
            const tile = game.board[index];
            if (!Number.isInteger(index) || !tile) return stale();
            if (
              expected.includes(index) ||
              !expected.every((n, i) => visible[i] === n)
            )
              return respond(
                row,
                me,
                `Picks changed. Check ${tile.word} and try again.`,
              );
            if (visible.includes(index))
              return respond(row, me, `${tile.word} is already picked.`);
            if (visible.length >= (game.clues[team]?.count ?? 0))
              return respond(
                row,
                me,
                `The list is full. ${tile.word} wasn't added.`,
              );
          }
        }
        try {
          act(game, me, action, now);
        } catch (e) {
          return fail(
            e instanceof TypeError ? "Invalid action." : (e as Error).message,
          );
        }
      } else if (me !== host || now - hostSeen < 30000) {
        return respond(row, me);
      }
      const state: Snapshot = {
        game,
        hostSeen: host !== game.host || me === game.host ? now : hostSeen,
        phaseStart: phase === game.phase ? phaseStart : row.version + 1,
      };
      const { data, error: writeError } = await db
        .from("rooms")
        .update({ state })
        .eq("id", row.id)
        .eq("version", row.version)
        .select()
        .maybeSingle<Row>();
      if (writeError) throw writeError;
      if (!data) continue;
      if (!game.seats.some((s) => s.id === me))
        return Response.json({ left: true });
      return respond(data, me, message);
    }
    return fail("The room is busy. Please try again.", 409);
  } catch (e) {
    console.error(
      "Room request failed",
      e instanceof Error ? e.name : "database error",
    );
    return fail("Can’t reach the room. Reconnecting…", 503);
  }
}
