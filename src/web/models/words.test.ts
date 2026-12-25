import assert from "node:assert/strict";
import { test } from "node:test";
import { crowded, link, mapOf, project } from "../../../tests/support/maps.js";
import { alike, linkWords, meaning, tone } from "./words.js";

test("a link says its state, and behind is not broken", () => {
  assert.equal(linkWords({ state: "current", versions_behind: 0 }), "current");
  assert.equal(linkWords({ state: "behind", versions_behind: 1 }), "1 version behind");
  assert.equal(linkWords({ state: "behind", versions_behind: 3 }), "3 versions behind");
  assert.equal(
    linkWords({ state: "unknown", versions_behind: null }),
    "behind by an unknown number",
  );
  assert.equal(linkWords({ state: "broken", versions_behind: 2 }), "broken, 2 versions behind");
  assert.equal(
    linkWords({ state: "behind", versions_behind: JSON.parse("9007199254740993") }),
    "more than 9007199254740991 versions behind",
  );
});

test("a state word not known here is shown neutrally", () => {
  assert.equal(tone("archived"), "other");
  assert.equal(meaning("archived"), "");
  assert.equal(linkWords({ state: "pinned", versions_behind: null }), "pinned");
});

test("ok promises nothing of a link behind by an unknown number", () => {
  assert.match(meaning("ok"), /no link is broken or known to be behind/);
});

test("projects called the same are told apart, from unregistered ones too", () => {
  assert.deepEqual([...alike(crowded())], ["dup1", "dup2"]);
  const map = mapOf([project("a", { name: "ghost" })], [link("a", "ghost", { known: false })]);
  assert.deepEqual([...alike(map)], ["a"]);
});
