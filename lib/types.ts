export const teams = ["red", "blue"] as const;
export type Team = (typeof teams)[number];
export type Role = "operator" | "player" | "spectator" | "table" | "display";
export type Kind = Team | "neutral" | "hazard" | "shared";
export type Seat = { id: string; name: string; team: Team | null; role: Role };
export type Options = {
  rows: number;
  cols: number;
  targets: number;
  shared: number;
  hazards: number;
  seconds: number;
  typed: boolean;
};
export const defaults: Options = {
  rows: 4,
  cols: 4,
  targets: 5,
  shared: 0,
  hazards: 1,
  seconds: 60,
  typed: false,
};
// Allow 3..6 each axis, 0..3 hazards, 0..4 shared, equal targets >=2, remainder neutral. Seconds 0 or 15..600 per phase.
export type Phase = "lobby" | "intro" | "clues" | "picks" | "reveal" | "over";
export type Clue = { count: number; text: string };
export type Tile = { word: string; kind?: Kind; claimed?: Team | "spent" };
export type View = {
  code: string;
  id: string;
  version: number;
  me: string;
  host: string;
  seats: Seat[];
  options: Options;
  phase: Phase;
  round: number;
  board: Tile[];
  score: Record<Team, number>;
  clues: Record<Team, Clue | null>; // opposing or player clues hidden until both committed
  ready: Record<Team, boolean>; // clue sent in clues, picks locked in picks
  picks: Record<Team, number[]>; // other side hidden until reveal
  nominations: Record<Team, string[]>; // player IDs parallel to picks
  deadline: number | null; // epoch ms
  log: string[]; // newest first
  winner: Team | "draw" | null;
  canStart: boolean;
  reason: string; // lobby readiness
  canTakeHost: boolean;
};
export type Action =
  | { type: "seat"; id: string; role: Role; team: Team | null }
  | { type: "remove"; id: string }
  | { type: "replace"; id: string; with: string }
  | { type: "randomize" }
  | { type: "settings"; options: Options }
  | {
      type:
        "start" | "begin" | "next" | "lobby" | "leave" | "takeHost" | "tick";
    }
  | { type: "edit"; team: Team }
  | { type: "clue"; count: number; text: string }
  | { type: "pick"; team: Team; index: number }
  | { type: "lock"; team: Team };
export type Controls = {
  view: View;
  send: (action: Action) => Promise<boolean>;
  busy: boolean;
  connected: boolean;
  exit: () => void;
};
