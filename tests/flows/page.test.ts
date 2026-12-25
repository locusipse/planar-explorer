/** The page's flows in a headless browser. */
import assert from "node:assert/strict";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { type Browser, findBrowser, launch, type Page } from "../support/browser.js";
import { type Running, start, until } from "../support/explorer.js";
import { crowded, EMPTY, large, mapOf, project, sample } from "../support/maps.js";
import { type Sandbox, sandbox } from "../support/sandbox.js";

const program = findBrowser();
const skip = program
  ? false
  : "no headless browser: set PLANAR_EXPLORER_BROWSER to a chrome-headless-shell";

describe("the page", { skip }, () => {
  let box: Sandbox;
  let app: Running;
  let browser: Browser;
  let page: Page;

  const textOf = (selector: string) =>
    page.run<string>(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? ""`);
  const shows = (selector: string, text: string) =>
    until(async () => (await textOf(selector)).includes(text), `${selector} to show ${text}`);
  const answers = (map: unknown) => box.planarAnswers({ stdout: JSON.stringify(map) });
  const refresh = () => page.click("button", "Refresh");

  before(async () => {
    box = sandbox();
    const map = sample();
    for (const one of map.projects) {
      if (one.folder_present) one.folder = join(box.folder, one.id);
    }
    answers(map);
    app = await start(box.env);
    browser = await launch(program as string);
    page = browser.page;
    await page.size(1400, 860);
    await page.goto(app.url);
    await shows("#summary", "7 projects, 7 links, 2 items in flight");
  });
  after(async () => {
    await browser?.close();
    await app?.stop();
    box.remove();
  });

  test("draws each project and link, with states told in words", async () => {
    const nodes = await page.run<string[]>(
      `[...document.querySelectorAll(".node")].map((n) => n.getAttribute("aria-label"))`,
    );
    assert.equal(nodes.length, 8);
    assert.ok(nodes.includes("broken · 1 in flight: Lantern"));
    assert.ok(nodes.includes("unknown · not registered: physics"));
    assert.ok(nodes.includes("ok: notes"));
    assert.equal(await page.run(`document.querySelectorAll("path.edge[data-from]").length`), 7);
    assert.match(await textOf(".map"), /3 versions behind/);
    assert.match(await textOf(".map"), /WORKSPACE ideasNo projects/i);
  });

  test("a selected project shows its facts and both directions of its links", async () => {
    await page.click("button", /ok: Ember engine/);
    await shows("#details", "Ember engine");
    const facts = await textOf("#details");
    assert.match(facts, /Requires.*behind by an unknown number.*Audio kit.*Required by/);
    assert.match(facts, /Required by.*3 versions behind.*Lantern/);
    assert.equal(await page.run("location.hash"), "#project=engine");
    // Planar's "ok" does not say that a link of unknown distance is not behind.
    assert.match(facts, /ok The folder and repositories.*known to be behind/);

    await page.click("button", /Lantern/);
    await shows("#details", "Draw the second level");
    assert.match(await textOf("#details"), /not registered/);
    assert.match(await textOf("#details"), /lay out the rooms⏎ broken <img src=x/);
  });

  test("anyone's text is never markup", async () => {
    await shows("#list", "<b>ok</b> ⟨U+202E⟩evil");
    assert.equal(await page.run(`document.querySelectorAll("main img, main b").length`), 0);
    await page.click("button", "In flight");
    await shows("#list", "In no registered project");
    await page.click("button", "Links");
    await shows("#list", "requires");
    await page.click("button", "Projects");
  });

  test("works by keyboard", async () => {
    await page.run(`document.querySelector('[data-key="node:game"]').focus()`);
    await page.key("ArrowDown");
    assert.equal(await page.run("document.activeElement.dataset.id"), "engine");
    await page.key("Enter");
    await shows("#details h2", "Ember engine");
    await page.key("Escape");
    await shows("#details", "Select a project");
    assert.equal(await page.run(`document.querySelectorAll('.node[tabindex="0"]').length`), 1);
    // A press with no pointer, as a screen reader makes it.
    await page.run(
      `document.querySelector('[data-key="node:math"]').dispatchEvent(new MouseEvent("click", { bubbles: true }))`,
    );
    await shows("#details h2", "Math");
    // The names of the projects that are not near stay readable.
    assert.equal(
      await page.run(`getComputedStyle(document.querySelector(".node.faded")).opacity`),
      "1",
    );
    await page.key("Escape");
    await shows("#details", "Select a project");
    await page.key("Tab");
  });

  test("a refresh keeps the selection and the focus", async () => {
    await page.click("button", /Math/);
    await shows("#details h2", "Math");
    const map = sample();
    const math = map.projects.find((one) => one.id === "math");
    if (math) math.name = "Mathematics";
    answers(map);
    await page.run(`document.querySelector('[data-key="project:math"]').focus()`);
    await page.run(`document.getElementById("refresh").click()`);
    await shows("#details h2", "Mathematics");
    assert.equal(await page.run("document.activeElement.dataset.key"), "project:math");
    assert.equal(await page.run(`document.querySelector(".node.selected").dataset.id`), "math");
  });

  test("planar's error is shown in its words, and the page recovers", async () => {
    box.planarAnswers({ status: 1, stderr: "error: planar: <Database>\n" });
    await refresh();
    await shows("#problem", "error: planar: <Database>");
    await shows("#problem", "What is shown was read at");
    assert.match(await textOf("#list"), /Lantern/);
    answers(sample());
    await refresh();
    await until(() => page.run(`document.getElementById("problem").hidden`), "the error to go");
  });

  test("opens a project in Forma's viewer in a new tab", async () => {
    const map = sample();
    for (const one of map.projects) one.folder = join(box.folder, one.id);
    answers(map);
    await refresh();
    await page.click("button", /Lantern/);
    await shows("#details", join(box.folder, "game"));
    box.formaDoes("fail");
    await page.click("button", "Open in Forma");
    await shows("#details", "forma: no graph");
    assert.deepEqual(await browser.tabs(), []);

    box.formaDoes("serve");
    await page.click("button", "Open in Forma");
    await shows("#details", "Forma's viewer was opened");
    await until(
      async () => (await browser.tabs()).some((url) => url.startsWith("http://127.0.0.1:")),
      "the new tab",
    );
  });

  test("an empty machine says how a project gets there", async () => {
    answers(EMPTY);
    await refresh();
    await shows("#summary", "0 projects");
    assert.equal(await page.run(`document.getElementById("empty").hidden`), false);
    assert.match(await textOf("#empty"), /planar project add ID --folder PATH/);

    // An empty workspace is drawn beside what the page says of it, not under it.
    answers({ ...EMPTY, registry: "r", workspaces: [{ name: "idle", projects: [] }] });
    await refresh();
    await shows(".map", "idle");
    assert.equal(
      await page.run(`(() => {
        const [card, box] = ["#empty", ".box"].map((one) => document.querySelector(one).getBoundingClientRect());
        return box.height > 0 && (box.bottom <= card.top || box.top >= card.bottom);
      })()`),
      true,
    );
  });

  test("fits a narrow window and follows the dark setting", async () => {
    answers(mapOf([project("a", { name: "a".repeat(400) })]));
    await refresh();
    await shows("#summary", "1 project,");
    for (const scheme of ["light", "dark"] as const) {
      await page.size(380, 800, scheme);
      assert.ok(await page.run("document.documentElement.scrollWidth <= 380"), scheme);
    }
    assert.equal(
      await page.run("getComputedStyle(document.body).backgroundColor"),
      "rgb(18, 22, 28)",
    );
    await page.size(1400, 860);
  });

  test("labels keep off the projects and inside the view", async () => {
    answers(crowded());
    await refresh();
    await shows("#summary", "14 projects, 10 links");
    const wrong = () =>
      page.run<string[]>(`(() => {
        const box = (e) => e.getBoundingClientRect();
        const view = box(document.querySelector(".map"));
        const cards = [...document.querySelectorAll(".node-card")].map(box);
        return [...document.querySelectorAll(".edge-label")]
          .filter((label) => getComputedStyle(label).display !== "none")
          .filter((label) => {
            const a = box(label);
            return a.left < view.left || a.right > view.right || a.top < view.top ||
              a.bottom > view.bottom || cards.some((b) =>
                a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom);
          })
          .map((label) => label.textContent);
      })()`);
    for (const width of [1400, 1000, 380]) {
      await page.size(width, 860);
      await page.run(`document.getElementById("fit").click()`);
      await page.run("new Promise((done) => requestAnimationFrame(() => done(1)))");
      assert.deepEqual(await wrong(), [], `at ${width} px`);
    }
    await page.size(1400, 860);
    // Every workspace title is clipped to its box.
    assert.deepEqual(
      await page.run(`[...document.querySelectorAll(".box")].map((box) =>
        Number(box.querySelector(":scope > svg")?.getAttribute("width")) <
        Number(box.querySelector(":scope > rect").getAttribute("width")))`),
      [true, true, true],
    );
  });

  test("projects of one name show their IDs", async () => {
    assert.match(await textOf("#list"), /Twin ID dup1.*Twin ID dup2/);
    await page.click("button", "Links");
    await shows("#list", "Twin ID dup1 requires Twin ID dup2");
    await page.click("button", "Projects");
    assert.match(await textOf('[data-key="node:dup2"]'), /ID dup2.*Twin.*dup2/);
  });

  test("runs of spaces are shown, and marks stay in their row", async () => {
    const folder = join(box.folder, "a  b");
    answers(mapOf([project("s", { name: "two  spaces", folder })]));
    await refresh();
    await shows("#summary", "1 project,");
    await page.click("button", /two {1,2}spaces/);
    const drawn = await page.run<string>(`document.getElementById("details").innerText`);
    assert.ok(drawn.includes(folder), drawn);
    assert.ok(drawn.includes("two  spaces"), drawn);
    assert.equal(
      await page.run(`getComputedStyle(document.querySelector(".node-name")).whiteSpace`),
      "pre",
    );
    assert.equal(
      await page.run(`getComputedStyle(document.querySelector(".row")).contain`),
      "paint",
    );
  });

  test("leaves the browser's shortcuts alone", async () => {
    const taken = await page.run<boolean[]>(`[
      { key: "-", metaKey: true }, { key: "+", ctrlKey: true },
      { key: "ArrowRight", altKey: true }, { key: "-" },
    ].map((held) => !document.querySelector(".node").dispatchEvent(
      new KeyboardEvent("keydown", { ...held, bubbles: true, cancelable: true })))`);
    assert.deepEqual(taken, [false, false, false, true]);
  });

  test("300 projects and 1,000 links open and move well", async (t) => {
    answers(large());
    const from = performance.now();
    await refresh();
    await shows("#summary", "300 projects, 1000 links, 3000 items");
    const drawn = performance.now() - from;
    const moved = await page.run<number>(`(async () => {
      const map = document.querySelector(".map");
      const from = performance.now();
      for (let step = 0; step < 30; step++) {
        map.dispatchEvent(new WheelEvent("wheel", { deltaX: 20, cancelable: true }));
        await new Promise(requestAnimationFrame);
      }
      return (performance.now() - from) / 30;
    })()`);
    t.diagnostic(`drawn in ${Math.round(drawn)} ms, ${moved.toFixed(1)} ms a frame`);
    assert.ok(drawn < 5_000);
    assert.ok(moved < 100);
  });

  test("asks nothing of any other host and breaks no rule of its policy", () => {
    const elsewhere = page.requests.filter(
      (url) => !url.startsWith(app.url) && url !== "about:blank",
    );
    assert.deepEqual(elsewhere, []);
    // The refused reads and openings above are the only errors.
    assert.deepEqual(
      page.errors.filter((one) => !one.includes("502 (Bad Gateway)")),
      [],
    );
  });
});
