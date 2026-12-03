// IndexedDB: histórico de gerações e biblioteca de vozes de referência.

export type Generation = {
  id: string;
  createdAt: number;
  text: string;
  engine: string;
  params: Record<string, unknown>;
  wav: Blob;
  ms: number;
};

export type Voice = {
  id: string;
  name: string;
  createdAt: number;
  dataUrl: string;
  text: string;
};

const DB = "my-voice";
const VERSION = 1;

let dbp: Promise<IDBDatabase> | null = null;

const open = () => {
  dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("history")) db.createObjectStore("history", { keyPath: "id" });
      if (!db.objectStoreNames.contains("voices")) db.createObjectStore("voices", { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
};

async function tx<T>(store: string, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(store, mode);
    const req = run(t.objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const all = async <T>(store: string) => (await tx<T[]>(store, "readonly", (s) => s.getAll())) ?? [];

export const listHistory = () => all<Generation>("history");
export const putHistory = (g: Generation) => tx("history", "readwrite", (s) => s.put(g));
export const delHistory = (id: string) => tx("history", "readwrite", (s) => s.delete(id));

export const listVoices = () => all<Voice>("voices");
export const putVoice = (v: Voice) => tx("voices", "readwrite", (s) => s.put(v));
export const delVoice = (id: string) => tx("voices", "readwrite", (s) => s.delete(id));

export const uid = () => crypto.randomUUID();
