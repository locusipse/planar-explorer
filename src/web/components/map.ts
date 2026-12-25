/** The drawing: a box per workspace, a node per project, an arrow per link. */
import type { Link, PlanarMap, Project } from "../../domain/map.js";
import {
  type Arrow,
  arrows,
  bounds,
  type Drawing,
  draw,
  labeller,
  NODE,
  type Point,
  type Rect,
} from "../models/layout.js";
import { shown } from "../models/text.js";
import { alike, linkWords, tone } from "../models/words.js";
import { svg } from "./dom.js";

const NAME_MOST = 26;
const DENSE = 200;
const ZOOM = { least: 0.03, most: 2.5 };

function cut(value: string, most: number): string {
  const points = Array.from(shown(value, most + 1));
  return points.length > most ? `${points.slice(0, most - 1).join("")}…` : points.join("");
}

/** An ID cut in its middle: IDs often differ only at their ends. */
function cutMiddle(value: string): string {
  const points = Array.from(shown(value));
  return points.length > 12
    ? `${points.slice(0, 5).join("")}…${points.slice(-6).join("")}`
    : points.join("");
}

export class MapView {
  readonly element = svg("svg", { class: "map", role: "group", "aria-label": "Map of projects" });
  private readonly world = svg("g");
  private drawing: Drawing = { boxes: [], nodes: new Map(), width: 0, height: 0 };
  private extent: Rect = { x: 0, y: 0, width: 0, height: 0 };
  private nodes = new Map<string, SVGGElement>();
  private edges: { link: Link; parts: SVGElement[] }[] = [];
  private selected: string | null = null;
  private view = { x: 0, y: 0, k: 1 };
  /** Set once the person pans or zooms: the map is then left where they put it. */
  private moved = false;

  constructor(private readonly select: (id: string) => void) {
    this.element.append(this.markers(), this.world);
    this.listen();
    new ResizeObserver(() => {
      if (!this.moved) this.fit();
    }).observe(this.element);
  }

  show(map: PlanarMap): void {
    this.drawing = draw(map);
    this.nodes = new Map();
    this.edges = [];
    const boxes = svg("g");
    const lines = svg("g");
    const nodes = svg("g");
    const labels = svg("g", { "aria-hidden": "true" });

    for (const box of this.drawing.boxes) {
      const title =
        box.kind === "workspace"
          ? cut(box.name, Math.floor((box.width - 100) / 8))
          : box.kind === "none"
            ? "In no workspace"
            : "Not registered here";
      const group = svg("g", { class: `box box-${box.kind}` });
      // A nested svg clips a title that is wider than its box.
      const head = svg(
        "svg",
        { x: box.x, y: box.y, width: box.width - 10, height: 34 },
        svg(
          "text",
          { x: 14, y: 23 },
          ...(box.kind === "workspace"
            ? [svg("tspan", { class: "box-kind" }, "Workspace "), svg("tspan", {}, title)]
            : [svg("tspan", { class: "box-kind" }, title)]),
        ),
      );
      group.append(
        svg("rect", { x: box.x, y: box.y, width: box.width, height: box.height, rx: 10 }),
        head,
      );
      if (box.kind === "workspace") {
        group.append(svg("title", {}, `Workspace ${shown(box.name)}`));
      }
      if (box.ids.length === 0) {
        group.append(
          svg("text", { x: box.x + 14, y: box.y + 62, class: "box-empty" }, "No projects"),
        );
      }
      boxes.append(group);
    }

    const projects = new Map(map.projects.map((one) => [one.id, one]));
    const twins = alike(map);
    for (const [id, at] of this.drawing.nodes) {
      const node = this.node(id, projects.get(id), at, twins.has(id));
      this.nodes.set(id, node);
      nodes.append(node);
    }

    const route = arrows(this.drawing.nodes);
    const pairs = new Set(map.links.map((one) => JSON.stringify([one.from, one.to])));
    const routed: { link: Link; drawn: Arrow; words: string }[] = [];
    for (const link of map.links) {
      const twin = pairs.has(JSON.stringify([link.to, link.from]));
      const drawn = route(link.from, link.to, twin ? (link.from < link.to ? -28 : 28) : 0);
      if (drawn) routed.push({ link, drawn, words: shown(linkWords(link), 40) });
    }
    // The labels always on show are placed first, and so get the best room.
    const place = labeller(this.drawing);
    const quiet = (one: { link: Link }) => Number(one.link.state === "current");
    const rooms = new Map(
      [...routed]
        .sort((a, b) => quiet(a) - quiet(b))
        .map((one) => [one.link, place(one.drawn.along, Array.from(one.words).length)]),
    );
    this.extent = bounds(
      this.drawing,
      routed.flatMap((one) => one.drawn.reach),
      [...rooms.values()],
    );
    for (const { link, drawn, words } of routed) {
      const room = rooms.get(link) as Rect;
      const style = tone(link.state);
      const line = svg("path", {
        d: drawn.path,
        class: `edge tone-${style}`,
        "marker-end": `url(#tip-${style})`,
        "data-from": link.from,
        "data-to": link.to,
      });
      const label = svg(
        "text",
        {
          x: room.x + room.width / 2,
          y: room.y + room.height / 2 + 4,
          class: `edge-label tone-${style}${link.state === "current" ? " quiet-label" : ""}`,
        },
        words,
      );
      lines.append(line);
      labels.append(label);
      this.edges.push({ link, parts: [line, label] });
    }

    // With very many links, only the selected project's stand out.
    this.element.classList.toggle("dense", map.links.length > DENSE);
    this.world.replaceChildren(boxes, lines, nodes, labels);
    this.highlight(this.selected);
    if (!this.moved) this.fit();
  }

