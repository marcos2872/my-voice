// Áudios gerados: áudio + versões (geração / ajuste), download WAV/MP3.

import { all, get, run, touchVoice, AUDIO_COLS, AUDIO_JOIN } from "../db.ts";
import { bad, binary, intParam, missing, route, type Route } from "../http.ts";
import { fromDataUrl, removeAudioDir, wavBytesOf } from "../files.ts";
import { addVersion, saveGenerated } from "../queue.ts";
import { mp3Of } from "../mp3.ts";

type AudioRow = {
  id: string;
  kind: string;
  title: string;
  text: string;
  projectId: string | null;
  voiceId: string | null;
  meta: string;
  createdAt: number;
};

type VersionRow = { id: string; path: string; current: number };

const withMeta = <T extends { meta: string }>(row: T) => ({ ...row, meta: safeMeta(row.meta) });

const safeMeta = (raw: string): Record<string, unknown> => {
  try {
    return JSON.parse(raw || "{}") as Record<string, unknown>;
  } catch {
    return {};
  }
};

const detail = (id: string) => {
  const audio = get<AudioRow>(`SELECT ${AUDIO_COLS} FROM audios a ${AUDIO_JOIN} WHERE a.id = ?`, id);
  if (!audio) throw missing("áudio não encontrado");
  const versions = all(
    `SELECT id, kind, dur_ms AS durMs, params, seed, current, created_at AS createdAt
     FROM audio_versions WHERE audio_id = ? ORDER BY created_at DESC`,
    id,
  ).map((v) => {
    const row = v as { params: string } & Record<string, unknown>;
    return { ...row, params: safeMeta(row.params) };
  });
  const project = audio.projectId
    ? get<{ id: string; name: string }>("SELECT id, name FROM projects WHERE id = ?", audio.projectId)
    : null;
  const voice = audio.voiceId
    ? get<{ id: string; name: string }>("SELECT id, name FROM voices WHERE id = ?", audio.voiceId)
    : null;
  return { ...withMeta(audio), versions, project, voice, meta: safeMeta(audio.meta) };
};

const pickVersion = (audioId: string, versionId?: string | null) => {
  const row = versionId
    ? get<VersionRow>("SELECT id, path, current FROM audio_versions WHERE audio_id = ? AND id = ?", audioId, versionId)
    : get<VersionRow>("SELECT id, path, current FROM audio_versions WHERE audio_id = ? ORDER BY current DESC, created_at DESC LIMIT 1", audioId);
  if (!row) throw missing("versão não encontrada");
  return row;
};

