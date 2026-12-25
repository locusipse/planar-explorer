import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY } from "../../tests/support/maps.js";
import { sandbox } from "../../tests/support/sandbox.js";
import type { Run } from "../libs/planar.js";
import { mapOfRun, mapReader, ReadFailed } from "./read.js";

const run = (more: Partial<Run>): Run => ({
  status: 0,
  stdout: "",
  stderr: "",
  failure: null,
  ...more,
});

const failure = (more: Partial<Run>, message: RegExp, said = "") =>
  assert.throws(
    () => mapOfRun("planar", run(more)),
    (error) => {
      assert.ok(error instanceof ReadFailed);
      assert.match(error.message, message);
      assert.equal(error.said, said);
      return true;
    },
  );

test("each way planar can fail has its message, with planar's own words", () => {
  failure({ status: null, failure: "ENOENT" }, /not found as "planar"/);
  failure({ status: null, failure: "ended" }, /did not finish/);
  failure(
    { status: 2, stderr: "error: unknown subcommand\n" },
    /too old/,
    "error: unknown subcommand",
  );
  const words = "error: planar: file is not a database\nerror: planar: Database";
  failure({ status: 1, stdout: '{"version":1}', stderr: `${words}\n` }, /could not read/, words);
  failure({ stdout: "not json" }, /not JSON/, "not json");
  failure({ stdout: '{"version":1,"projects":[]}' }, /too old/);
  failure({ stdout: '{"version":9}' }, /version 9/);
  failure({ stdout: "[]" }, /no usable document/);
});

test("requests that arrive together make one run of planar", async (t) => {
  const box = sandbox();
  t.after(box.remove);
  box.planarAnswers({ stdout: JSON.stringify(EMPTY), delay: 200 });
  Object.assign(process.env, { STAND_IN: box.folder });
  const read = mapReader(box.planar, new AbortController().signal);
  const [first, second] = await Promise.all([read(), read()]);
  assert.equal(first, second);
  assert.equal(box.calls("planar").length, 1);
  assert.deepEqual(box.calls("planar")[0]?.args, ["map", "--json"]);
  await read();
  assert.equal(box.calls("planar").length, 2);
});
