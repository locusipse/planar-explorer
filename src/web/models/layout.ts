/**
 * Where the map draws each project: a box per workspace, projects above those
 * they require where they can be, and the boxes packed in rows.
 */
import type { PlanarMap } from "../../domain/map.js";

export const NODE = { width: 208, height: 58 };
const GAP = { x: 40, y: 64 };
const PAD = 24;
const HEAD = 40;
const BETWEEN = 48;
const LEAST_BOX = 240;

export interface Point {
  x: number;
  y: number;
}

/** A box of the drawing. `kind` says whether its name is a workspace's. */
export interface Box extends Point {
  kind: "workspace" | "none" | "unknown";
  name: string;
  width: number;
  height: number;
  ids: string[];
}

export interface Drawing {
  boxes: Box[];
  /** The top left corner of each project's node, unregistered ones included. */
  nodes: Map<string, Point>;
  width: number;
  height: number;
}

/**
 * The layer of each project of a group: below what requires it. Links that
 * close a cycle are left out of the count.
 */
function layers(ids: string[], requires: Map<string, string[]>): string[][] {
  const inGroup = new Set(ids);
  const state = new Map<string, "open" | "done">();
  const order: string[] = [];
  const kept = new Map<string, string[]>();
  const visit = (id: string) => {
    state.set(id, "open");
    for (const to of requires.get(id) ?? []) {
      if (!inGroup.has(to) || state.get(to) === "open") continue;
      kept.set(id, [...(kept.get(id) ?? []), to]);
      if (!state.has(to)) visit(to);
    }
    state.set(id, "done");
    order.push(id);
  };
  for (const id of ids) if (!state.has(id)) visit(id);
  const depth = new Map<string, number>();
  for (const id of order.reverse()) {
    for (const to of kept.get(id) ?? []) {
      depth.set(to, Math.max(depth.get(to) ?? 0, (depth.get(id) ?? 0) + 1));
    }
  }
  const rows: string[][] = [];
  for (const id of ids) {
    const at = depth.get(id) ?? 0;
    while (rows.length <= at) rows.push([]);
    rows[at]?.push(id);
  }
  return rows;
}

function box(kind: Box["kind"], name: string, ids: string[], requires: Map<string, string[]>) {
  const most = Math.max(1, Math.min(8, Math.ceil(Math.sqrt(ids.length * 1.5))));
  const rows: string[][] = [];
  for (const layer of layers(ids, requires)) {
    for (let at = 0; at < layer.length; at += most) rows.push(layer.slice(at, at + most));
  }
  const columns = Math.max(1, ...rows.map((row) => row.length));
  const inner = columns * (NODE.width + GAP.x) - GAP.x;
  const width = Math.max(LEAST_BOX, inner + PAD * 2);
  const height =
    HEAD + PAD + (rows.length ? rows.length * (NODE.height + GAP.y) - GAP.y : NODE.height);
  const places = new Map<string, Point>();
  rows.forEach((row, down) => {
    const wide = row.length * (NODE.width + GAP.x) - GAP.x;
    row.forEach((id, across) => {
      places.set(id, {
        x: (width - wide) / 2 + across * (NODE.width + GAP.x),
        y: HEAD + down * (NODE.height + GAP.y),
      });
    });
  });
  return { box: { kind, name, ids, width, height, x: 0, y: 0 } satisfies Box, places };
}

