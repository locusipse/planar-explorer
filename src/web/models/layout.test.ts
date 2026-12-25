import assert from "node:assert/strict";
import { test } from "node:test";
import {
  crowded,
  EMPTY,
  large,
  link,
  mapOf,
  project,
  sample,
} from "../../../tests/support/maps.js";
import { arrows, bounds, type Drawing, draw, labeller, NODE, type Rect } from "./layout.js";

function apart(drawing: Drawing) {
  const placed = [...drawing.nodes.values()];
  for (const [at, a] of placed.entries()) {
    for (const b of placed.slice(at + 1)) {
      assert.ok(Math.abs(a.x - b.x) >= NODE.width || Math.abs(a.y - b.y) >= NODE.height);
    }
  }
  for (const box of drawing.boxes) {
    for (const id of box.ids) {
      const node = drawing.nodes.get(id);
      assert.ok(node && node.x >= box.x && node.x + NODE.width <= box.x + box.width);
      assert.ok(node.y >= box.y && node.y + NODE.height <= box.y + box.height);
    }
  }
}

test("every project is drawn once, in its box, empty workspaces included", () => {
  const drawing = draw(sample());
  apart(drawing);
  assert.deepEqual(
    drawing.boxes.map((box) => [box.kind, box.name, box.ids.length]),
    [
      ["workspace", "games", 3],
      ["workspace", "libraries", 2],
      ["workspace", "ideas", 0],
      ["none", "", 2],
      ["unknown", "", 1],
    ],
  );
  assert.ok(drawing.nodes.has("physics"));
});

test("a project is above what it requires, cycles and all", () => {
  const drawing = draw(
    mapOf(
      [project("a"), project("b"), project("c")],
      [link("c", "b"), link("b", "a"), link("a", "c"), link("a", "a")],
    ),
  );
  apart(drawing);
  assert.equal(new Set([...drawing.nodes.values()].map((at) => at.y)).size, 3);
});

test("nothing is drawn of an empty map", () => {
  assert.deepEqual(draw(EMPTY), { boxes: [], nodes: new Map(), width: 0, height: 0 });
});

test("an arrow goes round a project that stands between", () => {
  const nodes = new Map([
    ["top", { x: 0, y: 0 }],
    ["between", { x: 0, y: 120 }],
    ["bottom", { x: 0, y: 240 }],
  ]);
  const route = arrows(nodes);
  const near = route("top", "between", 0);
  const far = route("top", "bottom", 0);
  assert.equal(near?.along(0.5).x, NODE.width / 2);
  const middle = far?.along(0.5).x ?? Number.NaN;
  assert.ok(middle > NODE.width || middle < 0);
  assert.equal(route("top", "nobody", 0), null);
});

test("an arrow goes further round when the near sides are taken too", () => {
  const nodes = new Map([
    ["top", { x: 0, y: 0 }],
    ["left", { x: -248, y: 120 }],
    ["between", { x: 0, y: 120 }],
    ["right", { x: 200, y: 120 }],
    ["bottom", { x: 0, y: 240 }],
  ]);
  const drawn = arrows(nodes)("top", "bottom", 0);
  assert.ok(drawn);
  for (let step = 0; step <= 100; step++) {
    const point = drawn.along(step / 100);
    for (const id of ["left", "between", "right"]) {
      const node = nodes.get(id) as { x: number; y: number };
      const [x, y] = [point.x - node.x, point.y - node.y];
      assert.ok(!(x > 0 && x < NODE.width && y > 0 && y < NODE.height), `behind ${id}`);
    }
  }
});

test("labels keep off the nodes and each other, inside the drawing's bounds", () => {
  const map = crowded();
  const drawing = draw(map);
  const route = arrows(drawing.nodes);
  const place = labeller(drawing);
  const made = map.links.map((one) => {
    const drawn = route(one.from, one.to, 0);
    assert.ok(drawn);
    return { drawn, room: place(drawn.along, "broken, 2 versions behind".length) };
  });
  const whole = bounds(
    drawing,
    made.flatMap((one) => one.drawn.reach),
    made.map((one) => one.room),
  );
  const meets = (a: Rect, b: Rect) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  for (const [index, { room }] of made.entries()) {
    for (const node of drawing.nodes.values()) assert.ok(!meets(room, { ...node, ...NODE }));
    for (const other of made.slice(index + 1)) assert.ok(!meets(room, other.room));
    assert.ok(room.x >= whole.x && room.x + room.width <= whole.x + whole.width);
    assert.ok(room.y >= whole.y && room.y + room.height <= whole.y + whole.height);
  }
});

test("300 projects and 1,000 links are laid out quickly", () => {
  const map = large();
  const from = performance.now();
  const drawing = draw(map);
  const route = arrows(drawing.nodes);
  for (const one of map.links) assert.ok(route(one.from, one.to, 0));
  assert.ok(performance.now() - from < 2_000);
  apart(drawing);
});
