// .excalidrawlib files: reading their items, and turning one into new elements for a drawing.
import { duplicateElements, getCommonBounds } from "@excalidraw/element";
import { randomId } from "@excalidraw/common";
import { normalizeElement } from "./document.js";

export const LIBRARY_EXT = ".excalidrawlib";

const liveElements = (elements) => Array.isArray(elements)
  ? elements.filter((e) => e && typeof e === "object" && e.type && e.id && !e.isDeleted).map(normalizeElement)
  : [];

/** Items without a name (all of a version 1 file's) are called by their first text, else by number. */
function itemName(item, elements, n) {
  if (typeof item?.name === "string" && item.name.trim()) return item.name.trim();
  const text = elements.find((e) => e.type === "text" && e.text?.trim())?.text.trim().split("\n")[0];
  return text || `Item ${n}`;
}

/**
 * The items of an .excalidrawlib file: `[{ name, elements }]`, in file order, without empty or
 * removed ones. Version 2 files hold `libraryItems: [{ id, name, elements, status }]`; version 1
 * files hold `library: [[...elements]]`. Throws on text that is not a library.
 */
export function parseLibrary(text) {
  const data = JSON.parse(text);
  if (!data || typeof data !== "object" || (data.type && data.type !== "excalidrawlib")) {
    throw new Error("not an Excalidraw library (expected type \"excalidrawlib\")");
  }
  const raw = Array.isArray(data.libraryItems) ? data.libraryItems.map((item) => ({ item, elements: item?.elements }))
    : Array.isArray(data.library) ? data.library.map((elements) => ({ item: null, elements }))
    : null;
  if (!raw) throw new Error("no libraryItems or library list");
  const items = [];
  for (const { item, elements } of raw) {
    const els = liveElements(elements);
    if (els.length) items.push({ name: itemName(item, els, items.length + 1), elements: els });
  }
  return items;
}

/**
 * New elements for a drawing from a library item's: fresh ids, seeds and version nonces, groups,
 * labels and arrow bindings remapped among the copies (bindings to anything outside the item are
 * dropped), and moved so the item's centre is at `at` (scene coordinates). An item of several
 * elements is grouped, as Excalidraw does, so it moves as one.
 */
export function instantiateItem(elements, at) {
  const { duplicatedElements } = duplicateElements({ type: "everything", elements, randomizeSeed: true });
  const ids = new Set(duplicatedElements.map((e) => e.id));
  const [x1, y1, x2, y2] = getCommonBounds(duplicatedElements);
  const dx = at.x - (x1 + x2) / 2;
  const dy = at.y - (y1 + y2) / 2;
  const outer = (e) => e.groupIds?.[e.groupIds.length - 1];
  const shared = outer(duplicatedElements[0]);
  const group = duplicatedElements.length > 1 && !(shared && duplicatedElements.every((e) => outer(e) === shared)) ? randomId() : null;
  return duplicatedElements.map((e) => ({
    ...e,
    x: e.x + dx,
    y: e.y + dy,
    // Fractional order keys come from the library; the scene gives the copies new ones.
    index: null,
    frameId: e.frameId && ids.has(e.frameId) ? e.frameId : null,
    groupIds: group ? [...(e.groupIds ?? []), group] : e.groupIds,
  }));
}

/** Whether every word of the query appears, in any case, somewhere in the fields. */
export function matches(query, ...fields) {
  const hay = fields.join(" ").toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}
