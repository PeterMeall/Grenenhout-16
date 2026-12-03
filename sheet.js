// Bottom sheet used for every add/edit form and confirmation.
//
// The sheet lives outside the main view, so a live update arriving from
// the other phone never wipes out what you're typing.
//
// openSheet({
//   title, intro,                      // intro is trusted HTML
//   fields: [{ name, label, type, value, options, placeholder, hint, required }],
//   saveLabel, danger,                 // danger styles the save button red
//   onSave(values) -> false keeps it open,
//   onDelete, deleteLabel,
//   buttons: [{ label, onClick }]      // extra actions, e.g. "Mark done"
// })
//
// Field types: text, textarea, amount, number, date, select, checkbox,
// interval (value {every, unit}), photo (returns a File or null), html.

import { esc, UNITS, parseAmount } from "./util.js";

let current = null;

function fieldHtml(f, i) {
  const id = "sf-" + i;
  const label = f.label ? '<label for="' + id + '">' + esc(f.label) + "</label>" : "";
  const hint = f.hint ? '<div class="field-hint">' + esc(f.hint) + "</div>" : "";
  const ph = f.placeholder ? ' placeholder="' + esc(f.placeholder) + '"' : "";
  const req = f.required ? " required" : "";
  const v = f.value == null ? "" : f.value;
  switch (f.type) {
    case "html":
      return '<div class="field">' + f.html + "</div>";
    case "textarea":
      return '<div class="field">' + label + '<textarea id="' + id + '" name="' + f.name + '" rows="' + (f.rows || 5) + '"' + ph + ">" + esc(v) + "</textarea>" + hint + "</div>";
    case "amount":
      return '<div class="field">' + label + '<div class="amount-input"><span>€</span><input id="' + id + '" name="' + f.name + '" type="text" inputmode="decimal" autocomplete="off" value="' + esc(v === 0 && f.blankZero ? "" : v) + '"' + ph + req + "></div>" + hint + "</div>";
    case "number":
      return '<div class="field">' + label + '<input id="' + id + '" name="' + f.name + '" type="text" inputmode="decimal" autocomplete="off" value="' + esc(v) + '"' + ph + req + ">" + hint + "</div>";
    case "date":
      return '<div class="field">' + label + '<input id="' + id + '" name="' + f.name + '" type="date" value="' + esc(v) + '"' + req + ">" + hint + "</div>";
    case "select":
      return '<div class="field">' + label + '<select id="' + id + '" name="' + f.name + '">' +
        f.options.map((o) => '<option value="' + esc(o.value) + '"' + (String(o.value) === String(v) ? " selected" : "") + ">" + esc(o.label) + "</option>").join("") +
        "</select>" + hint + "</div>";
    case "checkbox":
      return '<div class="field field-check"><label><input type="checkbox" name="' + f.name + '"' + (v ? " checked" : "") + "> " + esc(f.label) + "</label>" + hint + "</div>";
    case "interval": {
      const every = v && v.every ? v.every : 1;
      const unit = v && v.unit ? v.unit : "week";
      return '<div class="field">' + label + '<div class="interval-input">' +
        '<span class="every-word">Every</span><input name="' + f.name + '__every" type="text" inputmode="numeric" value="' + esc(every) + '">' +
        '<select name="' + f.name + '__unit">' +
        UNITS.map((u) => '<option value="' + u.value + '"' + (u.value === unit ? " selected" : "") + ">" + u.label + "</option>").join("") +
        "</select></div>" + hint + "</div>";
    }
    case "photo":
      return '<div class="field">' + label + '<label class="photo-field">' +
        (v ? '<img src="' + esc(v) + '" alt="">' : '<span class="photo-empty">＋</span>') +
        '<span>' + (v ? "Change photo" : "Add a photo") + '</span>' +
        '<input type="file" accept="image/*" name="' + f.name + '"></label>' + hint + "</div>";
    default:
      return '<div class="field">' + label + '<input id="' + id + '" name="' + f.name + '" type="text" autocomplete="off" value="' + esc(v) + '"' + ph + req + ">" + hint + "</div>";
  }
}

function readValues(form, fields) {
  const out = {};
  fields.forEach((f) => {
    if (!f.name) return;
    if (f.type === "checkbox") out[f.name] = form.elements[f.name].checked;
    else if (f.type === "interval") {
      const unit = form.elements[f.name + "__unit"].value;
      const every = Math.max(1, parseInt(form.elements[f.name + "__every"].value, 10) || 1);
      out[f.name] = { every, unit };
    } else if (f.type === "amount") out[f.name] = parseAmount(form.elements[f.name].value, true);
    else if (f.type === "number") out[f.name] = parseAmount(form.elements[f.name].value, false);
    else if (f.type === "photo") {
      const input = form.elements[f.name];
      out[f.name] = input.files && input.files[0] ? input.files[0] : null;
    } else if (f.type === "html") { /* nothing */ }
    else out[f.name] = form.elements[f.name].value.trim();
  });
  return out;
}

