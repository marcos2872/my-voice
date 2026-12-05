// Migração one-shot do histórico antigo (IndexedDB) para o servidor.
// Roda uma vez e marca a flag; nunca apaga o IndexedDB.

import { api, blobToDataUrl } from "./store";

const FLAG = "my-voice:migrated-v3";

type LegacyRow = { id: string; createdAt: number; text: string; engine: string };

const openLegacy = () =>
  new Promise<IDBDatabase | null>((resolve) => {
    const req = indexedDB.open("my-voice");
    // banco não existia: o upgrade começa vazio, então aborta e não migra nada
    req.onupgradeneeded = () => req.transaction?.abort();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
  });

const readAll = <T>(db: IDBDatabase, store: string) =>
  new Promise<T[]>((resolve) => {
    const req = db.transaction(store, "readonly").objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => resolve([]);
  });

export async function migrateLegacy() {
  if (localStorage.getItem(FLAG)) return;

  // a bandeira só é gravada no fim: se o import falhar (api fora do ar), tenta de novo
  const db = await openLegacy();
  if (!db) return finish();
  if (!db.objectStoreNames.contains("history") || !db.objectStoreNames.contains("clips")) {
    db.close();
    return finish();
  }

  const rows = (await readAll<LegacyRow>(db, "history")).sort((a, b) => b.createdAt - a.createdAt).slice(0, 100);
  const clips = await new Promise<Map<string, Blob>>((resolve) => {
    const map = new Map<string, Blob>();
    const req = db.transaction("clips", "readonly").objectStore("clips").openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return resolve(map);
      map.set(String(cursor.key), cursor.value as Blob);
      cursor.continue();
    };
    req.onerror = () => resolve(map);
  });
  db.close();

  let imported = 0;
  for (const row of rows) {
    const clip = clips.get(row.id);
    if (!clip) continue;
    try {
      await api.audios.create({
        kind: "simples",
        text: row.text,
        wav: await blobToDataUrl(clip),
        meta: { engine: row.engine, legacy: true },
      });
      imported += 1;
    } catch {
      // item velho não pode travar o app: segue para o próximo
    }
  }
  if (imported) console.info(`[migração] ${imported} áudios do histórico antigo importados`);
  finish();
}

const finish = () => localStorage.setItem(FLAG, "1");