  /** Marks a project, its links and those they join; the rest is faded. */
  highlight(id: string | null): void {
    this.selected = id !== null && this.nodes.has(id) ? id : null;
    const near = new Set(this.selected === null ? [] : [this.selected]);
    for (const { link, parts } of this.edges) {
      const its = link.from === this.selected || link.to === this.selected;
      if (its) near.add(link.from).add(link.to);
      for (const part of parts) {
        part.classList.toggle("near", its);
        part.classList.toggle("faded", this.selected !== null && !its);
      }
    }
    let tabbable = this.selected ?? this.nodes.keys().next().value;
    const focused = this.element.querySelector<SVGGElement>(".node:focus");
    if (focused) tabbable = focused.dataset.id;
    for (const [one, node] of this.nodes) {
      node.classList.toggle("selected", one === this.selected);
      node.classList.toggle("faded", this.selected !== null && !near.has(one));
      node.setAttribute("aria-pressed", `${one === this.selected}`);
      node.setAttribute("tabindex", one === tabbable ? "0" : "-1");
    }
  }

  /** Shows all of it, no larger than life. */
  fit(): void {
    const { clientWidth: wide, clientHeight: high } = this.element;
    const { x, y, width, height } = this.extent;
    this.moved = false;
    if (!wide || !high || !width) return;
    // The zoom buttons lie over the top.
    const top = 48;
    const k = Math.max(ZOOM.least, Math.min(1, (wide - 32) / width, (high - top - 16) / height));
    this.place({
      k,
      x: (wide - width * k) / 2 - x * k,
      y: Math.max(top, (high - height * k) / 2) - y * k,
    });
  }

  zoom(by: number): void {
    this.zoomAt(by, this.element.clientWidth / 2, this.element.clientHeight / 2);
  }

  /** Brings a project to the middle, near enough to read. */
  centre(id: string): void {
    const at = this.drawing.nodes.get(id);
    if (!at) return;
    const k = Math.max(this.view.k, 0.8);
    this.moved = true;
    this.place({
      k,
      x: this.element.clientWidth / 2 - (at.x + NODE.width / 2) * k,
      y: this.element.clientHeight / 2 - (at.y + NODE.height / 2) * k,
    });
  }

  private reveal(id: string): void {
    const at = this.drawing.nodes.get(id);
    if (!at) return;
    const { x, y, k } = this.view;
    const inside =
      at.x * k + x >= 0 &&
      at.y * k + y >= 0 &&
      (at.x + NODE.width) * k + x <= this.element.clientWidth &&
      (at.y + NODE.height) * k + y <= this.element.clientHeight;
    if (!inside || k < 0.5) this.centre(id);
  }

  private place(view: { x: number; y: number; k: number }): void {
    this.view = view;
    this.world.setAttribute("transform", `translate(${view.x} ${view.y}) scale(${view.k})`);
  }

  private zoomAt(by: number, px: number, py: number): void {
    const { x, y, k } = this.view;
    const next = Math.max(ZOOM.least, Math.min(ZOOM.most, k * by));
    this.moved = true;
    this.place({ k: next, x: px - ((px - x) / k) * next, y: py - ((py - y) / k) * next });
  }

  private pan(dx: number, dy: number): void {
    this.moved = true;
    this.place({ ...this.view, x: this.view.x + dx, y: this.view.y + dy });
  }

