import assert from "node:assert/strict";
import test from "node:test";
import { followsPerson, loadFollowedPeople, toggleFollowPerson } from "./follow-people.ts";

const store = new Map<string, string>();
const memory = {
  getItem(key: string) {
    return store.has(key) ? store.get(key)! : null;
  },
  setItem(key: string, value: string) {
    store.set(key, String(value));
  },
  removeItem(key: string) {
    store.delete(key);
  },
};

Object.defineProperty(globalThis, "window", { value: globalThis, configurable: true });
Object.defineProperty(globalThis, "localStorage", { value: memory, configurable: true });

test("following a peer is stored by name and can be undone", () => {
  store.clear();
  assert.deepEqual(loadFollowedPeople(), []);
  assert.deepEqual(toggleFollowPerson("Oheime"), ["Oheime"]);
  assert.equal(followsPerson("oheime"), true);
  assert.equal(followsPerson("nimbus15"), false);
  assert.deepEqual(toggleFollowPerson("oheime"), []);
  assert.equal(followsPerson("Oheime"), false);
});
