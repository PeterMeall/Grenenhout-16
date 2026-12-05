import { state, add, put, patch, remove, newDocId } from "../store.js";
import { esc, linkify, fmtEur, newId } from "../util.js";
import { openSheet, resizeImage } from "../sheet.js";
import { ROOM_PHOTOS, PLANS } from "../assets-data.js";

const PHOTOS_ALBUM_URL = "https://photos.icloud.com/shared/album/0679GjzNsTuc5ZxbU4BYimLaw";
const HOME_STREET = "Grenenhout";
const HOME_NUMBER = "16";
const MANUAL_CATS = ["Where is…", "Home info", "Contacts", "Appliances", "Paint and materials", "Other"];

let sub = "manual";
let query = "";
let openArchive = {};

export function setSub(s) { if (s) sub = s; }

function segHtml() {
  const items = [["manual", "Manual"], ["neighbours", "Neighbours"], ["wishlist", "Wishlist"], ["plans", "Plans"], ["archive", "Archive"]];
  return '<div class="seg scroll">' + items.map((i) =>
    '<button type="button" class="seg-btn' + (sub === i[0] ? " active" : "") + '" data-act="house-sub" data-sub="' + i[0] + '">' + i[1] + "</button>").join("") + "</div>";
}

// ---------- manual ----------

function manualHtml() {
  const q = query.trim().toLowerCase();
  const entries = state.manual.slice().sort((a, b) => (a.order || 0) - (b.order || 0))
    .filter((e) => !q || (e.title + " " + (e.body || "") + " " + (e.category || "")).toLowerCase().indexOf(q) > -1);
  const groups = {};
  entries.forEach((e) => { (groups[e.category || "Other"] = groups[e.category || "Other"] || []).push(e); });
  const order = MANUAL_CATS.filter((c) => groups[c]).concat(Object.keys(groups).filter((c) => MANUAL_CATS.indexOf(c) === -1));
  return '<form class="search" data-form="manual-search"><input id="manual-search" type="search" name="q" value="' + esc(query) + '" placeholder="Search the manual" autocomplete="off"></form>' +
    order.map((cat) => '<section class="card"><div class="card-title small-title">' + esc(cat) + '</div><ul class="rows plain">' +
      groups[cat].map((e) => {
        const firstLine = (e.body || "").split("\n")[0];
        return '<li class="row"><button type="button" class="row-main" data-act="manual-open" data-id="' + e.id + '">' +
          '<span class="row-title">' + esc(e.title) + "</span>" +
          '<span class="row-sub' + (firstLine ? "" : " faint") + '">' + esc(firstLine || "Tap to add details") + "</span></button></li>";
      }).join("") + "</ul></section>").join("") +
    (entries.length ? "" : '<div class="card"><div class="empty">' + (q ? "Nothing matches that." : "Nothing here yet.") + "</div></div>") +
    '<button type="button" class="btn btn-primary wide" data-act="manual-add">+ Add to the manual</button>';
}

function viewManual(e) {
  if (!e.body) return editManual(e);
  openSheet({
    title: e.title,
    intro: '<div class="manual-body">' + linkify(e.body) + "</div>",
    buttons: [{ label: "Edit", onClick: () => { setTimeout(() => editManual(e), 220); } }]
  });
}

function editManual(e) {
  const isNew = !e;
  e = e || {};
  const cats = MANUAL_CATS.slice();
  if (e.category && cats.indexOf(e.category) === -1) cats.push(e.category);
  openSheet({
    title: isNew ? "Add to the manual" : "Edit",
    fields: [
      { name: "title", label: "Title", value: e.title || "", required: true, placeholder: "e.g. Where the spare keys are" },
      { name: "category", label: "Section", type: "select", value: e.category || "Other", options: cats.map((c) => ({ value: c, label: c })) },
      { name: "body", label: "Details", type: "textarea", rows: 7, value: e.body || "", placeholder: "Write it so the other one of you (or a house sitter) can find it." }
    ],
    onSave: (v) => {
      const data = { title: v.title, category: v.category, body: v.body };
      if (isNew) {
        const maxOrder = state.manual.reduce((m, x) => Math.max(m, x.order || 0), 0);
        add("manual", Object.assign(data, { order: maxOrder + 1 }));
      } else patch("manual", e.id, data);
    },
    onDelete: isNew ? null : () => remove("manual", e.id)
  });
}

// ---------- neighbours ----------

