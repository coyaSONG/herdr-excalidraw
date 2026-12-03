import "../src/shim.js";
import { describe, expect, test } from "bun:test";
import { getCommonBounds } from "@excalidraw/element";
import { instantiateItem, matches, parseLibrary } from "../src/library.js";

const rect = (id, extra = {}) => ({ id, type: "rectangle", x: 0, y: 0, width: 100, height: 50, seed: 1, versionNonce: 2, version: 3, groupIds: [], boundElements: null, ...extra });
const text = (id, containerId, value) => ({ id, type: "text", x: 10, y: 10, width: 40, height: 20, text: value, originalText: value, containerId, seed: 1, groupIds: [] });

describe("parseLibrary", () => {
  test("reads version 2 items with their names", () => {
    const lib = { type: "excalidrawlib", version: 2, libraryItems: [
      { id: "a", status: "published", name: "Server", elements: [rect("r1")] },
      { id: "b", status: "unpublished", name: "", elements: [rect("r2"), text("t2", "r2", "Queue")] },
    ] };
    const items = parseLibrary(JSON.stringify(lib));
    expect(items.map((i) => i.name)).toEqual(["Server", "Queue"]);
    expect(items[1].elements.map((e) => e.id)).toEqual(["r2", "t2"]);
  });

  test("reads version 1 lists of elements, naming them by text or number", () => {
    const lib = { type: "excalidrawlib", version: 1, library: [[rect("r1")], [rect("r2"), text("t2", null, "Cache\nlayer")]] };
    expect(parseLibrary(JSON.stringify(lib)).map((i) => i.name)).toEqual(["Item 1", "Cache"]);
  });

  test("drops deleted elements, malformed entries and items left empty", () => {
    const lib = { type: "excalidrawlib", library: [[rect("r1", { isDeleted: true })], [null, { type: "rectangle" }, rect("r2")], "junk"] };
    const items = parseLibrary(JSON.stringify(lib));
    expect(items).toHaveLength(1);
    expect(items[0].elements.map((e) => e.id)).toEqual(["r2"]);
  });

  test("fills defaults older files lack", () => {
    const lib = { type: "excalidrawlib", library: [[{ id: "r", type: "rectangle", x: 0, y: 0, width: 1, height: 1, strokeSharpness: "round" }]] };
    const [el] = parseLibrary(JSON.stringify(lib))[0].elements;
    expect(el.roundness).not.toBeNull();
    expect(typeof el.seed).toBe("number");
  });

  test("rejects other files", () => {
    expect(() => parseLibrary("{nope")).toThrow();
    expect(() => parseLibrary(JSON.stringify({ type: "excalidraw", elements: [] }))).toThrow(/not an Excalidraw library/);
    expect(() => parseLibrary(JSON.stringify({ type: "excalidrawlib" }))).toThrow(/no libraryItems/);
  });
});

describe("instantiateItem", () => {
  const item = () => {
    const box = rect("box", { boundElements: [{ type: "text", id: "label" }, { type: "arrow", id: "arrow" }, { type: "arrow", id: "elsewhere" }], groupIds: ["g1"] });
    const label = text("label", "box", "Hi");
    label.groupIds = ["g1"];
    const target = rect("target", { x: 300, boundElements: [{ type: "arrow", id: "arrow" }] });
    const arrow = { id: "arrow", type: "arrow", x: 100, y: 25, width: 200, height: 0, points: [[0, 0], [200, 0]], groupIds: [],
      startBinding: { elementId: "box", focus: 0, gap: 4 }, endBinding: { elementId: "missing", focus: 0, gap: 4 } };
    return parseLibrary(JSON.stringify({ type: "excalidrawlib", library: [[box, label, target, arrow]] }))[0].elements;
  };

  test("gives every element a new id, seed and version nonce", () => {
    const orig = item();
    const copies = instantiateItem(orig, { x: 0, y: 0 });
    const oldIds = new Set(orig.map((e) => e.id));
    expect(copies).toHaveLength(orig.length);
    for (const [i, c] of copies.entries()) {
      expect(oldIds.has(c.id)).toBe(false);
      expect(c.versionNonce).not.toBe(orig[i].versionNonce);
      expect(c.index).toBeNull();
    }
    expect(new Set(copies.map((c) => c.id)).size).toBe(copies.length);
  });

  test("remaps labels, bindings and groups among the copies", () => {
    const copies = instantiateItem(item(), { x: 0, y: 0 });
    const byType = (t, n = 0) => copies.filter((c) => c.type === t)[n];
    const [box, target] = [byType("rectangle", 0), byType("rectangle", 1)];
    const label = byType("text");
    const arrow = byType("arrow");
    expect(label.containerId).toBe(box.id);
    expect(box.boundElements).toEqual([{ type: "text", id: label.id }, { type: "arrow", id: arrow.id }]);
    expect(target.boundElements).toEqual([{ type: "arrow", id: arrow.id }]);
    expect(arrow.startBinding.elementId).toBe(box.id);
    expect(arrow.endBinding).toBeNull();
    expect(box.groupIds[0]).not.toBe("g1");
    expect(label.groupIds[0]).toBe(box.groupIds[0]);
  });

  test("groups a several-element item under one new outer group", () => {
    const copies = instantiateItem(item(), { x: 0, y: 0 });
    const outer = copies[0].groupIds.at(-1);
    expect(copies.every((c) => c.groupIds.at(-1) === outer)).toBe(true);
    expect(copies[0].groupIds).toHaveLength(2);
  });

  test("leaves an item already in one group, or a single element, as it is", () => {
    const grouped = [rect("a", { groupIds: ["g"] }), rect("b", { x: 200, groupIds: ["g"] })].map((e) => ({ ...e }));
    const copies = instantiateItem(grouped, { x: 0, y: 0 });
    expect(copies.map((c) => c.groupIds.length)).toEqual([1, 1]);
    expect(instantiateItem([rect("solo")], { x: 0, y: 0 })[0].groupIds).toEqual([]);
  });

  test("centres the item on the given point", () => {
    const copies = instantiateItem(item(), { x: 1000, y: -500 });
    const [x1, y1, x2, y2] = getCommonBounds(copies);
    expect((x1 + x2) / 2).toBeCloseTo(1000);
    expect((y1 + y2) / 2).toBeCloseTo(-500);
  });
});

test("matches every word, in any case and order", () => {
  expect(matches("aws lambda", "AWS Architecture Icons", "Lambda function")).toBe(true);
  expect(matches("lambda s3", "aws", "Lambda")).toBe(false);
  expect(matches("  ", "anything")).toBe(true);
});