export function draw(map: PlanarMap): Drawing {
  const requires = new Map<string, string[]>();
  for (const link of map.links) {
    requires.set(link.from, [...(requires.get(link.from) ?? []), link.to]);
  }
  const groups = new Map<string, string[]>(map.workspaces.map((one) => [one.name, []]));
  const none: string[] = [];
  for (const project of map.projects) {
    if (project.workspace === null) none.push(project.id);
    else {
      const ids = groups.get(project.workspace) ?? [];
      ids.push(project.id);
      groups.set(project.workspace, ids);
    }
  }
  const registered = new Set(map.projects.map((one) => one.id));
  const unknown = [
    ...new Set(map.links.map((one) => one.to).filter((id) => !registered.has(id))),
  ].sort();

  const made = [...groups].map(([name, ids]) => box("workspace", name, ids, requires));
  if (none.length) made.push(box("none", "", none, requires));
  if (unknown.length) made.push(box("unknown", "", unknown, requires));

  const area = made.reduce((sum, one) => sum + one.box.width * one.box.height, 0);
  const across = Math.max(Math.sqrt(area) * 1.5, ...made.map((one) => one.box.width));
  const nodes = new Map<string, Point>();
  let x = 0;
  let y = 0;
  let tallest = 0;
  let width = 0;
  for (const { box: at, places } of made) {
    if (x > 0 && x + at.width > across) {
      x = 0;
      y += tallest + BETWEEN;
      tallest = 0;
    }
    at.x = x;
    at.y = y;
    for (const [id, place] of places) nodes.set(id, { x: x + place.x, y: y + place.y });
    x += at.width + BETWEEN;
    tallest = Math.max(tallest, at.height);
    width = Math.max(width, x - BETWEEN);
  }
  return { boxes: made.map((one) => one.box), nodes, width, height: y + tallest };
}

/** An arrow's curve: its two ends and the two points that pull it. */
type Curve = [Point, Point, Point, Point];

const at = ([a, b, c, d]: Curve, t: number): Point => {
  const u = 1 - t;
  const of = (axis: "x" | "y") =>
    u * u * u * a[axis] + 3 * u * u * t * b[axis] + 3 * u * t * t * c[axis] + t * t * t * d[axis];
  return { x: of("x"), y: of("y") };
};

/** The arrow from one side of each node to the other. */
function facing(from: Point, to: Point, aside: number): Curve {
  const half = NODE.width / 2 + aside;
  const below = to.y > from.y + NODE.height;
  const above = from.y > to.y + NODE.height;
  const a = { x: from.x + half, y: from.y + (above ? 0 : NODE.height) };
  const b = { x: to.x + half, y: to.y + (below ? 0 : NODE.height) };
  if (below || above) {
    const bend = ((below ? 1 : -1) * Math.abs(b.y - a.y)) / 2;
    return [a, { x: a.x, y: a.y + bend }, { x: b.x, y: b.y - bend }, b];
  }
  // In one row, the arrow hangs below both.
  const drop = Math.min(GAP.y - 8, 28 + Math.abs(b.x - a.x) / 12) + Math.abs(aside) / 2;
  return [a, { x: a.x, y: a.y + drop }, { x: b.x, y: b.y + drop }, b];
}

/** The arrow leaving and reaching the nodes by the same side, `out` from it: left when negative. */
function beside(from: Point, to: Point, aside: number, out: number): Curve {
  const middle = NODE.height / 2 + aside / 3;
  const edge = out > 0 ? NODE.width : 0;
  const a = { x: from.x + edge, y: from.y + middle };
  const b = { x: to.x + edge, y: to.y + middle };
  const pull = (out > 0 ? Math.max(a.x, b.x) : Math.min(a.x, b.x)) + out;
  return [a, { x: pull, y: a.y }, { x: pull, y: b.y }, b];
}

// How far round the side an arrow is tried, nearest first.
const ROUND = [52, -52, 120, -120, 220, -220, 360, -360, 560, -560];

export interface Rect extends Point {
  width: number;
  height: number;
}

export interface Arrow {
  path: string;
  /** The point of the curve at `t`, from 0 to 1. */
  along: (t: number) => Point;
  /** The curve stays within these points. */
  reach: Point[];
}

const meets = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Rectangles by the cells they cover, to ask what one of them would meet. */
function taken() {
  const cells = new Map<string, Rect[]>();
  const keys = (rect: Rect): string[] => {
    const found: string[] = [];
    const last = { x: (rect.x + rect.width) / NODE.width, y: (rect.y + rect.height) / NODE.height };
    for (let x = Math.floor(rect.x / NODE.width); x <= last.x; x++) {
      for (let y = Math.floor(rect.y / NODE.height); y <= last.y; y++) found.push(`${x} ${y}`);
    }
    return found;
  };
  return {
    add(rect: Rect) {
      for (const key of keys(rect)) {
        const held = cells.get(key);
        if (held) held.push(rect);
        else cells.set(key, [rect]);
      }
    },
    meets: (rect: Rect) =>
      keys(rect).some((key) => cells.get(key)?.some((one) => meets(one, rect))),
  };
}

