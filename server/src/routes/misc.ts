// Saúde do backend, projetos e preferências.

import { all, get, now, readPrefs, run, uid, writePrefs } from "../db.ts";
import { bad, missing, route, type Route } from "../http.ts";
import { ENGINE, MODEL_ID, TTS_URL, engineHealth } from "../engine.ts";
import { queueStats } from "../queue.ts";

const count = (sql: string, ...params: unknown[]) => get<{ n: number }>(sql, ...params)?.n ?? 0;

export const miscRoutes: Route[] = [
  route("GET", /^\/api\/health$/, async () => ({
    ok: true,
    engine: { ...(await engineHealth()), id: ENGINE, model: MODEL_ID, url: TTS_URL },
    queue: queueStats(),
    counts: {
      audios: count("SELECT count(*) AS n FROM audios"),
      voices: count("SELECT count(*) AS n FROM voices"),
    },
  })),

  route("GET", /^\/api\/stats$/, () => ({
    audios: count("SELECT count(*) AS n FROM audios"),
    durMs: count("SELECT COALESCE(sum(dur_ms), 0) AS n FROM audio_versions WHERE current = 1"),
    voices: count("SELECT count(*) AS n FROM voices"),
    projects: count("SELECT count(*) AS n FROM projects"),
    batches: count("SELECT count(*) AS n FROM batches"),
    scripts: count("SELECT count(*) AS n FROM scripts"),
  })),

  // ------------------------------------------------------------ projetos

  route("GET", /^\/api\/projects$/, () =>
    all(
      `SELECT p.id, p.name, p.description, p.created_at AS createdAt,
         (SELECT count(*) FROM audios a WHERE a.project_id = p.id) AS audios,
         (SELECT count(*) FROM batches b WHERE b.project_id = p.id) AS batches,
         (SELECT count(*) FROM scripts s WHERE s.project_id = p.id) AS scripts
       FROM projects p ORDER BY p.name COLLATE NOCASE`,
    ),
  ),

  route("POST", /^\/api\/projects$/, ({ body }) => {
    const name = String(body?.name || "").trim();
    if (!name) throw bad("dê um nome ao projeto");
    const id = uid();
    run(
      "INSERT INTO projects (id, name, description, created_at) VALUES (?,?,?,?)",
      id,
      name,
      String(body?.description || ""),
      now(),
    );
    return get("SELECT id, name, description, created_at AS createdAt FROM projects WHERE id = ?", id);
  }),

  route("PATCH", /^\/api\/projects\/(?<id>[\w-]+)$/, ({ params, body }) => {
    const row = get<{ id: string }>("SELECT id FROM projects WHERE id = ?", params.id);
    if (!row) throw missing("projeto não encontrado");
    if (body?.name !== undefined) run("UPDATE projects SET name = ? WHERE id = ?", String(body.name).trim(), row.id);
    if (body?.description !== undefined) run("UPDATE projects SET description = ? WHERE id = ?", String(body.description), row.id);
    return get("SELECT id, name, description, created_at AS createdAt FROM projects WHERE id = ?", row.id);
  }),

  route("DELETE", /^\/api\/projects\/(?<id>[\w-]+)$/, ({ params }) => {
    const row = get<{ id: string }>("SELECT id FROM projects WHERE id = ?", params.id);
    if (!row) throw missing("projeto não encontrado");
    // o acervo não some junto: só fica sem projeto
    run("UPDATE audios SET project_id = NULL WHERE project_id = ?", row.id);
    run("UPDATE batches SET project_id = NULL WHERE project_id = ?", row.id);
    run("UPDATE scripts SET project_id = NULL WHERE project_id = ?", row.id);
    run("DELETE FROM projects WHERE id = ?", row.id);
    return undefined;
  }),

  // ------------------------------------------------------------ preferências

  route("GET", /^\/api\/prefs$/, () => readPrefs()),

  route("PUT", /^\/api\/prefs$/, ({ body }) => {
    const patch: { defaultFormat?: "wav" | "mp3"; historyLimit?: number } = {};
    if (body?.defaultFormat === "mp3" || body?.defaultFormat === "wav") patch.defaultFormat = body.defaultFormat;
    if (body?.historyLimit !== undefined) patch.historyLimit = Math.max(10, Math.min(5000, Number(body.historyLimit) || 300));
    return writePrefs(patch);
  }),
];