  private node(id: string, project: Project | undefined, at: Point, twin: boolean): SVGGElement {
    const state = project ? project.state : "unknown";
    const name = project ? shown(project.name) || shown(id) || "(blank)" : shown(id) || "(blank)";
    const flying = project?.items.length ?? 0;
    const words = project
      ? `${shown(state, 20)}${flying ? ` · ${flying} in flight` : ""}`
      : "unknown · not registered";
    const called = `${words}: ${name}${twin ? `, ID ${shown(id)}` : ""}`;
    const node = svg("g", {
      class: `node tone-${tone(state)}${project ? "" : " unregistered"}`,
      role: "button",
      tabindex: -1,
      transform: `translate(${at.x} ${at.y})`,
      // The page's words come first, so that a name cannot speak for them.
      "aria-label": called,
      "data-key": `node:${id}`,
      "data-id": id,
    });
    // A nested svg clips a name that is wider than its node.
    const inside = svg(
      "svg",
      { x: 0, y: 0, width: NODE.width - 8, height: NODE.height },
      svg(
        "text",
        { x: 16, y: 24, class: "node-name" },
        cut(name, twin ? 14 : NAME_MOST),
        twin ? svg("tspan", { class: "node-id", dx: 8 }, cutMiddle(id)) : null,
      ),
      svg("text", { x: 16, y: 44, class: "node-state" }, words),
    );
    node.append(
      svg("title", {}, called),
      svg("rect", { class: "node-card", width: NODE.width, height: NODE.height, rx: 8 }),
      svg("rect", { class: "node-stripe", x: 5, y: 9, width: 4, height: NODE.height - 18, rx: 2 }),
      inside,
    );
    // A press with the pointer does not move the map under it.
    node.addEventListener("focus", () => {
      if (node.matches(":focus-visible")) this.reveal(id);
    });
    return node;
  }

  private markers(): SVGDefsElement {
    return svg(
      "defs",
      {},
      ...["ok", "current", "behind", "broken", "gone", "unknown", "other"].map((style) =>
        svg(
          "marker",
          {
            id: `tip-${style}`,
            class: `tip tone-${style}`,
            viewBox: "0 0 10 10",
            refX: 9,
            refY: 5,
            markerWidth: 9,
            markerHeight: 9,
            markerUnits: "userSpaceOnUse",
            orient: "auto-start-reverse",
          },
          svg("path", { d: "M0 0L10 5L0 10z" }),
        ),
      ),
    );
  }

  /** The nearest node from one towards an arrow key's side. */
  private neighbour(id: string, dx: number, dy: number): string | undefined {
    const from = this.drawing.nodes.get(id);
    if (!from) return undefined;
    let best: string | undefined;
    let least = Number.POSITIVE_INFINITY;
    for (const [other, at] of this.drawing.nodes) {
      const along = (at.x - from.x) * dx + (at.y - from.y) * dy;
      const off = Math.abs((at.x - from.x) * dy) + Math.abs((at.y - from.y) * dx);
      if (along <= 0) continue;
      const far = along + off * 2;
      if (far < least) {
        least = far;
        best = other;
      }
    }
    return best;
  }

  private listen(): void {
    const element = this.element;
    let drag: { x: number; y: number; travelled: number; id: string | undefined } | null = null;
    element.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      const node = (event.target as Element).closest<SVGGElement>(".node");
      drag = { x: event.clientX, y: event.clientY, travelled: 0, id: node?.dataset.id };
      element.setPointerCapture(event.pointerId);
    });
    element.addEventListener("pointermove", (event) => {
      if (!drag) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      drag.travelled += Math.abs(dx) + Math.abs(dy);
      drag.x = event.clientX;
      drag.y = event.clientY;
      if (drag.travelled > 4) this.pan(dx, dy);
    });
    element.addEventListener("pointerup", () => {
      if (drag?.id !== undefined && drag.travelled <= 4) this.select(drag.id);
      drag = null;
    });
    // Assistive technology presses a button by a click with no pointer.
    element.addEventListener("click", (event) => {
      const node = (event.target as Element).closest<SVGGElement>(".node");
      if (event.detail === 0 && node?.dataset.id !== undefined) this.select(node.dataset.id);
    });
    element.addEventListener("pointercancel", () => {
      drag = null;
    });
    element.addEventListener(
      "wheel",
      (event) => {
        const zooming = event.ctrlKey || event.metaKey;
        // Where the page scrolls, as in a narrow window, the wheel stays the page's.
        const root = document.documentElement;
        if (!zooming && root.scrollHeight > root.clientHeight) return;
        event.preventDefault();
        if (!zooming) return this.pan(-event.deltaX, -event.deltaY);
        const frame = element.getBoundingClientRect();
        this.zoomAt(
          Math.exp(-event.deltaY * 0.01),
          event.clientX - frame.left,
          event.clientY - frame.top,
        );
      },
      { passive: false },
    );
    element.addEventListener("keydown", (event) => {
      // With these held, the key is the browser's.
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const id = (event.target as SVGElement).dataset.id;
      const arrows: Record<string, [number, number]> = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      };
      const way = arrows[event.key];
      if (way && event.shiftKey) this.pan(-way[0] * 80, -way[1] * 80);
      else if (way && id !== undefined) {
        const next = this.neighbour(id, ...way);
        if (next !== undefined) {
          for (const [one, node] of this.nodes) {
            node.setAttribute("tabindex", one === next ? "0" : "-1");
          }
          this.nodes.get(next)?.focus();
        }
      } else if ((event.key === "Enter" || event.key === " ") && id !== undefined) this.select(id);
      else if (event.key === "+" || event.key === "=") this.zoom(1.25);
      else if (event.key === "-") this.zoom(0.8);
      else if (event.key === "0") this.fit();
      else return;
      event.preventDefault();
    });
  }
}
