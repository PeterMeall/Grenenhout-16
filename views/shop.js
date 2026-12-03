import { state, put, patch, remove, me, nameOf, DELETE, newDocId } from "../store.js";
import { esc, initial, newId } from "../util.js";
import { openSheet } from "../sheet.js";

let activeListId = null;
let showTicked = false;

function sortedLists() {
  return state.lists.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
}

function currentList() {
  const lists = sortedLists();
  return lists.find((l) => l.id === activeListId) || lists[0] || null;
}

function entriesOf(list) {
  return Object.keys(list.entries || {}).map((id) => Object.assign({ id }, list.entries[id]));
}

function entryRow(list, e) {
  const by = e.by && e.by !== me() ? '<span class="by-badge" title="Added by ' + esc(nameOf(e.by)) + '">' + esc(initial(nameOf(e.by))) + "</span>" : "";
  return '<li class="row shop-row' + (e.checked ? " checked" : "") + '">' +
    '<button type="button" class="tick' + (e.checked ? " on" : "") + '" data-act="shop-toggle" data-list="' + list.id + '" data-id="' + e.id + '" aria-label="Tick ' + esc(e.text) + '"></button>' +
    '<button type="button" class="row-main" data-act="shop-edit" data-list="' + list.id + '" data-id="' + e.id + '">' +
    '<span class="row-title">' + esc(e.text) + by + "</span>" +
    (e.note ? '<span class="row-sub">' + esc(e.note) + "</span>" : "") +
    "</button></li>";
}

export function render() {
  const lists = sortedLists();
  const list = currentList();
  if (!list) {
    return '<header class="page-head"><h1>Shopping</h1></header>' +
      '<div class="card"><div class="empty">No lists yet.</div><button type="button" class="btn btn-primary" data-act="shop-new-list">Make a list</button></div>';
  }
  activeListId = list.id;
  const all = entriesOf(list);
  const open = all.filter((e) => !e.checked).sort((a, b) => (a.at || 0) - (b.at || 0));
  const ticked = all.filter((e) => e.checked).sort((a, b) => (b.checkedAt || 0) - (a.checkedAt || 0));
  const openTexts = new Set(open.map((e) => e.text.toLowerCase()));
  const again = (list.recent || []).filter((t) => !openTexts.has(String(t).toLowerCase())).slice(0, 16);

  const tabs = '<div class="seg scroll">' + lists.map((l) => {
      const n = Object.values(l.entries || {}).filter((e) => !e.checked).length;
      return '<button type="button" class="seg-btn' + (l.id === list.id ? " active" : "") + '" data-act="shop-pick" data-id="' + l.id + '">' + esc(l.name) + (n ? ' <span class="seg-count">' + n + "</span>" : "") + "</button>";
    }).join("") + '<button type="button" class="seg-btn add" data-act="shop-new-list" aria-label="New list">＋</button></div>';

  return '<header class="page-head"><h1>Shopping</h1>' +
    '<button type="button" class="icon-btn" data-act="shop-list-menu" aria-label="List options">⋯</button></header>' +
    tabs +
    '<form class="quick-add" data-form="shop-add">' +
    '<input id="shop-input" type="text" name="text" placeholder="Add to ' + esc(list.name) + '…" autocomplete="off" enterkeyhint="done">' +
    '<button type="submit" class="btn btn-primary">Add</button></form>' +
    '<section class="card">' +
    (open.length ? '<ul class="rows">' + open.map((e) => entryRow(list, e)).join("") + "</ul>"
      : '<div class="empty">Nothing to buy. Add something above.</div>') +
    "</section>" +
    (again.length ? '<section class="card"><div class="card-title small-title">Buy again</div><div class="chips">' +
      again.map((t) => '<button type="button" class="chip chip-btn" data-act="shop-again" data-text="' + esc(t) + '">＋ ' + esc(t) + "</button>").join("") +
      "</div></section>" : "") +
    (ticked.length ? '<section class="card">' +
      '<div class="card-head"><button type="button" class="text-btn plain" data-act="shop-show-ticked">' + (showTicked ? "▾" : "▸") + " In the basket (" + ticked.length + ")</button>" +
      '<button type="button" class="text-btn" data-act="shop-clear">Clear</button></div>' +
      (showTicked ? '<ul class="rows">' + ticked.map((e) => entryRow(list, e)).join("") + "</ul>" : "") +
      "</section>" : "");
}

