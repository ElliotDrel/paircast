import { randomInt } from "node:crypto";
import associations from "../data/associations.json";
import words from "../data/words.en.json";
import { teams, type Kind, type Options, type Tile } from "./types";

// Each row is one possible clue. A word can connect several unrelated rows.
const links = new Map<string, Set<string>>();
for (const row of Object.values(associations)) {
  const group = row.split(" ");
  for (const word of group) {
    const neighbors = links.get(word) ?? new Set<string>();
    for (const other of group) if (other !== word) neighbors.add(other);
    links.set(word, neighbors);
  }
}

// Keep some unpredictable prompts outside the clue groups in every role.
const wildcards = new Set(
  `Acrobat Atlas Award Bargain Battery Beacon Bond Bounce Brass Brush Bubble Buck Bull Bump Capital Carnival Chase Circle Clip Clone Crash Cricket Crunch Dash Desert Dive Dock Domino Draft Drain Echo Edge Ember Fair Fear Fence Fight Flare Float Fork Free Gear Giant Grip Hide Hunt Ink Journey Legend Lie Lift Loop Magnet Marble Mark Maze Memory Mint Myth Neon Outlaw Parade Pass Pause Pearl Pickle Pilot Pipe Pocket Pride Pump Puppet Puzzle Radar Ray Rescue Rhythm Riddle Row Saw Seal Search Shift Sign Silence Sink Slice Spin Spy Square Squash Stream Summit Tackle Tank Taste Tear Title Touch Trap Turn Voice Well Window Yarn`.split(
    " ",
  ),
);
const pool = words.filter((word) => links.has(word) || wildcards.has(word));

export function shuffle<T>(items: T[]) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

export function deal(
  options: Options,
  previous: string[],
): (Tile & { kind: Kind })[] {
  const { rows, cols, targets, shared, hazards } = options;
  const maxLetters = Math.floor(36 / cols);
  const used = new Set(previous);
  const available = pool.filter((w) => w.length <= maxLetters && !used.has(w));
  const board: (Tile & { kind: Kind })[] = [];

  function draw(kind: Kind, choices = available) {
    const word = choices[randomInt(choices.length)];
    available.splice(available.indexOf(word), 1);
    board.push({ word, kind });
    return word;
  }

  for (const team of teams) {
    // Only steer the last draw if no natural connection has appeared yet.
    const related = new Set<string>();
    let connected = false;
    for (let i = 1; i < targets; i++) {
      // A two-word hand has no spare slot for a wildcard.
      const word = draw(
        team,
        targets === 2 ? available.filter((w) => links.has(w)) : available,
      );
      if (related.has(word)) connected = true;
      for (const other of links.get(word) ?? []) related.add(other);
    }
    const choices = connected ? [] : available.filter((w) => related.has(w));
    draw(team, choices.length ? choices : available);
  }
  for (let i = 0; i < shared; i++) draw("shared");
  for (let i = 0; i < hazards; i++) draw("hazard");
  while (board.length < rows * cols) draw("neutral");

  return shuffle(board);
}
