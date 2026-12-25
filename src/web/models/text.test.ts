import assert from "node:assert/strict";
import { test } from "node:test";
import { shown } from "./text.js";

test("what would reorder, hide or break a line is written out", () => {
  assert.equal(shown("ok\u202eevil"), "ok⟨U+202E⟩evil");
  assert.equal(shown("a\nbroken"), "a⏎ broken");
  assert.equal(shown("a\u001b[31m\u200b\u3164\u2800"), "a⟨U+001B⟩[31m⟨U+200B⟩⟨U+3164⟩⟨U+2800⟩");
  assert.equal(shown("a\ud800b"), "a⟨U+D800⟩b");
});

test("ordinary text, joined emoji included, stays", () => {
  for (const text of ["<b>&amp;</b>", "Überraschung 漢字", "👩‍🚀 ❤️"])
    assert.equal(shown(text), text);
});

test("text that would draw nothing is blank, and long text is cut", () => {
  for (const text of ["", "   ", "\u200d"]) assert.equal(shown(text), "");
  assert.equal(shown("abcdef", 3), "abc…");
  assert.equal(shown("x".repeat(1_000_000)).length, 2_001);
});
