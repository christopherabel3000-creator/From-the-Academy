// Saves kept on this device in IndexedDB (a career holds the whole world, too big for local storage).
const DB = 'from-the-academy';
const STORE = 'saves';

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(req && req.result);
    t.onerror = () => reject(t.error);
  });
}

export function save(slot, text, meta) { return tx('readwrite', s => s.put({ meta, text }, slot)); }
export async function load(slot) { const v = await tx('readonly', s => s.get(slot)); return v ? v.text : null; }
export async function metas() {
  const out = {};
  for (const k of ['auto', 'slot1', 'slot2', 'slot3']) {
    try { const v = await tx('readonly', s => s.get(k)); out[k] = v ? v.meta : null; } catch { out[k] = null; }
  }
  return out;
}
