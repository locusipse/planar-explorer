/** The facts of the selected project. */
import type { Link, PlanarMap, Project } from "../../domain/map.js";
import { alike, linkWords, meaning } from "../models/words.js";
import { badge, button, el, named, theirs } from "./dom.js";
import { called, itemRow } from "./lists.js";

/** How the opening of a project's viewer stands. */
export type Opening =
  | { is: "starting" }
  | { is: "open"; url: string }
  | { is: "failed"; message: string; said: string };

export interface Actions {
  select: (id: string) => void;
  open: (id: string) => void;
  opening: Opening | undefined;
}

const there = (present: boolean): HTMLElement =>
  present ? badge("ok", "there") : badge("gone", "missing");

function links(
  map: PlanarMap,
  title: string,
  found: Link[],
  other: (link: Link) => string,
  actions: Actions,
): HTMLElement[] {
  const twins = alike(map);
  return [
    el("h3", {}, title),
    found.length
      ? el(
          "ul",
          {},
          ...found.map((link) => {
            const id = other(link);
            const registered = map.projects.some((one) => one.id === id);
            return el(
              "li",
              {},
              button(
                `${title}:${id}`,
                () => actions.select(id),
                { class: "row" },
                badge(link.state, linkWords(link)),
                named(called(map, id), id, twins.has(id), 80),
                registered ? null : el("span", { class: "quiet" }, "not registered"),
              ),
            );
          }),
        )
      : el("p", { class: "quiet" }, "None"),
  ];
}

function viewer(project: Project, actions: Actions): HTMLElement {
  const opening = actions.opening;
  const press = button(
    `open:${project.id}`,
    () => actions.open(project.id),
    { class: "primary" },
    "Open in Forma",
  );
  press.disabled = !project.folder_present;
  // While it starts it stays focusable, so that the keyboard keeps its place.
  if (opening?.is === "starting") press.setAttribute("aria-disabled", "true");
  const block = el("div", { class: "open" }, press);
  if (!project.folder_present) {
    block.append(el("p", { class: "quiet" }, "The folder is not there, so it cannot be opened."));
  }
  const status = el("div", { role: "status" });
  if (opening?.is === "starting") status.append(el("p", {}, "Starting Forma's viewer…"));
  if (opening?.is === "open") {
    status.append(
      el(
        "p",
        {},
        "Forma's viewer was opened. ",
        el("a", { href: opening.url, target: "_blank", rel: "noopener" }, "Open its page"),
      ),
    );
  }
  if (opening?.is === "failed") {
    status.append(el("p", {}, opening.message));
    if (opening.said) status.append(el("pre", { class: "said" }, theirs(opening.said, 4_000)));
  }
  block.append(status);
  return block;
}

export function details(map: PlanarMap, id: string | null, actions: Actions): HTMLElement[] {
  if (id === null) {
    return [el("p", { class: "quiet" }, "Select a project on the map or in a list.")];
  }
  const project = map.projects.find((one) => one.id === id);
  const required = map.links.filter((one) => one.to === id);
  if (!project) {
    if (!required.length) {
      return [el("p", { class: "quiet" }, "The selected project is no longer in the registry.")];
    }
    return [
      el("h2", {}, theirs(id, 200)),
      el("p", {}, badge("unknown"), " This project is not registered on this machine."),
      ...links(map, "Required by", required, (link) => link.from, actions),
    ];
  }
  return [
    el("h2", {}, theirs(project.name || project.id, 200)),
    el("p", {}, badge(project.state), " ", meaning(project.state)),
    viewer(project, actions),
    el(
      "dl",
      {},
      el("dt", {}, "ID"),
      el("dd", {}, theirs(project.id)),
      el("dt", {}, "Workspace"),
      el(
        "dd",
        {},
        project.workspace === null
          ? el("span", { class: "quiet" }, "none")
          : theirs(project.workspace),
      ),
      el("dt", {}, "Folder"),
      el("dd", {}, theirs(project.folder), " ", there(project.folder_present)),
    ),
    el("h3", {}, "Repositories"),
    project.repositories.length
      ? el(
          "ul",
          {},
          ...project.repositories.map((one) =>
            el(
              "li",
              { class: "repository" },
              theirs(one.name, 120),
              " ",
              there(one.present),
              el("p", { class: "path" }, theirs(one.path)),
            ),
          ),
        )
      : el("p", { class: "quiet" }, "None"),
    ...links(
      map,
      "Requires",
      map.links.filter((one) => one.from === id),
      (link) => link.to,
      actions,
    ),
    ...links(map, "Required by", required, (link) => link.from, actions),
    el("h3", {}, "In flight"),
    project.items.length
      ? el("ul", {}, ...project.items.map((one) => el("li", {}, itemRow(one))))
      : el("p", { class: "quiet" }, "Nothing in flight"),
  ];
}
