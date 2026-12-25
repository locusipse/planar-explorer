/** Elements made with their text set as text; nothing here reads markup. */
import { shown } from "../models/text.js";
import { tone } from "../models/words.js";

type Child = Node | string | null;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Record<string, string> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.append(...children.filter((child) => child !== null));
  return element;
}

export function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number> = {},
  ...children: Child[]
): SVGElementTagNameMap[K] {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, `${value}`);
  element.append(...children.filter((child) => child !== null));
  return element;
}

/**
 * Anyone's text, in an element of its own that is drawn apart from the page's
 * words.
 */
export function theirs(value: string, most?: number): HTMLElement {
  const text = shown(value, most);
  return text ? el("bdi", { class: "t" }, text) : el("span", { class: "quiet" }, "(blank)");
}

/** A project's name, with its ID when `twin` says another is called the same. */
export function named(name: string, id: string, twin: boolean, most: number): HTMLElement {
  if (!twin) return theirs(name, most);
  const its = el("span", { class: "quiet id" }, "ID ", theirs(id, 60));
  return el("span", {}, theirs(name, most), " ", its);
}

/** A state, told by its word; the colour and mark only repeat it. */
export function badge(state: string, words = state): HTMLElement {
  return el("span", { class: `badge tone-${tone(state)}` }, shown(words, 60));
}

/** A button that keeps the focus across a redraw, by its key. */
export function button(
  key: string,
  press: () => void,
  attributes: Record<string, string>,
  ...children: Child[]
): HTMLButtonElement {
  const made = el("button", { type: "button", "data-key": key, ...attributes }, ...children);
  made.addEventListener("click", press);
  return made;
}
