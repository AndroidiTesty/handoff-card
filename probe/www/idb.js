// Tiny IndexedDB helper shared by the probe pages (card host origin only).
const DB = "hc-probe", STORE = "rows";
function idbOpen() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id" });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx(mode, fn) {
  const db = await idbOpen();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => res(out && out.result !== undefined ? out.result : out);
    t.onerror = () => rej(t.error);
  });
}
window.idbAll = () => tx("readonly", s => s.getAll());
window.idbPut = row => tx("readwrite", s => s.put(row));
window.idbClear = () => tx("readwrite", s => s.clear());
