// Biblioteca de vozes: só clonada (referência autorizada + transcrição + consentimento).

import { all, get, now, run, uid, VOICE_COLS } from "../db.ts";
import { bad, binary, missing, need, route, type Route } from "../http.ts";
import { fromDataUrl, removeVoiceRef, saveVoiceRef, voiceRefDataUrl } from "../files.ts";
import { parseWav } from "../wav.ts";

type VoiceRow = {
  id: string;
  name: string;
  description: string;
  type: string;
  lang: string;
  ref_path: string;
  ref_text: string;
  consent_at: number | null;
  seed: number | null;
  hasRef: number;
};

const MAX_REF_BYTES = 8 * 1024 * 1024;

export const voiceRoutes: Route[] = [
  route("GET", /^\/api\/voices$/, ({ url }) => {
    const q = (url.searchParams.get("q") || "").trim();
    const sort = url.searchParams.get("sort") || "updated";
    const favorites = url.searchParams.get("favorites") === "1";
    const archived = url.searchParams.get("archived") === "1";

    let sql = `SELECT ${VOICE_COLS} FROM voices WHERE archived = ?`;
    const params: unknown[] = [archived ? 1 : 0];
    if (favorites) sql += " AND favorite = 1";
    if (q) {
      sql += " AND (name LIKE ? OR description LIKE ?)";
      params.push(`%${q}%`, `%${q}%`);
    }
    sql +=
      sort === "name"
        ? " ORDER BY name COLLATE NOCASE"
        : sort === "created"
          ? " ORDER BY created_at DESC"
          : " ORDER BY COALESCE(last_used_at, created_at) DESC";
    return all(sql, ...params);
  }),

  route("GET", /^\/api\/voices\/(?<id>[\w-]+)$/, ({ params }) => {
    const voice = get<VoiceRow>(`SELECT ${VOICE_COLS} FROM voices WHERE id = ?`, params.id);
    if (!voice) throw missing("voz não encontrada");
    return voice;
  }),

  route("GET", /^\/api\/voices\/(?<id>[\w-]+)\/ref$/, ({ params }) => {
    const voice = get<VoiceRow>("SELECT * FROM voices WHERE id = ?", params.id);
    if (!voice?.ref_path) throw missing("voz sem amostra");
    const dataUrl = voiceRefDataUrl(voice.ref_path);
    const bytes = Buffer.from(dataUrl.split(",")[1], "base64");
    const mime = dataUrl.slice(5, dataUrl.indexOf(";"));
    return binary(bytes, mime, `${voice.name}.${voice.ref_path.split(".").pop()}`);
  }),

  route("POST", /^\/api\/voices$/, ({ body }) => {
    const name = String(body?.name || "").trim();
    if (!name) throw bad("nome da voz é obrigatório");
    const ref = need(body?.ref, "envie uma amostra de voz (data URL)");
    const { bytes } = fromDataUrl(ref);
    if (bytes.length > MAX_REF_BYTES) throw bad("amostra grande demais (máx. 8 MiB)");

    let refMs = 0;
    try {
      const wav = parseWav(bytes);
      refMs = Math.round((wav.pcm.length / wav.sampleRate) * 1000);
    } catch {
      // mp3/flac: a duração fica sem medida, o motor ainda aceita a referência
    }

    const id = uid();
    const saved = saveVoiceRef(id, ref);
    run(
      `INSERT INTO voices (id, name, description, type, lang, favorite, archived, ref_path, ref_text, ref_ms, consent_at, seed, uses, created_at)
       VALUES (?,?,?,?,?,0,0,?,?,?,?,NULL,0,?)`,
      id,
      name,
      String(body?.description || ""),
      "clonada",
      String(body?.lang || "pt-BR"),
      saved.path,
      String(body?.text || ""),
      refMs,
      body?.consent === false ? null : now(),
      now(),
    );
    return get(`SELECT ${VOICE_COLS} FROM voices WHERE id = ?`, id);
  }),

  route("PATCH", /^\/api\/voices\/(?<id>[\w-]+)$/, ({ params, body }) => {
    const voice = get<VoiceRow>("SELECT * FROM voices WHERE id = ?", params.id);
    if (!voice) throw missing("voz não encontrada");

    if (body?.ref) {
      const { bytes } = fromDataUrl(body.ref);
      if (bytes.length > MAX_REF_BYTES) throw bad("amostra grande demais (máx. 8 MiB)");
      removeVoiceRef(voice.ref_path);
      const saved = saveVoiceRef(voice.id, body.ref);
      run("UPDATE voices SET ref_path = ? WHERE id = ?", saved.path, voice.id);
    }

    const fields: [string, unknown][] = [];
    for (const [key, col] of [
      ["name", "name"],
      ["description", "description"],
      ["lang", "lang"],
      ["refText", "ref_text"],
      ["seed", "seed"],
    ] as const) {
      if (body?.[key] !== undefined) fields.push([col, body[key]]);
    }
    for (const [key, col] of [
      ["favorite", "favorite"],
      ["archived", "archived"],
    ] as const) {
      if (body?.[key] !== undefined) fields.push([col, body[key] ? 1 : 0]);
    }
    if (fields.length) {
      const sql = `UPDATE voices SET ${fields.map(([col]) => `${col} = ?`).join(", ")} WHERE id = ?`;
      run(sql, ...fields.map(([, v]) => v), voice.id);
    }
    return get(`SELECT ${VOICE_COLS} FROM voices WHERE id = ?`, voice.id);
  }),

  route("POST", /^\/api\/voices\/(?<id>[\w-]+)\/duplicate$/, ({ params }) => {
    const voice = get<VoiceRow>("SELECT * FROM voices WHERE id = ?", params.id);
    if (!voice) throw missing("voz não encontrada");
    const id = uid();
    const ref = voice.ref_path ? voiceRefDataUrl(voice.ref_path) : null;
    const saved = ref ? saveVoiceRef(id, ref) : { path: "" };
    run(
      `INSERT INTO voices (id, name, description, type, lang, favorite, archived, ref_path, ref_text, ref_ms, consent_at, seed, uses, created_at)
       VALUES (?,?,?,?,?,0,0,?,?,?,?,?,0,?)`,
      id,
      `${voice.name} (cópia)`,
      voice.description,
      voice.type,
      voice.lang,
      saved.path,
      voice.ref_text,
      0,
      voice.consent_at ?? now(),
      voice.seed,
      now(),
    );
    return get(`SELECT ${VOICE_COLS} FROM voices WHERE id = ?`, id);
  }),

  route("DELETE", /^\/api\/voices\/(?<id>[\w-]+)$/, ({ params }) => {
    const voice = get<VoiceRow>("SELECT * FROM voices WHERE id = ?", params.id);
    if (!voice) throw missing("voz não encontrada");
    removeVoiceRef(voice.ref_path);
    run("DELETE FROM voices WHERE id = ?", params.id);
    return undefined;
  }),
];
