import assert from "node:assert/strict";
import { test } from "node:test";
import { sample } from "../../tests/support/maps.js";
import { OtherVersion, parseMap, ShapeError, TooOld } from "./map.js";

const copy = () => JSON.parse(JSON.stringify(sample()));

test("the whole map is read, and members it does not know are left out", () => {
  const document = copy();
  document.added = true;
  document.projects[0].added = true;
  assert.deepEqual(parseMap(document), sample());
});

test("a state word that is new is kept as it is", () => {
  const document = copy();
  document.projects[0].state = "archived";
  assert.equal(parseMap(document).projects[0]?.state, "archived");
});

test("the document of an older planar is too old", () => {
  assert.throws(() => parseMap({ version: 1, registry: null, projects: [] }), TooOld);
  const document = copy();
  delete document.projects[0].folder_present;
  assert.throws(() => parseMap(document), TooOld);
});

test("another version is not read", () => {
  assert.throws(() => parseMap({ ...copy(), version: 2 }), OtherVersion);
});

test("a member of the wrong kind is named", () => {
  const document = copy();
  document.links[0].versions_behind = "3";
  assert.throws(
    () => parseMap(document),
    (error) => error instanceof ShapeError && error.field === "links[0].versions_behind",
  );
  for (const value of [null, [], "x", 1]) assert.throws(() => parseMap(value), ShapeError);
});