export function openSheet(opts) {
  closeSheet();
  const root = document.getElementById("sheet-root");
  const fields = opts.fields || [];
  const buttons = opts.buttons || [];
  root.innerHTML =
    '<div class="sheet-backdrop">' +
    '<form class="sheet" novalidate>' +
    '<div class="sheet-grip"></div>' +
    '<h3>' + esc(opts.title || "") + "</h3>" +
    (opts.intro ? '<div class="sheet-intro">' + opts.intro + "</div>" : "") +
    fields.map(fieldHtml).join("") +
    (buttons.length ? '<div class="sheet-extra">' + buttons.map((b, i) =>
      '<button type="button" class="btn btn-soft" data-extra="' + i + '">' + esc(b.label) + "</button>").join("") + "</div>" : "") +
    '<div class="sheet-actions">' +
    (opts.onDelete ? '<button type="button" class="btn btn-ghost danger-text" data-sheet="delete">' + esc(opts.deleteLabel || "Delete") + "</button>" : "<span></span>") +
    '<div class="sheet-actions-right">' +
    '<button type="button" class="btn btn-ghost" data-sheet="cancel">Cancel</button>' +
    (opts.onSave ? '<button type="submit" class="btn ' + (opts.danger ? "btn-danger" : "btn-primary") + '">' + esc(opts.saveLabel || "Save") + "</button>" : "") +
    "</div></div>" +
    "</form></div>";

  const backdrop = root.firstChild;
  const form = backdrop.querySelector("form");
  current = { opts, root };
  document.body.classList.add("sheet-open");
  requestAnimationFrame(() => backdrop.classList.add("open"));

  let confirmDelete = false;
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) closeSheet();
    const action = e.target.closest("[data-sheet]");
    if (action && action.dataset.sheet === "cancel") closeSheet();
    if (action && action.dataset.sheet === "delete") {
      if (!confirmDelete) {
        confirmDelete = true;
        action.textContent = "Tap again to delete";
        return;
      }
      closeSheet();
      opts.onDelete();
    }
    const extra = e.target.closest("[data-extra]");
    if (extra) {
      const b = buttons[Number(extra.dataset.extra)];
      const keepOpen = b.onClick(readValues(form, fields)) === false;
      if (!keepOpen) closeSheet();
    }
  });
  // Live preview for photo fields.
  form.addEventListener("change", (e) => {
    if (e.target.type === "file" && e.target.files && e.target.files[0]) {
      const lbl = e.target.closest(".photo-field");
      const url = URL.createObjectURL(e.target.files[0]);
      const img = lbl.querySelector("img") || document.createElement("img");
      img.src = url;
      if (!img.parentNode) lbl.insertBefore(img, lbl.firstChild);
      const empty = lbl.querySelector(".photo-empty");
      if (empty) empty.remove();
    }
  });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!opts.onSave) return;
    const values = readValues(form, fields);
    const missing = fields.find((f) => f.required && (values[f.name] === "" || values[f.name] == null));
    if (missing) {
      const el = form.elements[missing.name];
      if (el) { el.classList.add("invalid"); el.focus(); }
      return;
    }
    const result = await opts.onSave(values);
    if (result !== false) closeSheet();
  });

  const first = form.querySelector("input[type=text], input[type=date], textarea");
  if (first && opts.autofocus !== false && !("ontouchstart" in window)) first.focus();
}

export function closeSheet() {
  if (!current) return;
  const { root } = current;
  current = null;
  document.body.classList.remove("sheet-open");
  const backdrop = root.firstChild;
  if (backdrop) {
    backdrop.classList.remove("open");
    setTimeout(() => { if (!current) root.innerHTML = ""; }, 200);
  }
}

export function isSheetOpen() { return !!current; }

export function confirmSheet(title, text, label, onYes) {
  openSheet({ title, intro: text ? "<p>" + esc(text) + "</p>" : "", saveLabel: label || "OK", danger: true, onSave: onYes });
}

document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSheet(); });

// Shrink a picked photo so it fits comfortably inside a Firestore document.
export function resizeImage(file, maxDim = 900, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL("image/jpeg", quality));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
