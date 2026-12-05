// Grenenhout 16: the shared home app.
// Shell: sign-in, tab bar, rendering and event wiring. Each tab lives in
// views/ and exports render() plus the actions its buttons trigger.

import {
  state, subscribeAll, unsubscribeAll, onAuth, signIn, resetPassword, signOutNow,
  onStatus, me, put
} from "./store.js";
import { runMigration, KEYS_DATE_DEFAULT } from "./migrate.js";
import { openSheet } from "./sheet.js";
import { esc, isDateStr } from "./util.js";
import * as today from "./views/today.js";
import * as shop from "./views/shop.js";
import * as home from "./views/home.js";
import * as money from "./views/money.js";
import * as house from "./views/house.js";

const TABS = [
  { id: "today", label: "Today", view: today, icon: '<path d="M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-4.5v-5.5h-5V21H5a1 1 0 0 1-1-1z"/>' },
  { id: "shop", label: "Shopping", view: shop, icon: '<path d="M3.5 5h2l2 10.5h10.5l2-7.5H7"/><circle cx="9.5" cy="19" r="1.3"/><circle cx="17" cy="19" r="1.3"/>' },
  { id: "home", label: "Home", view: home, icon: '<path d="M14.5 5.5a4 4 0 0 0-5 5L4 16l4 4 5.5-5.5a4 4 0 0 0 5-5l-2.5 2.5-2.5-.5-.5-2.5z"/>' },
  { id: "money", label: "Money", view: money, icon: '<path d="M17.5 6.5A7 7 0 1 0 17.5 17.5"/><path d="M4 10.5h9M4 13.5h9"/>' },
  { id: "house", label: "House", view: house, icon: '<path d="M5 4.5h10a3 3 0 0 1 3 3v12H8a3 3 0 0 1-3-3z"/><path d="M5 16.5a3 3 0 0 1 3-3h10"/>' }
];

const ACTIONS = {};
const FORMS = {};
const INPUTS = {};
TABS.forEach((t) => {
  Object.assign(ACTIONS, t.view.actions || {});
  Object.assign(FORMS, t.view.forms || {});
  Object.assign(INPUTS, t.view.inputs || {});
});

let tab = "today";
let statusText = "";
let migrationTried = false;

const appEl = document.getElementById("app");
const viewEl = document.getElementById("view");
const tabbarEl = document.getElementById("tabbar");
const authEl = document.getElementById("auth");
const statusEl = document.getElementById("status");

// ---------- routing ----------

function readHash() {
  const h = location.hash.replace("#", "");
  if (TABS.some((t) => t.id === h)) tab = h;
}
readHash();
window.addEventListener("hashchange", () => { readHash(); render(true); });

function go(next, subTab) {
  if (next === "home" && subTab) home.setSub(subTab);
  if (next === "house" && subTab) house.setSub(subTab);
  if (tab !== next) {
    tab = next;
    history.replaceState(null, "", "#" + next);
    render(true);
  } else render(false);
}

// ---------- rendering ----------

let raf = 0;
function scheduleRender() {
  if (raf) return;
  raf = requestAnimationFrame(() => { raf = 0; render(false); });
}

function render(scrollTop) {
  if (!state.user) return;
  const myName = state.members[me()] && state.members[me()].name;
  if (state.loaded.members && !myName) {
    renderNamePrompt();
    return;
  }

  // Keep whatever is being typed in a field of the main view.
  const active = document.activeElement;
  let keep = null;
  if (active && active.id && viewEl.contains(active) && /INPUT|TEXTAREA/.test(active.tagName)) {
    keep = { id: active.id, value: active.value, s: active.selectionStart, e: active.selectionEnd };
  }
  const current = TABS.find((t) => t.id === tab) || TABS[0];
  viewEl.innerHTML = current.view.render();
  viewEl.dataset.tab = current.id;
  if (keep) {
    const el = document.getElementById(keep.id);
    if (el) {
      el.value = keep.value;
      el.focus({ preventScroll: true });
      try { el.setSelectionRange(keep.s, keep.e); } catch (e) { /* not a text field */ }
    }
  }
  tabbarEl.innerHTML = TABS.map((t) =>
    '<button type="button" class="tab' + (t.id === tab ? " active" : "") + '" data-tab="' + t.id + '">' +
    '<svg viewBox="0 0 24 24" aria-hidden="true">' + t.icon + "</svg><span>" + t.label + "</span></button>").join("");
  if (scrollTop) window.scrollTo(0, 0);
}

function renderNamePrompt() {
  // Already showing: leave it alone so updates don't wipe what's being typed.
  if (document.getElementById("name-input")) return;
  viewEl.innerHTML = '<div class="centre-card card">' +
    '<h1>Welcome home</h1><p class="muted">What should the app call you? Your name shows next to things you add and jobs you do.</p>' +
    '<form data-form="set-name" class="stack-form"><input id="name-input" type="text" name="name" placeholder="Your first name" autocomplete="given-name" required>' +
    '<button type="submit" class="btn btn-primary">Continue</button></form></div>';
  tabbarEl.innerHTML = "";
}