export const audioRoutes: Route[] = [
  route("GET", /^\/api\/audios$/, ({ url }) => {
    const kind = url.searchParams.get("kind");
    const projectId = url.searchParams.get("projectId");
    const voiceId = url.searchParams.get("voiceId");
    const q = (url.searchParams.get("q") || "").trim();
    const limit = intParam(url.searchParams.get("limit"), 60);

    let sql = `SELECT ${AUDIO_COLS} FROM audios a ${AUDIO_JOIN} WHERE 1 = 1`;
    const params: unknown[] = [];
    if (kind) {
      sql += " AND a.kind = ?";
      params.push(kind);
    }
    if (projectId === "none") sql += " AND a.project_id IS NULL";
    else if (projectId) {
      sql += " AND a.project_id = ?";
      params.push(projectId);
    }
    if (voiceId) {
      sql += " AND a.voice_id = ?";
      params.push(voiceId);
    }
    if (q) {
      sql += " AND (a.title LIKE ? OR a.text LIKE ?)";
      params.push(`%${q}%`, `%${q}%`);
    }
    sql += " ORDER BY a.created_at DESC LIMIT ?";
    params.push(limit);
    return all(sql, ...params).map((r) => withMeta(r as { meta: string }));
  }),

  route("GET", /^\/api\/audios\/(?<id>[\w-]+)$/, ({ params }) => detail(params.id)),

  route("POST", /^\/api\/audios$/, ({ body }) => {
    if (!body?.wav) throw bad("envie o wav gerado (data URL)");
    const { bytes } = fromDataUrl(body.wav);
    const text = String(body?.text || "");
    const saved = saveGenerated({
      kind: (body?.kind as "simples" | "multi" | "lote") || "simples",
      title: String(body?.title || "").trim() || defaultTitle(text),
      text,
      projectId: body?.projectId || null,
      voiceId: body?.voiceId || null,
      meta: body?.meta || {},
      wav: bytes,
      params: body?.params || {},
      seed: typeof body?.seed === "number" ? body.seed : null,
    });
    touchVoice(body?.voiceId);
    return { id: saved.audioId, versionId: saved.versionId, durMs: saved.durMs };
  }),

  route("POST", /^\/api\/audios\/(?<id>[\w-]+)\/versions$/, ({ params, body }) => {
    const audio = get<AudioRow>("SELECT * FROM audios WHERE id = ?", params.id);
    if (!audio) throw missing("áudio não encontrado");
    if (!body?.wav) throw bad("envie o wav da nova versão");
    const { bytes } = fromDataUrl(body.wav);
    const saved = addVersion({
      audioId: audio.id,
      wav: bytes,
      versionKind: body?.kind === "ajuste" ? "ajuste" : "geracao",
      params: body?.params || {},
      seed: typeof body?.seed === "number" ? body.seed : null,
    });
    touchVoice(audio.voiceId);
    return { id: saved.versionId, durMs: saved.durMs };
  }),

  route("PATCH", /^\/api\/audios\/(?<id>[\w-]+)$/, ({ params, body }) => {
    const audio = get<AudioRow>("SELECT * FROM audios WHERE id = ?", params.id);
    if (!audio) throw missing("áudio não encontrado");
    if (body?.title !== undefined) run("UPDATE audios SET title = ? WHERE id = ?", String(body.title).trim(), audio.id);
    if (body?.projectId !== undefined) {
      run("UPDATE audios SET project_id = ? WHERE id = ?", body.projectId || null, audio.id);
    }
    return detail(audio.id);
  }),

  route("DELETE", /^\/api\/audios\/(?<id>[\w-]+)$/, ({ params }) => {
    const audio = get<AudioRow>("SELECT * FROM audios WHERE id = ?", params.id);
    if (!audio) throw missing("áudio não encontrado");
    run("DELETE FROM audio_versions WHERE audio_id = ?", audio.id);
    run("DELETE FROM audios WHERE id = ?", audio.id);
    removeAudioDir(audio.id);
    return undefined;
  }),

  route("POST", /^\/api\/audios\/(?<id>[\w-]+)\/versions\/(?<vid>[\w-]+)\/current$/, ({ params }) => {
    const version = get<VersionRow>("SELECT id, path, current FROM audio_versions WHERE id = ? AND audio_id = ?", params.vid, params.id);
    if (!version) throw missing("versão não encontrada");
    run("UPDATE audio_versions SET current = 0 WHERE audio_id = ?", params.id);
    run("UPDATE audio_versions SET current = 1 WHERE id = ?", params.vid);
    return detail(params.id);
  }),

  route("GET", /^\/api\/audios\/(?<id>[\w-]+)\/(?<ext>wav|mp3)$/, async ({ params, url }) => {
    const audio = get<AudioRow>("SELECT * FROM audios WHERE id = ?", params.id);
    if (!audio) throw missing("áudio não encontrado");
    const version = pickVersion(audio.id, url.searchParams.get("version"));
    const name = `${audio.title.replace(/[^\w\-. ]+/g, "").slice(0, 60) || "audio"}.${params.ext}`;
    if (params.ext === "mp3") return binary(await mp3Of(audio.id, version.id, version.path), "audio/mpeg", name);
    return binary(wavBytesOf(version.path), "audio/wav", name);
  }),
];

const defaultTitle = (text: string) => {
  const clean = text.replace(/<\|[^|]+\|>/g, "").replace(/\s+/g, " ").trim();
  return clean.length > 60 ? `${clean.slice(0, 57)}…` : clean || "Áudio sem título";
};

export { defaultTitle };