function houseKey(n) {
  const m = String(n.number || "").trim().match(/^(\d+)\s*(.*)$/);
  return m ? [Number(m[1]), m[2].toLowerCase()] : [99999, String(n.number || "").toLowerCase()];
}

function compareHouses(a, b) {
  const ka = houseKey(a), kb = houseKey(b);
  return ka[0] - kb[0] || (ka[1] < kb[1] ? -1 : ka[1] > kb[1] ? 1 : 0);
}

function neighboursHtml() {
  const streets = {};
  state.neighbours.forEach((n) => {
    const st = (n.street || HOME_STREET).trim() || HOME_STREET;
    (streets[st] = streets[st] || []).push(n);
  });
  streets[HOME_STREET] = streets[HOME_STREET] || [];
  const names = Object.keys(streets).sort((a, b) => (a === HOME_STREET ? -1 : b === HOME_STREET ? 1 : a.localeCompare(b)));
  const row = (n) => {
    const phone = String(n.phone || "").replace(/[^\d+]/g, "");
    return '<li class="row">' +
      '<span class="house-no">' + esc(n.number) + "</span>" +
      '<button type="button" class="row-main" data-act="nb-edit" data-id="' + n.id + '">' +
      '<span class="row-title">' + esc(n.names || "Names still to find out") + "</span>" +
      (n.note ? '<span class="row-sub">' + esc(n.note) + "</span>" : "") + "</button>" +
      (phone ? '<a class="icon-btn" href="tel:' + esc(phone) + '" aria-label="Call ' + esc(n.names || n.number) + '">☎</a>' : "") +
      "</li>";
  };
  const us = '<li class="row us"><span class="house-no">' + HOME_NUMBER + '</span><span class="row-main"><span class="row-title">You</span></span></li>';
  return '<p class="muted small">Who lives where, so you can put a name to a face. Only the two of you can see this.</p>' +
    names.map((st) => {
      const list = streets[st].slice();
      if (st === HOME_STREET) list.push({ number: HOME_NUMBER, isUs: true });
      list.sort(compareHouses);
      return '<section class="card"><div class="card-title small-title">' + esc(st) + '</div><ul class="rows">' +
        list.map((n) => (n.isUs ? us : row(n))).join("") + "</ul></section>";
    }).join("") +
    '<button type="button" class="btn btn-primary wide" data-act="nb-add">+ Add a neighbour</button>';
}

function editNeighbour(n) {
  const isNew = !n;
  n = n || {};
  openSheet({
    title: isNew ? "Add a neighbour" : (n.street || HOME_STREET) + " " + n.number,
    fields: [
      { name: "number", label: "House number", value: n.number || "", required: true, placeholder: "e.g. 14 or 18a" },
      { name: "street", label: "Street", value: n.street || HOME_STREET },
      { name: "names", label: "Names", value: n.names || "", placeholder: "e.g. Sanne and Mark" },
      { name: "note", label: "Notes", type: "textarea", rows: 3, value: n.note || "", placeholder: "Kids, pets, what they do, has a spare key…" },
      { name: "phone", label: "Phone (optional)", value: n.phone || "" }
    ],
    onSave: (v) => {
      const data = { number: v.number, street: v.street || HOME_STREET, names: v.names, note: v.note, phone: v.phone };
      if (isNew) add("neighbours", data); else patch("neighbours", n.id, data);
    },
    onDelete: isNew ? null : () => remove("neighbours", n.id)
  });
}

// ---------- wishlist (the rooms from the moving-house version) ----------

function roomTotals(room) {
  let left = 0, spent = 0;
  (room.items || []).forEach((it) => {
    const p = Number(it.price) || 0;
    if (it.bought) spent += p; else left += p;
  });
  return { left, spent };
}

