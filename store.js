// Firestore connection, live state and write helpers.
//
// Every collection is mirrored into `state` by a live listener, so a change
// made on one phone shows up on the other within a second or two. Views
// never talk to Firestore directly: they read `state` and call the write
// helpers below.

import * as fb from "./fb.js";
import { firebaseConfig } from "./firebase-config.js";

export const COLLECTIONS = [
  "members", "lists", "jobs", "bins", "meters", "manual", "rooms", "neighbours",
  "fixedCosts", "spendCats", "spends", "events",
  // from the moving days, shown read-only in the archive
  "invRooms", "expenses"
];

const SINGLE_DOCS = {
  money: ["money", "settings"],
  house: ["house", "settings"],
  moveBudget: ["budget", "main"]
};

export const state = {
  user: null,
  members: {}, // uid -> { name }
  loaded: {},
  money: {},
  house: {},
  moveBudget: {}
};
COLLECTIONS.forEach((c) => { if (c !== "members") state[c] = []; });

const app = fb.initializeApp(firebaseConfig);
export const auth = fb.getAuth(app);
export const db = fb.initializeFirestore(app, {
  localCache: fb.persistentLocalCache({ tabManager: fb.persistentMultipleTabManager() })
});

let unsubs = [];
let statusCb = () => {};
export function onStatus(cb) { statusCb = cb; }

export function subscribeAll(onChange) {
  unsubscribeAll();
  COLLECTIONS.forEach((name) => {
    unsubs.push(fb.onSnapshot(fb.collection(db, name), (snap) => {
      const rows = snap.docs.map((d) => Object.assign({ id: d.id }, d.data()));
      if (name === "members") {
        const m = {};
        rows.forEach((r) => { m[r.id] = r; });
        state.members = m;
      } else {
        state[name] = rows;
      }
      if (!snap.metadata.fromCache) state.loaded[name] = true;
      onChange();
    }, (err) => {
      console.error(name + " listener", err);
      statusCb(err && err.code === "permission-denied"
        ? "This account isn't allowed in. Check the setup steps."
        : "Couldn't connect. Check your internet.");
    }));
  });
  Object.keys(SINGLE_DOCS).forEach((key) => {
    const [c, id] = SINGLE_DOCS[key];
    unsubs.push(fb.onSnapshot(fb.doc(db, c, id), (snap) => {
      state[key] = snap.exists() ? snap.data() : {};
      if (!snap.metadata.fromCache) state.loaded[key] = true;
      onChange();
    }, (err) => console.error(key + " listener", err)));
  });
}

export function unsubscribeAll() {
  unsubs.forEach((u) => { try { u(); } catch (e) { /* ignore */ } });
  unsubs = [];
}

// ---------- writes ----------
// Writes are fire-and-forget: Firestore applies them locally straight away
// (so the screen updates even offline) and syncs when it can.

let pending = 0;
function track(p) {
  pending++;
  statusCb("Saving…");
  return p.then(() => {
    pending--;
    if (!pending) statusCb("");
  }).catch((err) => {
    pending--;
    console.error("write failed", err);
    statusCb(err && err.code === "permission-denied"
      ? "Not saved: this account isn't allowed to make changes."
      : "Not saved. Check your internet and try again.");
  });
}

export function newDocId(col) {
  return fb.doc(fb.collection(db, col)).id;
}

export function add(col, data) {
  const ref = fb.doc(fb.collection(db, col));
  track(fb.setDoc(ref, data));
  return ref.id;
}

export function put(col, id, data, merge = false) {
  return track(fb.setDoc(fb.doc(db, col, id), data, merge ? { merge: true } : undefined));
}

// Field-level update; keys may be dotted paths ("entries.abc.checked").
export function patch(col, id, fields) {
  return track(fb.updateDoc(fb.doc(db, col, id), fields));
}

export function remove(col, id) {
  return track(fb.deleteDoc(fb.doc(db, col, id)));
}

export const DELETE = () => fb.deleteField();

// ---------- auth ----------

export function onAuth(cb) { return fb.onAuthStateChanged(auth, cb); }
export function signIn(email, password) { return fb.signInWithEmailAndPassword(auth, email, password); }
export function resetPassword(email) { return fb.sendPasswordResetEmail(auth, email); }
export function signOutNow() { unsubscribeAll(); return fb.signOut(auth); }

// ---------- people ----------

export function me() { return state.user ? state.user.uid : null; }

export function memberIds() {
  return Object.keys(state.members).sort((a, b) =>
    String(state.members[a].name || "").localeCompare(String(state.members[b].name || "")));
}

export function nameOf(uid) {
  if (!uid) return "";
  const m = state.members[uid];
  return m && m.name ? m.name : "someone";
}
