// Runs the built tests, and fails when there are none.
import { spawnSync } from "node:child_process";
import { globSync } from "node:fs";

const files = globSync(["dist/src/**/*.test.js", "dist/tests/**/*.test.js"]).sort();
if (files.length === 0) {
  console.error("no tests found: run npm run build first");
  process.exit(1);
}
const run = spawnSync(process.execPath, ["--test", ...files], { stdio: "inherit" });
process.exit(run.status ?? 1);