function wishlistHtml() {
  const rooms = state.rooms.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
  let allLeft = 0;
  rooms.forEach((r) => { allLeft += roomTotals(r).left; });
  return (allLeft ? '<div class="card"><div class="big-num">' + esc(fmtEur(allLeft, 0)) + '<span> still on the wishlist</span></div></div>' : "") +
    rooms.map((room) => {
      const items = (room.items || []).slice().sort((a, b) => (a.bought === b.bought ? 0 : a.bought ? 1 : -1));
      const photos = ROOM_PHOTOS[room.id] || [];
      const t = roomTotals(room);
      return '<section class="card room-card">' +
        (photos.length ? '<div class="room-strip">' + photos.map((src, i) =>
          '<button type="button" data-act="zoom" data-src="' + esc(src) + '" data-caption="' + esc(room.name) + '"><img src="' + esc(src) + '" alt="" loading="lazy"></button>').join("") + "</div>" : "") +
        '<div class="card-head"><div class="card-title">' + esc(room.name) + "</div>" +
        '<button type="button" class="icon-btn" data-act="room-edit" data-id="' + room.id + '" aria-label="Edit room">✎</button></div>' +
        (room.note ? '<div class="muted small">' + esc(room.note) + "</div>" : "") +
        (items.length ? '<ul class="rows">' + items.map((it) =>
          '<li class="row wish-row' + (it.bought ? " checked" : "") + '">' +
          '<button type="button" class="tick' + (it.bought ? " on" : "") + '" data-act="wish-toggle" data-room="' + room.id + '" data-id="' + esc(it.id) + '" aria-label="Bought"></button>' +
          (it.image ? '<button type="button" class="thumb" data-act="zoom" data-src="' + esc(it.image) + '" data-caption="' + esc(it.text) + '"><img src="' + esc(it.image) + '" alt=""></button>' : "") +
          '<button type="button" class="row-main" data-act="wish-edit" data-room="' + room.id + '" data-id="' + esc(it.id) + '">' +
          '<span class="row-title">' + esc(it.text) + "</span>" +
          '<span class="row-sub">' + (it.price ? esc(fmtEur(it.price)) : "") + "</span></button>" +
          (it.link ? '<a class="icon-btn" href="' + esc(it.link) + '" target="_blank" rel="noopener" aria-label="Open link">↗</a>' : "") +
          "</li>").join("") + "</ul>" : '<div class="empty">Nothing on the wishlist for this room.</div>') +
        '<div class="card-foot"><button type="button" class="text-btn" data-act="wish-add" data-room="' + room.id + '">+ Add item</button>' +
        (t.left ? '<span class="muted small">' + esc(fmtEur(t.left, 0)) + " to go</span>" : "") + "</div>" +
        "</section>";
    }).join("") +
    '<button type="button" class="btn btn-soft wide" data-act="room-add">+ Add a room or project</button>';
}

function writeRoom(room) {
  put("rooms", room.id, { name: room.name, order: room.order || 0, note: room.note || null, items: room.items || [] });
}

function editWish(room, item) {
  const isNew = !item;
  item = item || {};
  openSheet({
    title: isNew ? "Add to " + room.name : "Edit item",
    fields: [
      { name: "text", label: "What", value: item.text || "", required: true },
      { name: "price", label: "Price", type: "amount", value: item.price || "", placeholder: "optional" },
      { name: "link", label: "Link", value: item.link || "", placeholder: "https://…" },
      { name: "photo", label: "Photo", type: "photo", value: item.image || "" },
      { name: "bought", type: "checkbox", value: !!item.bought, label: "Bought" }
    ],
    onSave: async (v) => {
      let image = item.image || null;
      if (v.photo) {
        try { image = await resizeImage(v.photo, 600, 0.75); } catch (e) { console.error(e); }
      }
      const data = { id: item.id || newId("i"), text: v.text, price: v.price || null, link: v.link || null, image, bought: v.bought };
      const items = (room.items || []).slice();
      const i = items.findIndex((x) => x.id === item.id);
      if (i > -1) items[i] = Object.assign({}, items[i], data); else items.push(data);
      writeRoom(Object.assign({}, room, { items }));
    },
    onDelete: isNew ? null : () => writeRoom(Object.assign({}, room, { items: (room.items || []).filter((x) => x.id !== item.id) }))
  });
}

function editRoom(room) {
  const isNew = !room;
  room = room || {};
  openSheet({
    title: isNew ? "New room or project" : "Edit " + room.name,
    fields: [
      { name: "name", label: "Name", value: room.name || "", required: true, placeholder: "e.g. Attic stairs, Garden" },
      { name: "note", label: "Note", value: room.note || "", placeholder: "Quotes, measurements, ideas" }
    ],
    onSave: (v) => {
      if (isNew) {
        const maxOrder = state.rooms.reduce((m, r) => Math.max(m, r.order || 0), 0);
        writeRoom({ id: newDocId("rooms"), name: v.name, note: v.note, order: maxOrder + 1, items: [] });
      } else writeRoom(Object.assign({}, room, { name: v.name, note: v.note }));
    },
    onDelete: isNew ? null : () => remove("rooms", room.id),
    deleteLabel: "Delete room"
  });
}

// ---------- plans ----------