function setStatus(text) {
  statusText = text || "";
  statusEl.textContent = statusText;
  statusEl.classList.toggle("show", !!statusText);
  statusEl.classList.toggle("warn", /not saved|couldn't|isn't allowed/i.test(statusText));
}
onStatus(setStatus);
window.addEventListener("offline", () => setStatus("Offline. Changes will sync when you're back online."));
window.addEventListener("online", () => { if (/offline/i.test(statusText)) setStatus(""); });

// ---------- events ----------

document.addEventListener("click", (e) => {
  const tabBtn = e.target.closest("#tabbar [data-tab]");
  if (tabBtn) { go(tabBtn.dataset.tab); return; }

  const el = e.target.closest("[data-act]");
  if (!el || !document.body.contains(el)) return;
  const act = el.dataset.act;
  if (act === "go") { go(el.dataset.tab, el.dataset.sub); return; }
  if (act === "settings") { openSettings(); return; }
  if (act === "zoom") { openLightbox(el.dataset.src, el.dataset.caption); return; }
  const fn = ACTIONS[act];
  if (fn) {
    e.preventDefault();
    fn(el.dataset, el);
    scheduleRender();
  }
});

document.addEventListener("submit", (e) => {
  const form = e.target.closest("[data-form]");
  if (!form || form.closest("#sheet-root")) return;
  e.preventDefault();
  const name = form.dataset.form;
  if (name === "set-name") {
    const v = form.elements.name.value.trim();
    if (v) put("members", me(), { name: v }, true);
    return;
  }
  if (FORMS[name]) { FORMS[name](form); scheduleRender(); }
});

document.addEventListener("input", (e) => {
  const form = e.target.closest("[data-form]");
  if (form && INPUTS[form.dataset.form] && INPUTS[form.dataset.form](e.target)) scheduleRender();
});

// ---------- lightbox ----------

const lightbox = document.getElementById("lightbox");
function openLightbox(src, caption) {
  lightbox.querySelector("img").src = src;
  lightbox.querySelector(".caption").textContent = caption || "";
  lightbox.classList.add("show");
}
lightbox.addEventListener("click", () => lightbox.classList.remove("show"));

// ---------- settings ----------

function openSettings() {
  const mine = state.members[me()] || {};
  openSheet({
    title: "Settings",
    intro: '<p class="muted">Signed in as ' + esc(state.user.email || "") + "</p>",
    fields: [
      { name: "name", label: "Your name", value: mine.name || "", required: true },
      { name: "keysDate", label: "The day you got the keys", type: "date", value: state.house.keysDate || KEYS_DATE_DEFAULT }
    ],
    buttons: [{ label: "Sign out", onClick: () => { signOutNow(); } }],
    onSave: (v) => {
      put("members", me(), { name: v.name }, true);
      if (isDateStr(v.keysDate)) put("house", "settings", { keysDate: v.keysDate }, true);
    }
  });
}

// ---------- sign-in ----------

function showAuth(message) {
  appEl.hidden = true;
  authEl.hidden = false;
  authEl.innerHTML = '<div class="auth-card">' +
    '<img class="auth-icon" src="assets/icons/icon-180.png" alt="">' +
    "<h1>Grenenhout 16</h1>" +
    '<form id="signin-form" class="stack-form">' +
    '<input type="email" name="email" placeholder="Email" autocomplete="username" required>' +
    '<input type="password" name="password" placeholder="Password" autocomplete="current-password" required>' +
    '<button type="submit" class="btn btn-primary">Sign in</button>' +
    '<button type="button" class="text-btn" id="forgot-btn">Forgot password?</button>' +
    '<div class="auth-msg">' + esc(message || "") + "</div>" +
    "</form></div>";
  const form = document.getElementById("signin-form");
  const msg = authEl.querySelector(".auth-msg");
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    msg.textContent = "Signing in…";
    signIn(form.elements.email.value.trim(), form.elements.password.value).catch((err) => {
      console.error(err);
      msg.textContent = /network/i.test(err.code || "") ? "No connection. Try again when you're online."
        : "That email and password don't match.";
    });
  });
  document.getElementById("forgot-btn").addEventListener("click", () => {
    const email = form.elements.email.value.trim();
    if (!email) { msg.textContent = "Type your email first, then tap Forgot password."; return; }
    resetPassword(email).then(() => { msg.textContent = "Check your inbox for a link to set a new password."; })
      .catch(() => { msg.textContent = "Couldn't send the email. Check the address."; });
  });
}

onAuth((user) => {
  if (!user) {
    state.user = null;
    unsubscribeAll();
    showAuth();
    return;
  }
  state.user = user;
  authEl.hidden = true;
  authEl.innerHTML = "";
  appEl.hidden = false;
  subscribeAll(() => {
    if (!migrationTried && state.loaded.members) {
      migrationTried = true;
      runMigration().then((ran) => { if (ran) scheduleRender(); });
    }
    scheduleRender();
  });
  render(false);
});

// Re-render around midnight and when the app comes back to the foreground,
// so "today", "tomorrow" and due dates stay right.
document.addEventListener("visibilitychange", () => { if (!document.hidden) scheduleRender(); });
setInterval(scheduleRender, 10 * 60 * 1000);
