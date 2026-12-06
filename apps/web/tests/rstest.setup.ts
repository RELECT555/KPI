import { expect } from '@rstest/core';
import * as jestDomMatchers from '@testing-library/jest-dom/matchers';

// Node 20+'s experimental global `localStorage` accessor (present but
// non-functional without --localstorage-file) shadows the happy-dom
// environment's own localStorage before rstest's global installer can copy
// it over — `installGlobal` skips any key already present on `global`. Patch
// it with a real in-memory Storage so code that reads localStorage at module
// scope (e.g. shared/api/authToken.ts) doesn't crash under test.
class MemoryStorage implements Storage {
  private store = new Map<string, string>();
  get length() {
    return this.store.size;
  }
  clear() {
    this.store.clear();
  }
  getItem(key: string) {
    return this.store.has(key) ? this.store.get(key)! : null;
  }
  key(index: number) {
    return Array.from(this.store.keys())[index] ?? null;
  }
  removeItem(key: string) {
    this.store.delete(key);
  }
  setItem(key: string, value: string) {
    this.store.set(key, String(value));
  }
}

for (const target of [
  globalThis,
  ...(typeof window !== 'undefined' ? [window] : []),
]) {
  Object.defineProperty(target, 'localStorage', {
    value: new MemoryStorage(),
    configurable: true,
    writable: true,
  });
}

expect.extend(jestDomMatchers);
