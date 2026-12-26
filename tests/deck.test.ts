import test from "node:test";
import assert from "node:assert/strict";
import associations from "../data/associations.json";
import words from "../data/words.en.json";
import { deal } from "../lib/deck";
import { defaults, teams } from "../lib/types";

const groups = Object.values(associations).map((row) => row.split(" "));
const dictionary = new Set(words);

test("every association uses distinct original prompts", () => {
  for (const group of groups) {
    assert(group.length >= 2);
    assert.equal(new Set(group).size, group.length);
    for (const word of group) assert(dictionary.has(word), word);
  }
});

test("rematches preserve tile constraints across board widths", () => {
  let previous: string[] = [];
  for (const cols of [6, 6, 5, 4, 3, 6]) {
    const targets = 3 * cols - 4;
    const board = deal(
      { ...defaults, rows: 6, cols, targets, shared: 4, hazards: 3 },
      previous,
    );
    assert.equal(board.length, 6 * cols);
    const counts = {
      red: targets,
      blue: targets,
      shared: 4,
      hazard: 3,
      neutral: 1,
    };
    for (const { word, kind } of board) {
      assert(dictionary.has(word));
      assert(word.length <= Math.floor(36 / cols));
      assert(!previous.includes(word));
      counts[kind]--;
    }
    assert(Object.values(counts).every((count) => count === 0));
    previous = board.map(({ word }) => word);
    assert.equal(new Set(previous).size, board.length);
  }
});

test("both teams usually have a link even on narrow tiles", () => {
  let previous: string[] = [];
  let linkedBoards = 0;
  for (let i = 0; i < 100; i++) {
    const board = deal(
      { ...defaults, rows: 6, cols: 6, targets: i % 2 ? 2 : 5 },
      previous,
    );
    previous = board.map(({ word }) => word);
    if (
      teams.every((team) => {
        const hand = new Set(
          board.filter(({ kind }) => kind === team).map(({ word }) => word),
        );
        return groups.some(
          (group) => group.filter((word) => hand.has(word)).length >= 2,
        );
      })
    )
      linkedBoards++;
  }
  assert(
    linkedBoards >= 85,
    `Only ${linkedBoards} of 100 boards had links for both teams`,
  );
});
