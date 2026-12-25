/** The page: its state, the reading of the map, and what redraws when. */
import { type PlanarMap, parseMap } from "../domain/map.js";
import { Failed, openProject, readMap } from "./api/client.js";
import { details, type Opening } from "./components/details.js";
import { el, theirs } from "./components/dom.js";
import { lists, type Tab } from "./components/lists.js";
import { MapView } from "./components/map.js";

const EVERY = 10_000;

function part(id: string): HTMLElement {
  const found = document.getElementById(id);
  if (!found) throw new Error(`the page has no #${id}`);
  return found;
}

const page = {
  summary: part("summary"),
  problem: part("problem"),
  empty: part("empty"),
  lists: part("list"),
  details: part("details"),
  filter: part("filter") as HTMLInputElement,
  refresh: part("refresh") as HTMLButtonElement,
  tabs: [...document.querySelectorAll<HTMLButtonElement>("[data-tab]")],
};

const state = {
  map: null as PlanarMap | null,
  document: "",
  readAt: "",
  reading: false,
  selected: selectedInAddress(),
  tab: "projects" as Tab,
  openings: new Map<string, Opening>(),
};

const view = new MapView((id) => select(id));
part("drawing").append(view.element);

function selectedInAddress(): string | null {
  return new URLSearchParams(location.hash.slice(1)).get("project");
}

/** Redraws into an element, keeping its scroll and the focused control. */
function redraw(into: HTMLElement, children: Node[]): void {
  const focused = document.activeElement;
  const key = focused && into.contains(focused) ? focused.getAttribute("data-key") : null;
  const scrolled = into.scrollTop;
  into.replaceChildren(...children);
  into.scrollTop = scrolled;
  if (key !== null) {
    into.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)?.focus({
      preventScroll: true,
    });
  }
}

function showLists(): void {
  if (!state.map) return;
  redraw(
    page.lists,
    lists(state.map, {
      tab: state.tab,
      filter: page.filter.value.trim().toLowerCase(),
      selected: state.selected,
      select: (id) => {
        select(id);
        view.centre(id);
      },
    }),
  );
}

function showDetails(): void {
  if (!state.map) return;
  redraw(
    page.details,
    details(state.map, state.selected, {
      select: (id) => {
        select(id);
        view.centre(id);
      },
      open: (id) => void open(id),
      opening: state.selected === null ? undefined : state.openings.get(state.selected),
    }),
  );
}

function select(id: string | null): void {
  if (state.selected !== id) page.details.scrollTop = 0;
  state.selected = id;
  history.replaceState(null, "", id === null ? "#" : `#${new URLSearchParams({ project: id })}`);
  view.highlight(id);
  showLists();
  showDetails();
  // In a narrow window the facts are above the lists: bring them into sight.
  if (id !== null && matchMedia("(max-width: 900px)").matches) {
    page.details.scrollIntoView({ block: "nearest" });
  }
}

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

function showMap(map: PlanarMap): void {
  const focused = view.element.querySelector(".node:focus")?.getAttribute("data-key");
  view.show(map);
  view.highlight(state.selected);
  if (focused) {
    view.element
      .querySelector<SVGGElement>(`[data-key="${CSS.escape(focused)}"]`)
      ?.focus({ preventScroll: true });
  }
  page.empty.hidden = map.projects.length > 0;
  showLists();
  showDetails();
}

async function read(): Promise<void> {
  // One reading at a time: a slow one is waited for, never joined by another.
  if (state.reading) return;
  state.reading = true;
  page.refresh.setAttribute("aria-busy", "true");
  try {
    const document_ = await readMap();
    state.readAt = new Date().toLocaleTimeString();
    page.problem.hidden = true;
    page.problem.replaceChildren();
    if (document_ !== state.document || !state.map) {
      const map = parseMap(JSON.parse(document_));
      state.document = document_;
      state.map = map;
      showMap(map);
    }
  } catch (error) {
    const said = error instanceof Failed ? error.said : "";
    const message = error instanceof Error ? error.message : String(error);
    const stale = state.map ? ` What is shown was read at ${state.readAt}.` : "";
    const told = `${message}\n${said}\n${stale}`;
    // Unchanged, it is left alone, so that it is not announced again.
    if (page.problem.dataset.told !== told || page.problem.hidden) {
      page.problem.dataset.told = told;
      page.problem.replaceChildren(
        el("p", {}, message, stale),
        ...(said ? [el("pre", { class: "said" }, ...said.split("\n").flatMap(line))] : []),
      );
      page.problem.hidden = false;
    }
  } finally {
    state.reading = false;
    page.refresh.removeAttribute("aria-busy");
    const map = state.map;
    page.summary.textContent = map
      ? `${count(map.projects.length, "project")}, ${count(map.links.length, "link")}, ${count(map.items.length, "item")} in flight. Read at ${state.readAt}.`
      : "Nothing read yet.";
  }
}

const line = (text: string): Node[] => [theirs(text), document.createTextNode("\n")];

async function open(id: string): Promise<void> {
  if (state.openings.get(id)?.is === "starting") return;
  // The tab is made while the press is being handled, or the browser blocks it.
  const tab = window.open("", "_blank");
  if (tab) {
    tab.opener = null;
    tab.document.title = "Starting Forma's viewer";
    tab.document.body.textContent = "Starting Forma's viewer…";
  }
  state.openings.set(id, { is: "starting" });
  showDetails();
  try {
    const url = await openProject(id);
    state.openings.set(id, { is: "open", url });
    tab?.location.replace(url);
  } catch (error) {
    tab?.close();
    state.openings.set(id, {
      is: "failed",
      message: error instanceof Error ? error.message : String(error),
      said: error instanceof Failed ? error.said : "",
    });
  }
  showDetails();
}

for (const tab of page.tabs) {
  tab.addEventListener("click", () => {
    state.tab = tab.dataset.tab as Tab;
    for (const one of page.tabs) one.setAttribute("aria-pressed", `${one === tab}`);
    page.lists.scrollTop = 0;
    showLists();
  });
}
page.filter.addEventListener("input", showLists);
page.refresh.addEventListener("click", () => void read());
part("zoom-in").addEventListener("click", () => view.zoom(1.25));
part("zoom-out").addEventListener("click", () => view.zoom(0.8));
part("fit").addEventListener("click", () => view.fit());
window.addEventListener("hashchange", () => select(selectedInAddress()));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && state.selected !== null) select(null);
});

// The next reading is timed from the end of the last, and none runs unseen.
async function watch(): Promise<void> {
  if (!document.hidden) await read();
  setTimeout(() => void watch(), EVERY);
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) void read();
});
await watch();
