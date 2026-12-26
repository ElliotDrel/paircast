import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import words from "../data/words.en.json";

test("word prompts fit small screens and have no duplicates", () => {
  assert.equal(words.length, 1024);
  assert.equal(new Set(words.map((w) => w.toLowerCase())).size, words.length);
  assert(words.every((w) => /^[A-Z][a-z]{2,8}$/.test(w)));
});
test("no generated Next.js agent rules", () => {
  if (existsSync("AGENTS.md"))
    assert(
      !readFileSync("AGENTS.md", "utf8").includes("BEGIN:nextjs-agent-rules"),
    );
});
