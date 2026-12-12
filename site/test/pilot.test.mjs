import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { notePilot } from "../practice/pilot.mjs";
import { exportWork } from "../practice/work-transfer.mjs";

const key = "iw.pilot.v1";
const start = new Date(2026, 10, 12, 10).getTime();
const day = 86_400_000;
const coding = "0002-peak-signal-window";
let store;
const summary = () => JSON.parse(store.get(key));
const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
beforeEach(() => {
  store = new Map([[key, JSON.stringify({start})]]);
  Object.defineProperty(globalThis, "localStorage", {configurable: true, value: {
    get length() { return store.size; },
    key: index => [...store.keys()][index],
    getItem: k => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
  }});
});
afterEach(() => {
  if (original) Object.defineProperty(globalThis, "localStorage", original);
  else delete globalThis.localStorage;
});

test("check-in needs opt-in and stays out of saved work transfers", () => {
  assert.deepEqual(exportWork(localStorage, {}).file.records, []);
  store.clear();
  notePilot("open", coding, "python", start);
  notePilot("edit", coding, "python", start + 1);
  assert.equal(store.size, 0);
  localStorage.getItem = () => { throw new Error("Storage denied"); };
  assert.doesNotThrow(() => notePilot("open", coding, "python", start));
});

test("record only the first discovery and saved edit, then count a later run once", () => {
  const note = (action, ms) => notePilot(action, coding, "python", start + ms);
  note("open", 60_000);
  note("open", 90_000);
  note("run", 100_000);
  assert.deepEqual(summary(), {start, discoveryMs: 60_000, firstKind: "Coding"});
  note("edit", 120_000);
  note("edit", 150_000);
  note("reopen", 170_000);
  notePilot("reopen", coding, "go", start + day);
  notePilot("reopen", "design-link-aliases", "", start + day);
  note("edit", day);
  assert.deepEqual(summary(), {start, discoveryMs: 60_000, firstKind: "Coding",
    draft: coding + "/python", saved: start + 120_000});
  note("reopen", 2 * day);
  note("run", 2 * day + 1);
  note("edit", 2 * day + 2);
  assert.equal(summary().reopened, start + 2 * day);
  assert.equal(summary().action, "Ran code");
  assert.equal(summary().actionAt, start + 2 * day + 1);
});

test("the return window ends exactly seven days after the first edit", () => {
  const note = (action, ms) => notePilot(action, "design-link-aliases", "", start + ms);
  note("open", 60_001);
  note("edit", 90_000);
  note("reopen", 7 * day + 90_001);
  assert.equal(summary().reopened, undefined);
  note("reopen", 7 * day + 90_000);
  note("edit", 7 * day + 90_001);
  assert.equal(summary().reopened, start + 7 * day + 90_000);
  assert.equal(summary().action, undefined);
});
