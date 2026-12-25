/**
 * The document of `planar map --json`, parsed where it enters the server and
 * again where it enters the page. Members not named here are ignored.
 */

/** A project's ID and name. */
export interface ProjectRef {
  id: string;
  name: string;
}

/** A repository of a project and whether its path is a directory. */
export interface Repository {
  name: string;
  path: string;
  present: boolean;
}

/** A work item in flight. */
export interface Item {
  id: number;
  status: string;
  title: string;
  next_step: string;
  repositories: string[];
}

/** A work item in flight and the registered projects it names. */
export interface MappedItem extends Item {
  projects: ProjectRef[];
}

/** A registered project. `state` is planar's word for it. */
export interface Project {
  id: string;
  name: string;
  folder: string;
  folder_present: boolean;
  workspace: string | null;
  repositories: Repository[];
  items: Item[];
  state: string;
}

/** A requirement of `from` on `to`. `known` is false when `to` is not registered. */
export interface Link {
  from: string;
  to: string;
  name: string | null;
  known: boolean;
  versions_behind: number | null;
  resolves: boolean;
  state: string;
}

/** A named group of projects, possibly empty. */
export interface Workspace {
  name: string;
  projects: ProjectRef[];
}

/** The whole map of one reading. */
export interface PlanarMap {
  version: 1;
  registry: string | null;
  projects: Project[];
  workspaces: Workspace[];
  links: Link[];
  items: MappedItem[];
}

/** The document does not have the shape this page reads. */
export class ShapeError extends Error {
  constructor(readonly field: string) {
    super(`planar's answer has no usable ${field}`);
  }
}

/** The document is older than this page: a member it needs is not there. */
export class TooOld extends ShapeError {}

/** The document has a version this page does not read. */
export class OtherVersion extends ShapeError {
  constructor(readonly version: unknown) {
    super("version");
  }
}

type Fields = Record<string, unknown>;
type Parse<T> = (value: unknown, at: string) => T;

const fields: Parse<Fields> = (value, at) => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new ShapeError(at);
  return value as Fields;
};
const text: Parse<string> = (value, at) => {
  if (typeof value !== "string") throw new ShapeError(at);
  return value;
};
const flag: Parse<boolean> = (value, at) => {
  if (typeof value !== "boolean") throw new ShapeError(at);
  return value;
};
const integer: Parse<number> = (value, at) => {
  if (typeof value !== "number" || !Number.isInteger(value)) throw new ShapeError(at);
  return value;
};
const nullable =
  <T>(parse: Parse<T>): Parse<T | null> =>
  (value, at) =>
    value === null ? null : parse(value, at);
const list =
  <T>(parse: Parse<T>): Parse<T[]> =>
  (value, at) => {
    if (!Array.isArray(value)) throw new ShapeError(at);
    return value.map((one, index) => parse(one, `${at}[${index}]`));
  };

const ref: Parse<ProjectRef> = (value, at) => {
  const o = fields(value, at);
  return { id: text(o.id, `${at}.id`), name: text(o.name, `${at}.name`) };
};
const repository: Parse<Repository> = (value, at) => {
  const o = fields(value, at);
  return {
    name: text(o.name, `${at}.name`),
    path: text(o.path, `${at}.path`),
    present: flag(o.present, `${at}.present`),
  };
};
const item: Parse<Item> = (value, at) => {
  const o = fields(value, at);
  return {
    id: integer(o.id, `${at}.id`),
    status: text(o.status, `${at}.status`),
    title: text(o.title, `${at}.title`),
    next_step: text(o.next_step, `${at}.next_step`),
    repositories: list(text)(o.repositories, `${at}.repositories`),
  };
};
const mappedItem: Parse<MappedItem> = (value, at) => ({
  ...item(value, at),
  projects: list(ref)(fields(value, at).projects, `${at}.projects`),
});
const project: Parse<Project> = (value, at) => {
  const o = fields(value, at);
  for (const member of ["folder_present", "items", "state"]) {
    if (o[member] === undefined) throw new TooOld(`${at}.${member}`);
  }
  return {
    id: text(o.id, `${at}.id`),
    name: text(o.name, `${at}.name`),
    folder: text(o.folder, `${at}.folder`),
    folder_present: flag(o.folder_present, `${at}.folder_present`),
    workspace: nullable(text)(o.workspace, `${at}.workspace`),
    repositories: list(repository)(o.repositories, `${at}.repositories`),
    items: list(item)(o.items, `${at}.items`),
    state: text(o.state, `${at}.state`),
  };
};
const link: Parse<Link> = (value, at) => {
  const o = fields(value, at);
  return {
    from: text(o.from, `${at}.from`),
    to: text(o.to, `${at}.to`),
    name: nullable(text)(o.name, `${at}.name`),
    known: flag(o.known, `${at}.known`),
    versions_behind: nullable(integer)(o.versions_behind, `${at}.versions_behind`),
    resolves: flag(o.resolves, `${at}.resolves`),
    state: text(o.state, `${at}.state`),
  };
};
const workspace: Parse<Workspace> = (value, at) => {
  const o = fields(value, at);
  return { name: text(o.name, `${at}.name`), projects: list(ref)(o.projects, `${at}.projects`) };
};

/**
 * Parses the document.
 * @throws TooOld when it is the shorter document of an older planar.
 * @throws OtherVersion when its version is not 1.
 * @throws ShapeError when a member is not what it should be.
 */
export function parseMap(value: unknown): PlanarMap {
  const o = fields(value, "document");
  if (o.version !== 1) throw new OtherVersion(o.version);
  for (const member of ["workspaces", "links", "items"]) {
    if (o[member] === undefined) throw new TooOld(member);
  }
  return {
    version: 1,
    registry: nullable(text)(o.registry, "registry"),
    projects: list(project)(o.projects, "projects"),
    workspaces: list(workspace)(o.workspaces, "workspaces"),
    links: list(link)(o.links, "links"),
    items: list(mappedItem)(o.items, "items"),
  };
}
