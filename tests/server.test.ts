/** The built command against stand-ins: its server, programs and endings. */
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { createServer } from "node:net";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { alive, COMMAND, type Running, start, until } from "./support/explorer.js";
import { EMPTY, mapOf, project, sample } from "./support/maps.js";
import { type Sandbox, sandbox } from "./support/sandbox.js";

interface Answer {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

/** A request with whatever headers it is given, Host and Origin included. */
function ask(
  app: Running,
  path: string,
  options: { method?: string; headers?: Record<string, string>; body?: string } = {},
) {
  return new Promise<Answer>((resolve, reject) => {
    const sent = request(
      { host: "127.0.0.1", port: app.port, path, method: options.method ?? "GET" },
      (response) => {
        let body = "";
        response.setEncoding("utf8").on("data", (part: string) => {
          body += part;
        });
        response.on("end", () =>
          resolve({ status: response.statusCode ?? 0, headers: response.headers, body }),
        );
      },
    );
    sent.on("error", reject);
    for (const [name, value] of Object.entries(options.headers ?? {})) sent.setHeader(name, value);
    sent.end(options.body);
  });
}

const open = (app: Running, id: unknown) =>
  ask(app, "/api/open", {
    method: "POST",
    headers: { Origin: `http://127.0.0.1:${app.port}`, "Content-Type": "application/json" },
    body: JSON.stringify({ project: id }),
  });

/** A machine whose projects' folders are under its own. */
function machine(box: Sandbox) {
  const at = (id: string, more = {}) => project(id, { folder: join(box.folder, id), ...more });
  return mapOf([
    at("one"),
    at("two words; $(x)", { name: "Two" }),
    at("gone", { folder_present: false, state: "gone" }),
    project("odd", { folder: "--page=/tmp" }),
  ]);
}

describe("the server", () => {
  let box: Sandbox;
  let app: Running;
  before(async () => {
    box = sandbox();
    box.planarAnswers({ stdout: JSON.stringify(sample()) });
    app = await start(box.env);
  });
  after(async () => {
    await app.stop();
    box.remove();
  });

  test("serves the page and the map, with its policy on every answer", async () => {
    for (const [path, type] of [
      ["/", /^text\/html/],
      ["/style.css", /^text\/css/],
      ["/web/main.js", /^text\/javascript/],
      ["/domain/map.js", /^text\/javascript/],
      ["/api/map", /^application\/json/],
      ["/nothing", /^application\/json/],
    ] as const) {
      const answer = await ask(app, path);
      assert.equal(answer.status, path === "/nothing" ? 404 : 200, path);
      assert.match(String(answer.headers["content-type"]), type, path);
      const policy = String(answer.headers["content-security-policy"]);
      assert.match(policy, /^default-src 'none'; script-src 'self'; style-src 'self';/);
      assert.doesNotMatch(policy, /unsafe|https?:|data:|\*/);
      assert.equal(answer.headers["x-content-type-options"], "nosniff");
      assert.equal(answer.headers["access-control-allow-origin"], undefined);
    }
    assert.deepEqual(JSON.parse((await ask(app, "/api/map")).body), sample());
  });

  test("serves no other file", async () => {
    for (const path of [
      "/web/../../src/main.js",
      "/..%2f..%2fpackage.json",
      "/package.json",
      "/src/main.js",
      "/web/models/text.test.js",
      "//etc/passwd",
      "/web",
    ]) {
      assert.equal((await ask(app, path)).status, 404, path);
    }
  });

  test("the built page names no other host", async () => {
    for (const path of ["/", "/style.css", "/web/main.js", "/web/components/map.js"]) {
      const addresses = (await ask(app, path)).body.match(/https?:\/\/[^\s"'`)]+/g) ?? [];
      // The SVG namespace is a name, and the viewer's address is checked against a pattern.
      assert.deepEqual(
        addresses.filter((one) => one !== "http://www.w3.org/2000/svg"),
        [],
        path,
      );
    }
  });

  test("answers only its own host and origin", async () => {
    const host = `127.0.0.1:${app.port}`;
    for (const headers of [
      { Host: "evil.example" },
      { Host: `evil.example:${app.port}` },
      { Host: "127.0.0.1" },
      { Origin: "http://evil.example" },
      { Origin: "null" },
      { "Sec-Fetch-Site": "cross-site" },
      { "Sec-Fetch-Site": "same-site" },
    ]) {
      assert.equal((await ask(app, "/api/map", { headers })).status, 403, JSON.stringify(headers));
    }
    for (const headers of [
      { Host: `localhost:${app.port}` },
      { Host: host, Origin: `http://${host}`, "Sec-Fetch-Site": "same-origin" },
    ]) {
      assert.equal((await ask(app, "/api/map", { headers })).status, 200);
    }
  });

  test("opening needs a POST of JSON from its own page", async () => {
    const own = { Origin: `http://127.0.0.1:${app.port}`, "Content-Type": "application/json" };
    const body = JSON.stringify({ project: "math" });
    for (const [options, status] of [
      [{ method: "GET" }, 405],
      [{ method: "OPTIONS", headers: own }, 405],
      [{ method: "POST", headers: { "Content-Type": "application/json" }, body }, 403],
      [{ method: "POST", headers: { ...own, Origin: "http://evil.example" }, body }, 403],
      [{ method: "POST", headers: { ...own, "Content-Type": "text/plain" }, body }, 415],
      [{ method: "POST", headers: own, body: "{" }, 400],
      [{ method: "POST", headers: own, body: "{}" }, 400],
      [{ method: "POST", headers: own, body: `"${"x".repeat(5_000)}"` }, 413],
    ] as const) {
      assert.equal((await ask(app, "/api/open", options)).status, status);
    }
    assert.equal((await ask(app, "/api/map", { method: "POST" })).status, 405);
    assert.equal((await ask(app, "/", { method: "DELETE" })).status, 405);
    assert.equal(box.calls("forma").length, 0);
  });

  test("shows planar's words when it fails, and recovers", async () => {
    box.planarAnswers({ status: 1, stderr: "error: planar: Database\n" });
    const failed = await ask(app, "/api/map");
    assert.equal(failed.status, 502);
    assert.deepEqual(JSON.parse(failed.body), {
      message: "planar could not read the map.",
      said: "error: planar: Database",
    });
    box.planarAnswers({ stdout: JSON.stringify(EMPTY) });
    assert.equal((await ask(app, "/api/map")).status, 200);
  });

  test("runs planar with map --json and nothing else", () => {
    for (const call of box.calls("planar")) assert.deepEqual(call.args, ["map", "--json"]);
  });
});

describe("viewers", () => {
  let box: Sandbox;
  before(() => {
    box = sandbox();
    box.planarAnswers({ stdout: JSON.stringify(machine(box)) });
  });
  after(() => box.remove());

  const url = (answer: Answer): string => JSON.parse(answer.body).url;
  const viewer = async (address: string) => (await fetch(address)).text();

  test("one per project, on the folder planar gives, and ended with the explorer", async (t) => {
    const app = await start(box.env);
    t.after(() => app.stop());
    const before = box.calls("forma").length;
    const [first, again] = await Promise.all([open(app, "one"), open(app, "one")]);
    assert.equal(first.status, 200, first.body);
    assert.equal(url(again), url(first));
    assert.equal(url(await open(app, "one")), url(first));
    const other = await open(app, "two words; $(x)");
    assert.notEqual(url(other), url(first));
    assert.equal(await viewer(url(other)), `viewer of ${join(box.folder, "two words; $(x)")}`);

    const calls = box.calls("forma").slice(before);
    assert.deepEqual(
      calls.map((call) => call.args),
      ["one", "two words; $(x)"].map((id) => [
        "explorer",
        "--no-open",
        "--port",
        "0",
        join(box.folder, id),
      ]),
    );

    // A viewer that has ended is started again.
    const pid = calls[0]?.pid as number;
    process.kill(pid, "SIGTERM");
    await until(() => !alive(pid), "the viewer to end");
    const next = await open(app, "one");
    assert.equal(await viewer(url(next)), `viewer of ${join(box.folder, "one")}`);
  });

  test("a project that cannot be opened says why and starts nothing", async (t) => {
    const app = await start(box.env);
    t.after(() => app.stop());
    const before = box.calls("forma").length;
    for (const [id, status, message] of [
      ["nobody", 404, /no such project/],
      ["gone", 409, /not there/],
      ["odd", 502, /not an absolute path/],
    ] as const) {
      const answer = await open(app, id);
      assert.equal(answer.status, status);
      assert.match(JSON.parse(answer.body).message, message);
    }
    assert.equal(box.calls("forma").length, before);
  });

  test("forma that fails or is missing says so, and the map still works", async (t) => {
    const app = await start(box.env);
    t.after(() => app.stop());
    box.formaDoes("fail");
    const failed = await open(app, "one");
    assert.equal(failed.status, 502);
    assert.match(JSON.parse(failed.body).message, /ended before it served \(exit 2\)/);
    assert.match(JSON.parse(failed.body).said, /^forma: no graph/);
    box.formaDoes("serve");
    assert.equal((await open(app, "one")).status, 200);

    const without = await start({ ...box.env, PLANAR_EXPLORER_FORMA: "/no/forma" });
    t.after(() => without.stop());
    const missing = await open(without, "one");
    assert.match(JSON.parse(missing.body).message, /forma was not found as "\/no\/forma"/);
    assert.equal((await ask(without, "/api/map")).status, 200);
  });

  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP", "SIGQUIT", "SIGUSR2"] as const) {
    test(`${signal} ends the explorer and its viewers, and nothing else`, async (t) => {
      box.formaDoes("serve");
      const app = await start(box.env);
      const other = await start(box.env);
      t.after(() => other.stop());
      await open(app, "one");
      const mine = box.calls("forma").at(-1)?.pid as number;
      await open(other, "one");
      const theirs = box.calls("forma").at(-1)?.pid as number;
      assert.equal(await app.stop(signal), 0);
      await until(() => !alive(mine), "the viewer to end");
      assert.ok(alive(theirs));
    });
  }

  test("a viewer that does not end when asked is ended", async (t) => {
    box.formaDoes("stubborn");
    const app = await start(box.env);
    t.after(() => app.stop("SIGKILL"));
    await open(app, "one");
    const pid = box.calls("forma").at(-1)?.pid as number;
    assert.equal(await app.stop(), 0);
    await until(() => !alive(pid), "the viewer to end");
  });

  test("the viewer of a wrapper script that does not exec ends too", async (t) => {
    box.formaDoes("serve");
    const wrapper = join(box.folder, "wrapper");
    writeFileSync(wrapper, `#!/bin/sh\n"${box.forma}" "$@"\nexit $?\n`);
    chmodSync(wrapper, 0o755);
    const app = await start({ ...box.env, PLANAR_EXPLORER_FORMA: wrapper });
    t.after(() => app.stop("SIGKILL"));
    assert.equal((await open(app, "one")).status, 200);
    const pid = box.calls("forma").at(-1)?.pid as number;
    // Should the explorer fail to end it, the test ends what it started.
    t.after(() => {
      if (alive(pid)) process.kill(pid, "SIGKILL");
    });
    await app.stop("SIGTERM");
    await until(() => !alive(pid), "the viewer to end");
  });

  test("a viewer still starting ends too", async (t) => {
    box.formaDoes("silent");
    const app = await start(box.env);
    t.after(() => app.stop("SIGKILL"));
    const before = box.calls("forma").length;
    const asked = open(app, "one").catch(() => undefined);
    await until(() => box.calls("forma").length > before, "forma to start");
    const pid = box.calls("forma").at(-1)?.pid as number;
    assert.equal(await app.stop(), 0);
    await until(() => !alive(pid), "the viewer to end");
    await asked;
  });
});

describe("the command", () => {
  let box: Sandbox;
  before(() => {
    box = sandbox();
    box.planarAnswers({ stdout: JSON.stringify(EMPTY) });
  });
  after(() => box.remove());

  const run = (...args: string[]) =>
    spawnSync(process.execPath, [COMMAND, ...args], {
      env: box.env,
      encoding: "utf8",
      timeout: 20_000,
    });

  test("--help shows its use; a wrong argument exits 2", () => {
    assert.match(run("--help").stdout, /^Usage: planar-explorer \[--port N\] \[--no-open\]/);
    const wrong = run("--port", "many");
    assert.equal(wrong.status, 2);
    assert.match(wrong.stderr, /not a port/);
  });

  test("a port given and taken is an error; without one, a free port is used", async (t) => {
    const holder = createServer().listen(0, "127.0.0.1");
    t.after(() => holder.close());
    await new Promise((resolve) => holder.once("listening", resolve));
    const { port } = holder.address() as { port: number };
    const taken = run("--port", String(port), "--no-open");
    assert.equal(taken.status, 1);
    assert.match(taken.stderr, /EADDRINUSE/);

    const first = await start(box.env, ["--no-open"]);
    t.after(() => first.stop());
    const second = await start(box.env, ["--no-open"]);
    t.after(() => second.stop());
    assert.notEqual(first.port, second.port);
  });

  test("listens on the loopback address only", async (t) => {
    const app = await start(box.env);
    t.after(() => app.stop());
    let listening: string;
    try {
      listening = execFileSync("lsof", ["-nP", "-a", `-p${app.child.pid}`, "-iTCP", "-sTCP:LISTEN"])
        .toString()
        .trim();
    } catch {
      return t.skip("lsof is not there");
    }
    assert.match(listening, new RegExp(`127\\.0\\.0\\.1:${app.port}`));
    assert.doesNotMatch(listening, /\*:|0\.0\.0\.0/);
  });

  test("opens the browser at its address unless told not to", async (t) => {
    const opened = join(box.folder, "opened");
    for (const name of ["open", "xdg-open"]) {
      writeFileSync(join(box.folder, name), `#!/bin/sh\nprintf %s "$1" > "${opened}"\n`);
      chmodSync(join(box.folder, name), 0o755);
    }
    const app = await start({ ...box.env, PATH: `${box.folder}:${box.env.PATH}` }, ["--port", "0"]);
    t.after(() => app.stop());
    const { existsSync, readFileSync } = await import("node:fs");
    await until(() => existsSync(opened) && readFileSync(opened, "utf8") === app.url, "the opener");
  });
});
