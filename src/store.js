// Card storage. IndexedDB on the card host origin in the browser; an in-memory
// store with the same interface for tests. Writes verify first: a card that
// fails verification is never written (HC-19).
import { requireValidCard } from "./card.js";

const clone = v => JSON.parse(JSON.stringify(v));

export class MemoryStore {
  constructor() { this.cards = new Map(); }
  async put(card) { await requireValidCard(card); this.cards.set(card.id, clone(card)); return card.id; }
  async get(id) { const c = this.cards.get(id); return c ? clone(c) : null; }
  async list() { return [...this.cards.values()].map(c => ({ id: c.id, title: c.title, created: c.created, rows: c.rows.length })); }
  async remove(id) { this.cards.delete(id); }
}

export class IdbStore {
  constructor(name = "handoff-card", idb = globalThis.indexedDB) { this.name = name; this.idb = idb; this.db = null; }
  open() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((res, rej) => {
      const r = this.idb.open(this.name, 1);
      r.onupgradeneeded = () => r.result.createObjectStore("cards", { keyPath: "id" });
      r.onsuccess = () => { this.db = r.result; res(this.db); };
      r.onerror = () => rej(r.error);
    });
  }
  async tx(mode, fn) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const t = db.transaction("cards", mode);
      const req = fn(t.objectStore("cards"));
      t.oncomplete = () => res(req ? req.result : undefined);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  }
  async put(card) { await requireValidCard(card); await this.tx("readwrite", s => s.put(clone(card))); return card.id; }
  async get(id) { return (await this.tx("readonly", s => s.get(id))) ?? null; }
  async list() { return (await this.tx("readonly", s => s.getAll())).map(c => ({ id: c.id, title: c.title, created: c.created, rows: c.rows.length })); }
  async remove(id) { await this.tx("readwrite", s => s.delete(id)); }
}
