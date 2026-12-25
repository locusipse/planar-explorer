/**
 * The built command against a real planar, named by PLANAR_EXPLORER_PLANAR, on
 * a home of its own.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { parseMap } from "../src/domain/map.js";
import { start } from "./support/explorer.js";
import { sandbox } from "./support/sandbox.js";

const planar = process.env.PLANAR_EXPLORER_PLANAR;

const files = (folder: string): string[] =>
  existsSync(folder)
    ? readdirSync(folder, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name))
        .sort()
        .map((path) => `${path} ${readFileSync(path).toString("base64")}`)
    : [];

test("reads a real planar's map and changes nothing", {
  skip: !planar && "PLANAR_EXPLORER_PLANAR names no planar",
}, async (t) => {
  const box = sandbox();
  t.after(box.remove);
  const env = { ...box.env, PLANAR_EXPLORER_PLANAR: planar };
  const app = await start(env);
  t.after(() => app.stop());
  const read = async () => {
    const response = await fetch(`${app.url}api/map`);
    assert.equal(response.status, 200, await response.clone().text());
    return parseMap(await response.json());
  };

  assert.deepEqual((await read()).projects, []);
  assert.equal(existsSync(join(box.folder, "planar-home")), false);

  const run = (...args: string[]) => execFileSync(planar as string, args, { env });
  const folder = join(box.folder, "game");
  mkdirSync(folder);
  writeFileSync(join(folder, "file"), "");
  run("project", "tell", "game", "--folder", folder, "--name", "Game", "--repo", `code=${folder}`);
  run("project", "tell-links", "game", "--requires", "away=2,broken");
  run("workspace", "add", "empty");
  run("new", "--next", "begin", "--repo", folder, "Work");

  const held = files(join(box.folder, "planar-home"));
  const map = await read();
  assert.deepEqual(files(join(box.folder, "planar-home")), held);
  assert.deepEqual(
    map.projects.map((one) => [one.id, one.state, one.items.length]),
    [["game", "broken", 1]],
  );
  assert.deepEqual(
    map.links.map((one) => [one.to, one.known, one.state, one.versions_behind]),
    [["away", false, "broken", 2]],
  );
  assert.deepEqual(
    map.workspaces.map((one) => one.name),
    ["empty"],
  );
  assert.equal(map.items[0]?.next_step, "begin");
});
