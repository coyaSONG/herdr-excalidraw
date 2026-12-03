// Choosing a library item to insert: every item of the .excalidrawlib files in a folder, filtered
// as you type. It floats over the canvas in Herdr's picker look (rows, hover, Esc hint), as the
// drawing list does.
import { div } from "gpui-kit";
import { h_flex, v_flex, Input, InputState } from "gpui-base";
import { notify } from "herdr";
import * as fs from "fs/promises";
import { LIBRARY_EXT, matches, parseLibrary } from "./library.js";
import { tildify } from "./picker.js";

const ROW = 30;
const LIST_MAX = 360;
// Rows drawn at once; typing narrows the rest.
const SHOWN = 150;

export class LibraryPicker {
  constructor() {
    this.folder = null;
    // File name → its items, parsed once per pane; a reopen reads only files added since.
    this.byFile = new Map();
    this.items = [];
    this.error = null;
    this.loaded = false;
    this.index = 0;
    this.input = null;
  }

  /** Lists the folder's libraries, reading the ones not read yet; a bad file is skipped with a notice. */
  async refresh(folder, cx) {
    if (folder !== this.folder) { this.folder = folder; this.byFile = new Map(); }
    this.loaded = false;
    let names;
    if (!folder) {
      this.items = [];
      this.error = "Choose a libraries folder under Settings > Mods > Excalidraw.";
      this.loaded = true;
      return;
    }
    try {
      names = (await fs.readdir(folder, { withFileTypes: true }))
        .filter((e) => !e.isDirectory() && e.name.toLowerCase().endsWith(LIBRARY_EXT) && !e.name.startsWith("."))
        .map((e) => e.name).sort((a, b) => a.localeCompare(b));
      this.error = null;
    } catch (e) {
      names = [];
      this.error = `Can't list this folder (${e?.message ?? e}). Choose another under Settings > Mods > Excalidraw.`;
    }
    for (const name of names) {
      if (this.byFile.has(name)) continue;
      try {
        this.byFile.set(name, parseLibrary(await fs.readFile(`${folder}/${name}`, "utf8")));
      } catch (e) {
        this.byFile.set(name, []);
        notify({ title: `Excalidraw: skipped ${name}`, body: String(e?.message ?? e), level: "warning" });
      }
      // Big libraries take a moment to parse; let the pane draw in between.
      await cx.sleep(0);
    }
    this.items = names.flatMap((file) => (this.byFile.get(file) ?? []).map((item) => ({ ...item, library: file.slice(0, -LIBRARY_EXT.length) })));
    this.loaded = true;
  }

  /** Makes the filter field; `submit` is Enter in it. Call from an event handler, not render. */
  open(submit) {
    this.index = 0;
    this.input = InputState.new({ placeholder: "Search libraries…" });
    this.input.on("change", (_e, cx) => { this.index = 0; cx.notify(); });
    this.input.on("submit", (_e, cx) => submit(this.shown()[this.index], cx));
  }

  close() {
    this.input?.release();
    this.input = null;
  }

  focus() { this.input?.focus(); }

  shown() {
    const q = this.input?.value() ?? "";
    return this.items.filter((it) => matches(q, it.library, it.name));
  }

  /** ↑↓ move (wrapping); returns whether the key was one of them. */
  key(e) {
    const n = Math.min(this.shown().length, SHOWN);
    if (!n || (e.key !== "down" && e.key !== "up")) return false;
    this.index = e.key === "down" ? (this.index + 1) % n : (this.index + n - 1) % n;
    return true;
  }

  /** `t` is Herdr's theme; `choose(item, cx)` inserts, `close(cx)` dismisses. */
  render(t, { choose, close }) {
    const all = this.shown();
    const rows = all.slice(0, SHOWN);
    this.index = Math.min(this.index, Math.max(0, rows.length - 1));
    const row = (item, i) => h_flex().id(`lib-${i}`).mx(4).px(10).h(ROW).flex_none().items_center().gap(10).rounded(7)
      .cursor_pointer().when(i === this.index, (el) => el.bg(t.hover)).hover((s) => s.bg(t.hover))
      .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.index = i; choose(item, cx); })
      .children([
        div().w(14).flex_none().text_color(t.dim).child("◇"),
        div().flex_1().truncate().text_color(t.foreground).child(item.name),
        div().flex_none().max_w(180).truncate().text_size(11).text_color(t.muted).child(item.library),
      ]);
    const empty = !this.loaded ? "Loading libraries…" : this.error ?? (this.items.length ? "No item matches." : `No ${LIBRARY_EXT} files in this folder.`);
    const more = all.length - rows.length;
    return v_flex().w_full().p(14).gap(10).bg(t.popover).text_size(13).rounded(10).border_1().border_color(t.input).children([
      h_flex().items_center().gap(10).children([
        div().flex_1().text_size(15).font_semibold().text_color(t.foreground).child("Insert from library"),
        div().id("library-close").text_size(11).text_color(t.muted).cursor_pointer()
          .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); close(cx); }).child("Esc"),
      ]),
      div().text_size(11).text_color(t.muted).truncate().child(tildify(this.folder ?? "")),
      this.input ? Input.new(this.input).h(32).flex_none().px(10).rounded(8).border_1().border_color(t.accent).bg(t.background).text_color(t.foreground) : div(),
      rows.length
        ? v_flex().id("library-list").h(Math.min(LIST_MAX, rows.length * (ROW + 2))).min_h(0).gap(2).overflow_y_scrollbar().children(rows.map(row))
        : div().mx(4).px(10).h(ROW).flex().items_center().text_color(t.muted).child(empty),
      more > 0 ? div().px(14).text_size(11).text_color(t.muted).child(`${more} more — type to narrow`) : div(),
    ]);
  }
}
