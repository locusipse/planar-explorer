/** The lists beside the map: projects by workspace, links, items in flight. */
import type { Link, MappedItem, PlanarMap, Project } from "../../domain/map.js";
import { alike, linkWords } from "../models/words.js";
import { badge, button, el, named, theirs } from "./dom.js";

export type Tab = "projects" | "links" | "flight";

export interface Choice {
  tab: Tab;
  filter: string;
  selected: string | null;
  select: (id: string) => void;
}

const has = (filter: string, ...values: string[]): boolean =>
  values.some((value) => value.toLowerCase().includes(filter));

/** A project's name, or its ID when it has none. */
export function called(map: PlanarMap, id: string): string {
  return map.projects.find((one) => one.id === id)?.name || id;
}

function projectRow(project: Project, choice: Choice, twin: boolean): HTMLElement {
  const id = project.id;
  return el(
    "li",
    {},
    button(
      `project:${id}`,
      () => choice.select(id),
      { class: "row", "aria-current": `${choice.selected === id}` },
      badge(project.state),
      named(project.name || id, id, twin, 80),
      project.items.length
        ? el("span", { class: "quiet" }, `${project.items.length} in flight`)
        : null,
    ),
  );
}

function projects(map: PlanarMap, choice: Choice): HTMLElement[] {
  const groups: { head: Node[]; members: Project[] }[] = map.workspaces.map((workspace) => ({
    head: [el("span", { class: "quiet" }, "Workspace "), theirs(workspace.name, 80)],
    members: map.projects.filter((one) => one.workspace === workspace.name),
  }));
  const none = map.projects.filter((one) => one.workspace === null);
  if (none.length) {
    groups.push({ head: [document.createTextNode("In no workspace")], members: none });
  }
  const twins = alike(map);
  return groups.flatMap(({ head, members }) => {
    const found = members.filter((one) => has(choice.filter, one.name, one.id));
    if (choice.filter && !found.length) return [];
    return [
      el("h3", {}, ...head),
      found.length
        ? el("ul", {}, ...found.map((one) => projectRow(one, choice, twins.has(one.id))))
        : el("p", { class: "quiet" }, "No projects"),
    ];
  });
}

function linkRow(map: PlanarMap, link: Link, choice: Choice, twins: Set<string>): HTMLElement {
  const end = (id: string) => named(called(map, id), id, twins.has(id), 80);
  return el(
    "li",
    {},
    button(
      `link:${JSON.stringify([link.from, link.to])}`,
      () => choice.select(link.from),
      { class: "row" },
      badge(link.state, linkWords(link)),
      el(
        "span",
        {},
        end(link.from),
        el("span", { class: "quiet" }, " requires "),
        end(link.to),
        link.known ? null : el("span", { class: "quiet" }, " (not registered)"),
      ),
    ),
  );
}

/** One item of work, with the projects it names when `map` is given. */
export function itemRow(item: MappedItem | PlanarMap["projects"][number]["items"][number]) {
  return el(
    "div",
    { class: "item" },
    el("p", {}, el("span", { class: "quiet" }, `#${item.id} `), badge("other", item.status)),
    el("p", { class: "quoted title" }, theirs(item.title, 300)),
    el("p", { class: "label" }, "Next step"),
    el("p", { class: "quoted" }, theirs(item.next_step)),
  );
}

function flight(map: PlanarMap, choice: Choice): HTMLElement[] {
  const found = map.items.filter((item) =>
    has(
      choice.filter,
      item.title,
      item.next_step,
      ...item.projects.flatMap((one) => [one.name, one.id]),
    ),
  );
  const twins = alike(map);
  return [
    el(
      "ul",
      {},
      ...found.map((item) =>
        el(
          "li",
          {},
          itemRow(item),
          item.projects.length
            ? el(
                "p",
                { class: "chips" },
                ...item.projects.map((one) =>
                  button(
                    `item:${item.id}:${one.id}`,
                    () => choice.select(one.id),
                    { class: "chip" },
                    named(one.name || one.id, one.id, twins.has(one.id), 60),
                  ),
                ),
              )
            : el("p", { class: "quiet" }, "In no registered project"),
        ),
      ),
    ),
  ];
}

export function lists(map: PlanarMap, choice: Choice): HTMLElement[] {
  let shown: HTMLElement[];
  if (choice.tab === "projects") shown = projects(map, choice);
  else if (choice.tab === "flight") shown = flight(map, choice);
  else {
    const found = map.links.filter((link) =>
      has(choice.filter, called(map, link.from), link.from, called(map, link.to), link.to),
    );
    const twins = alike(map);
    shown = [el("ul", {}, ...found.map((link) => linkRow(map, link, choice, twins)))];
  }
  if (shown.length && shown.some((one) => one.childElementCount > 0 || one.tagName !== "UL")) {
    return shown;
  }
  const nothing = { projects: "No project", links: "No link", flight: "Nothing in flight" };
  return [
    el(
      "p",
      { class: "quiet" },
      choice.filter ? "Nothing matches the filter." : nothing[choice.tab],
    ),
  ];
}
