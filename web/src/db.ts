// IndexedDB: histórico de gerações e biblioteca de vozes de referência.
// Metadados e áudio ficam em stores separadas: a lista não carrega blob nenhum.

export type Generation = {
  id: string;
  createdAt: number;
  text: string;
  engine: string;
  params: Record<string, unknown>;
  ms: number;
  ext: string;
};

export type Voice = {
  id: string;
  name: string;
  createdAt: number;
  dataUrl: string;
  text: string;
};

const DB = "my-voice";
const VERSION = 2;
export const LIMIT = 30;

let dbp: Promise<IDBDatabase> | null = null;

const open = () => {
  dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      // v1 guardava o wav dentro do próprio registro; refaz a store sem os blobs
      if (db.objectStoreNames.contains("history")) db.deleteObjectStore("history");
      db.createObjectStore("history", { keyPath: "id" });
      if (!db.objectStoreNames.contains("clips")) db.createObjectStore("clips");
      if (!db.objectStoreNames.contains("voices")) db.createObjectStore("voices", { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
};

async function tx<T>(
  store: string,
  mode: IDBTransactionMode,
  run: (s: IDBObjectStore) => IDBRequest,
): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(store, mode);
    const req = run(t.objectStore(store));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  });
}

const all = async <T>(store: string) => (await tx<T[]>(store, "readonly", (s) => s.getAll())) ?? [];

export const listHistory = () => all<Generation>("history");
export const getClip = (id: string) => tx<Blob | undefined>("clips", "readonly", (s) => s.get(id));

/** grava a geração e poda as mais antigas, para a lista e o disco não crescerem sem fim */
export async function putHistory(g: Generation, audio: Blob) {
  await tx("history", "readwrite", (s) => s.put(g));
  await tx("clips", "readwrite", (s) => s.put(audio, g.id));
  for (const old of (await listHistory()).sort((a, b) => b.createdAt - a.createdAt).slice(LIMIT)) {
    await delHistory(old.id);
  }
}

export async function delHistory(id: string) {
  await tx("history", "readwrite", (s) => s.delete(id));
  await tx("clips", "readwrite", (s) => s.delete(id));
}

export const listVoices = () => all<Voice>("voices");
export const putVoice = (v: Voice) => tx("voices", "readwrite", (s) => s.put(v));
export const delVoice = (id: string) => tx("voices", "readwrite", (s) => s.delete(id));

// crypto.randomUUID só existe em contexto seguro (https/localhost): pela rede local cai no fallback
export const uid = () => crypto.randomUUID?.() ?? `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
