import assert from "node:assert/strict";
import { test } from "node:test";
import { readConfig, UsageError } from "./config.js";

test("the defaults, the flags and the two settings", () => {
  assert.deepEqual(readConfig([], {}), {
    help: false,
    port: null,
    open: true,
    planar: "planar",
    forma: "forma",
  });
  const config = readConfig(["--port", "0", "--no-open"], {
    PLANAR_EXPLORER_PLANAR: "/p",
    PLANAR_EXPLORER_FORMA: "/f",
  });
  assert.deepEqual([config.port, config.open, config.planar, config.forma], [0, false, "/p", "/f"]);
});

test("what is not an argument or a port is refused", () => {
  for (const args of [["--port", "70000"], ["--port", "x"], ["--port"], ["--host", "x"], ["x"]]) {
    assert.throws(() => readConfig(args, {}), UsageError, args.join(" "));
  }
});