function plansHtml() {
  return '<section class="card"><div class="plans">' + PLANS.map((p) =>
    '<button type="button" class="plan" data-act="zoom" data-src="' + esc(p.src) + '" data-caption="' + esc(p.label) + '"><img src="' + esc(p.src) + '" alt="" loading="lazy"><span>' + esc(p.label) + "</span></button>").join("") +
    '</div></section><a class="btn btn-soft wide" href="' + PHOTOS_ALBUM_URL + '" target="_blank" rel="noopener">Open the photo album ↗</a>';
}

// ---------- archive (read-only) ----------

function archiveHtml() {
  const inv = state.invRooms.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
  const budget = state.moveBudget && state.moveBudget.total != null ? Number(state.moveBudget.total) : null;
  let checklist = 0;
  state.rooms.forEach((r) => (r.items || []).forEach((it) => { if (it.bought) checklist += Number(it.price) || 0; }));
  const other = state.expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  return '<p class="muted small">From the moving months, kept for reference. Nothing here can be changed.</p>' +
    '<section class="card"><div class="card-title">Moving budget</div>' +
    '<div class="sum-line"><span>Bought from the wishlist</span><b>' + esc(fmtEur(checklist, 0)) + "</b></div>" +
    '<div class="sum-line"><span>Other moving purchases</span><b>' + esc(fmtEur(other, 0)) + "</b></div>" +
    '<div class="sum-line total"><span>Total spent</span><b>' + esc(fmtEur(checklist + other, 0)) + (budget != null ? '<span class="muted"> of ' + esc(fmtEur(budget, 0)) + "</span>" : "") + "</b></div>" +
    (state.expenses.length ? '<ul class="rows plain compact">' + state.expenses.map((e) =>
      '<li class="row"><span class="row-main inline static"><span class="row-title">' + esc(e.description) + '</span><span class="amount">' + esc(fmtEur(e.amount)) + "</span></span></li>").join("") + "</ul>" : "") +
    "</section>" +
    (inv.length ? '<section class="card"><div class="card-title">What came from Amsterdam</div>' + inv.map((r) => {
      const items = r.items || [];
      const take = items.filter((i) => i.decision === "take");
      const leave = items.filter((i) => i.decision === "leave");
      const isOpen = !!openArchive[r.id];
      return '<div class="archive-room"><button type="button" class="text-btn plain" data-act="archive-toggle" data-id="' + r.id + '">' + (isOpen ? "▾ " : "▸ ") + esc(r.name) +
        ' <span class="muted small">' + take.length + " came, " + leave.length + " stayed</span></button>" +
        (isOpen ? '<ul class="archive-list">' + items.map((i) => '<li class="' + esc(i.decision || "") + '">' + esc(i.text) + "</li>").join("") + "</ul>" : "") + "</div>";
    }).join("") + "</section>" : "");
}

export function render() {
  const body = sub === "neighbours" ? neighboursHtml() : sub === "wishlist" ? wishlistHtml() : sub === "plans" ? plansHtml() : sub === "archive" ? archiveHtml() : manualHtml();
  return '<header class="page-head"><h1>House</h1></header>' + segHtml() + '<div class="stack">' + body + "</div>";
}

export const forms = {
  "manual-search": (form) => { query = form.elements.q.value; form.elements.q.blur(); }
};

export const inputs = {
  "manual-search": (el) => { query = el.value; return true; }
};

export const actions = {
  "house-sub": (d) => { sub = d.sub; },
  "manual-open": (d) => { const e = state.manual.find((x) => x.id === d.id); if (e) viewManual(e); },
  "manual-add": () => editManual(null),
  "nb-add": () => editNeighbour(null),
  "nb-edit": (d) => { const n = state.neighbours.find((x) => x.id === d.id); if (n) editNeighbour(n); },
  "room-add": () => editRoom(null),
  "room-edit": (d) => { const r = state.rooms.find((x) => x.id === d.id); if (r) editRoom(r); },
  "wish-add": (d) => { const r = state.rooms.find((x) => x.id === d.room); if (r) editWish(r, null); },
  "wish-edit": (d) => {
    const r = state.rooms.find((x) => x.id === d.room);
    const it = r && (r.items || []).find((x) => x.id === d.id);
    if (it) editWish(r, it);
  },
  "wish-toggle": (d) => {
    const r = state.rooms.find((x) => x.id === d.room);
    if (!r) return;
    const items = (r.items || []).map((x) => (x.id === d.id ? Object.assign({}, x, { bought: !x.bought }) : x));
    writeRoom(Object.assign({}, r, { items }));
  },
  "archive-toggle": (d) => { openArchive[d.id] = !openArchive[d.id]; }
};
