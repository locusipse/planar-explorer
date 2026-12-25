import assert from "node:assert/strict";
import { test } from "node:test";
import { openBrowser } from "./browser.js";

test("an opener that fails or is not there is told", async () => {
  for (const [program, why] of [
    ["false", /ended with 1/],
    ["/no/such/program", /ENOENT/],
  ] as const) {
    const told = await new Promise<string>((resolve) => openBrowser("http://x/", resolve, program));
    assert.match(told, why);
  }
});