// The room a label takes: no narrower than its text is drawn.
const LABEL = { char: 7, height: 16 };
// Along the curve from its middle, and then off it, nearest first.
const TRIED = [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82, 0.1, 0.9];
const ASIDE = [0, ...[1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap((step) => [-9 * step, 9 * step])];

/**
 * Places the labels of arrows, one after another: each near its curve, over no
 * node and no box's title, and over no earlier label where there is room.
 * @returns the room of a label of `chars` characters
 */
export function labeller(drawing: Drawing) {
  const solid = taken();
  const labels = taken();
  for (const { x, y } of drawing.nodes.values()) {
    solid.add({ x: x - 2, y: y - 2, width: NODE.width + 4, height: NODE.height + 4 });
  }
  for (const box of drawing.boxes) {
    solid.add({ x: box.x + 8, y: box.y + 8, width: box.width - 16, height: 20 });
  }
  return (along: Arrow["along"], chars: number): Rect => {
    const width = chars * LABEL.char + 4;
    const around = (point: Point, aside: number): Rect => ({
      x: point.x - width / 2,
      y: point.y + aside - LABEL.height / 2,
      width,
      height: LABEL.height,
    });
    const points = TRIED.map(along);
    let over: Rect | undefined;
    for (const aside of ASIDE) {
      for (const point of points) {
        const room = around(point, aside);
        if (solid.meets(room)) continue;
        if (!labels.meets(room)) {
          labels.add(room);
          return room;
        }
        over ??= room;
      }
    }
    return over ?? around(along(0.5), 0);
  };
}

/** The rectangle that holds the boxes and everything else given. */
export function bounds(drawing: Drawing, points: Point[], rects: Rect[]): Rect {
  let [left, top, right, bottom] = [0, 0, drawing.width, drawing.height];
  const hold = (x: number, y: number) => {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  };
  for (const { x, y } of points) hold(x, y);
  for (const { x, y, width, height } of rects) {
    hold(x, y);
    hold(x + width, y + height);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * Draws arrows between the nodes of a drawing: straight to what it faces, or
 * round the side when that would pass behind fewer other projects.
 */
export function arrows(nodes: Map<string, Point>) {
  const cell = { x: NODE.width + GAP.x, y: NODE.height + GAP.y };
  const cells = new Map<string, string[]>();
  for (const [id, node] of nodes) {
    for (const x of new Set([node.x, node.x + NODE.width].map((v) => Math.floor(v / cell.x)))) {
      for (const y of new Set([node.y, node.y + NODE.height].map((v) => Math.floor(v / cell.y)))) {
        const key = `${x} ${y}`;
        const held = cells.get(key);
        if (held) held.push(id);
        else cells.set(key, [id]);
      }
    }
  }
  const passed = (curve: Curve, ends: string[]): number => {
    const behind = new Set<string>();
    for (let step = 1; step < 32; step++) {
      const point = at(curve, step / 32);
      const key = `${Math.floor(point.x / cell.x)} ${Math.floor(point.y / cell.y)}`;
      for (const id of cells.get(key) ?? []) {
        const node = nodes.get(id) as Point;
        const x = point.x - node.x;
        const y = point.y - node.y;
        if (!ends.includes(id) && x > 0 && x < NODE.width && y > 0 && y < NODE.height) {
          behind.add(id);
        }
      }
    }
    return behind.size;
  };

  /**
   * The arrow from one project to another; `aside` parts two arrows between the
   * same projects. null when either has no node.
   */
  return (fromId: string, toId: string, aside: number): Arrow | null => {
    const from = nodes.get(fromId);
    const to = nodes.get(toId);
    if (!from || !to) return null;
    let best = facing(from, to, aside);
    let least = passed(best, [fromId, toId]);
    for (const out of ROUND) {
      if (least === 0) break;
      const curve = beside(from, to, aside, out);
      const behind = passed(curve, [fromId, toId]);
      if (behind < least) {
        best = curve;
        least = behind;
      }
    }
    const [a, b, c, d] = best;
    return {
      path: `M${a.x} ${a.y} C${b.x} ${b.y} ${c.x} ${c.y} ${d.x} ${d.y}`,
      along: (t) => at(best, t),
      reach: best,
    };
  };
}
