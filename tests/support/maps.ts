/** Documents of `planar map --json` for tests. */
import type { Link, MappedItem, PlanarMap, Project } from "../../src/domain/map.js";

export const EMPTY: PlanarMap = {
  version: 1,
  registry: null,
  projects: [],
  workspaces: [],
  links: [],
  items: [],
};

export function project(id: string, more: Partial<Project> = {}): Project {
  return {
    id,
    name: id,
    folder: `/work/${id}`,
    folder_present: true,
    workspace: null,
    repositories: [{ name: "code", path: `/work/${id}`, present: true }],
    items: [],
    state: "ok",
    ...more,
  };
}

export function link(from: string, to: string, more: Partial<Link> = {}): Link {
  return {
    from,
    to,
    name: to,
    known: true,
    versions_behind: 0,
    resolves: true,
    state: "current",
    ...more,
  };
}

export function mapOf(projects: Project[], links: Link[] = [], more: Partial<PlanarMap> = {}) {
  const names = [...new Set(projects.flatMap((one) => (one.workspace ? [one.workspace] : [])))];
  return {
    ...EMPTY,
    registry: "r",
    projects,
    links,
    workspaces: names.map((name) => ({
      name,
      projects: projects
        .filter((one) => one.workspace === name)
        .map((one) => ({ id: one.id, name: one.name })),
    })),
    ...more,
  } satisfies PlanarMap;
}

/** A machine with workspaces, a cycle, an empty workspace and every state. */
export function sample(): PlanarMap {
  const items: MappedItem[] = [
    {
      id: 1,
      status: "active",
      title: "Draw the second level",
      next_step: "lay out the rooms\nbroken <img src=x onerror=alert(1)>",
      repositories: ["/work/game"],
      projects: [{ id: "game", name: "Lantern" }],
    },
    {
      id: 2,
      status: "blocked",
      title: "Loose end",
      next_step: "ask",
      repositories: [],
      projects: [],
    },
  ];
  const own = items.slice(0, 1).map(({ projects: _, ...item }) => item);
  const map = mapOf(
    [
      project("game", { name: "Lantern", workspace: "games", state: "broken", items: own }),
      project("engine", { name: "Ember engine", workspace: "games" }),
      project("tools", { name: "Level tools", workspace: "games" }),
      project("audio", { name: "Audio kit", workspace: "libraries", state: "behind" }),
      project("math", { name: "Math", workspace: "libraries" }),
      project("site", {
        name: "<b>ok</b> \u202eevil",
        state: "gone",
        folder_present: false,
        repositories: [{ name: "code", path: "/work/site", present: false }],
      }),
      project("notes", { name: "" }),
    ],
    [
      link("game", "physics", { name: null, known: false, state: "broken", resolves: false }),
      link("game", "engine", { state: "behind", versions_behind: 3 }),
      link("engine", "audio", { state: "unknown", versions_behind: null }),
      link("audio", "math", { state: "behind", versions_behind: 1 }),
      link("tools", "engine"),
      link("engine", "tools"),
      link("engine", "math"),
    ],
    { items },
  );
  map.workspaces.push({ name: "ideas", projects: [] });
  return map;
}

/**
 * 14 projects and 10 links close together: a long chain, a row, two projects of
 * one name, long titles and names.
 */
export function crowded(): PlanarMap {
  const first = "Second workspace of ours";
  const second = "Shared libraries for all the games";
  const behind = (versions_behind: number) => ({ state: "behind", versions_behind });
  const broken = { state: "broken", resolves: false, versions_behind: 2 };
  const unknown = { state: "unknown", versions_behind: null };
  return mapOf(
    [
      project("app", { name: "App", workspace: first, state: "broken" }),
      project("core", { name: "Core", workspace: first, state: "behind" }),
      project("base", { name: "Base", workspace: first }),
      project("dup1", { name: "Twin", workspace: first, state: "behind" }),
      project("dup2", { name: "Twin", workspace: first }),
      project("spaces", { name: "Spaces", workspace: second }),
      project("zeta", { name: "Zeta", workspace: second }),
      project("eta", { name: "Eta", workspace: second }),
      project("theta", { name: "Theta", workspace: second }),
      project("iota", { name: "Iota" }),
      project("kappa", { name: "Kappa" }),
      project("lambda", { name: "Lambda" }),
      project("mu", { name: "Mu" }),
      project("nu", { name: "Nu" }),
    ],
    [
      link("app", "core", behind(1)),
      link("core", "base", behind(2)),
      link("app", "base", broken),
      link("dup1", "dup2", behind(1)),
      link("spaces", "zeta", unknown),
      link("zeta", "eta", unknown),
      link("spaces", "eta", broken),
      link("theta", "spaces"),
      link("iota", "kappa", behind(3)),
      link("app", "dup1", behind(1)),
    ],
  );
}

/** 300 projects in 12 workspaces, 1,000 links and 3,000 items. */
export function large(): PlanarMap {
  let seed = 7;
  const random = (below: number) => {
    seed = (seed * 48_271) % 2_147_483_647;
    return seed % below;
  };
  const projects = Array.from({ length: 300 }, (_, at) =>
    project(`p${at}`, {
      name: `Project number ${at}`,
      workspace: at % 25 === 0 ? null : `workspace ${at % 12}`,
    }),
  );
  const pairs = new Set<string>();
  const links: Link[] = [];
  while (links.length < 1_000) {
    const [from, to] = [random(300), random(300)];
    if (from === to || pairs.has(`${from} ${to}`)) continue;
    pairs.add(`${from} ${to}`);
    const state = random(10) === 0 ? "behind" : "current";
    links.push(link(`p${from}`, `p${to}`, { state, versions_behind: state === "behind" ? 2 : 0 }));
  }
  const items: MappedItem[] = Array.from({ length: 3_000 }, (_, at) => {
    const owner = projects[at % 300] as Project;
    const item = {
      id: at + 1,
      status: "active",
      title: `Item ${at + 1} of the work on ${owner.name}`,
      next_step: "Write the next part and check it against the last reading.",
      repositories: [owner.folder],
    };
    owner.items.push(item);
    return { ...item, projects: [{ id: owner.id, name: owner.name }] };
  });
  return mapOf(projects, links, { items });
}