function addEntry(list, text, note = "") {
  text = String(text || "").trim();
  if (!text) return;
  // Already on the list (maybe ticked)? Just put it back.
  const existing = entriesOf(list).find((e) => e.text.toLowerCase() === text.toLowerCase());
  if (existing) {
    if (existing.checked) patch("lists", list.id, { ["entries." + existing.id + ".checked"]: false, ["entries." + existing.id + ".at"]: Date.now() });
    return;
  }
  const id = newId("e");
  patch("lists", list.id, { ["entries." + id]: { text, note, checked: false, at: Date.now(), by: me() } });
}

export const forms = {
  "shop-add": (form) => {
    const list = currentList();
    const input = form.elements.text;
    if (list) addEntry(list, input.value);
    input.value = "";
    input.focus();
  }
};

export const actions = {
  "shop-pick": (d) => { activeListId = d.id; showTicked = false; },
  "shop-toggle": (d) => {
    const list = state.lists.find((l) => l.id === d.list);
    const e = list && list.entries && list.entries[d.id];
    if (!e) return;
    const on = !e.checked;
    patch("lists", list.id, {
      ["entries." + d.id + ".checked"]: on,
      ["entries." + d.id + ".checkedAt"]: on ? Date.now() : DELETE(),
      ["entries." + d.id + ".checkedBy"]: on ? me() : DELETE()
    });
  },
  "shop-again": (d) => { const list = currentList(); if (list) addEntry(list, d.text); },
  "shop-show-ticked": () => { showTicked = !showTicked; },
  "shop-clear": () => {
    const list = currentList();
    if (!list) return;
    const ticked = entriesOf(list).filter((e) => e.checked);
    if (!ticked.length) return;
    const recent = [];
    ticked.concat((list.recent || []).map((t) => ({ text: t }))).forEach((e) => {
      if (!recent.some((r) => r.toLowerCase() === e.text.toLowerCase())) recent.push(e.text);
    });
    const fields = { recent: recent.slice(0, 40) };
    ticked.forEach((e) => { fields["entries." + e.id] = DELETE(); });
    patch("lists", list.id, fields);
  },
  "shop-edit": (d) => {
    const list = state.lists.find((l) => l.id === d.list);
    const e = list && list.entries && list.entries[d.id];
    if (!e) return;
    openSheet({
      title: "Edit item",
      intro: e.by ? '<p class="muted">Added by ' + esc(nameOf(e.by)) + "</p>" : "",
      fields: [
        { name: "text", label: "Item", value: e.text, required: true },
        { name: "note", label: "Note", value: e.note || "", placeholder: "e.g. the big pack, brand, how many" }
      ],
      onSave: (v) => patch("lists", list.id, { ["entries." + d.id + ".text"]: v.text, ["entries." + d.id + ".note"]: v.note }),
      onDelete: () => patch("lists", list.id, { ["entries." + d.id]: DELETE() }),
      deleteLabel: "Remove"
    });
  },
  "shop-new-list": () => {
    openSheet({
      title: "New list",
      fields: [{ name: "name", label: "Name", required: true, placeholder: "e.g. Action, IKEA, Drugstore" }],
      onSave: (v) => {
        const maxOrder = state.lists.reduce((m, l) => Math.max(m, l.order || 0), 0);
        const id = newDocId("lists");
        activeListId = id;
        put("lists", id, { name: v.name, order: maxOrder + 1, entries: {}, recent: [] });
      }
    });
  },
  "shop-list-menu": () => {
    const list = currentList();
    if (!list) return;
    const lists = sortedLists();
    openSheet({
      title: "List options",
      fields: [
        { name: "name", label: "Name", value: list.name, required: true },
        { name: "first", type: "checkbox", value: lists[0] && lists[0].id === list.id, label: "Show this list on the Today screen" }
      ],
      onSave: (v) => {
        const fields = { name: v.name };
        if (v.first && lists[0].id !== list.id) fields.order = (lists[0].order || 0) - 1;
        patch("lists", list.id, fields);
      },
      onDelete: lists.length > 1 ? () => { remove("lists", list.id); activeListId = null; } : null,
      deleteLabel: "Delete list"
    });
  }
};
