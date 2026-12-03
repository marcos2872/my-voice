// SQLite (node:sqlite, sem dep nativa) + pasta de arquivos para os áudios.
// Se node:sqlite incomodar, troque só este arquivo por better-sqlite3.

import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

export const DATA_DIR = process.env.DATA_DIR || join(process.cwd(), "data");
export const AUDIO_DIR = join(DATA_DIR, "audios");
export const VOICE_DIR = join(DATA_DIR, "voices");
export const MP3_DIR = join(DATA_DIR, "mp3");

for (const dir of [DATA_DIR, AUDIO_DIR, VOICE_DIR, MP3_DIR]) mkdirSync(dir, { recursive: true });

export const db = new DatabaseSync(join(DATA_DIR, "studio.db"));
db.exec("PRAGMA journal_mode = WAL");
db.exec("PRAGMA foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS voices (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT 'clonada',
  lang TEXT NOT NULL DEFAULT 'pt-BR',
  favorite INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  ref_path TEXT NOT NULL DEFAULT '',
  ref_text TEXT NOT NULL DEFAULT '',
  ref_ms INTEGER NOT NULL DEFAULT 0,
  consent_at INTEGER,
  seed INTEGER,
  uses INTEGER NOT NULL DEFAULT 0,
  last_used_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS audios (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL DEFAULT '',
  project_id TEXT,
  voice_id TEXT,
  meta TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audios_created ON audios(created_at DESC);

CREATE TABLE IF NOT EXISTS audio_versions (
  id TEXT PRIMARY KEY,
  audio_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  path TEXT NOT NULL,
  dur_ms INTEGER NOT NULL DEFAULT 0,
  params TEXT NOT NULL DEFAULT '{}',
  seed INTEGER,
  current INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_versions_audio ON audio_versions(audio_id, created_at DESC);

CREATE TABLE IF NOT EXISTS batches (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  project_id TEXT,
  default_voice_id TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS batch_lines (
  id TEXT PRIMARY KEY,
  batch_id TEXT NOT NULL,
  line_no INTEGER NOT NULL,
  text TEXT NOT NULL,
  voice_id TEXT,
  speed TEXT NOT NULL DEFAULT 'normal',
  status TEXT NOT NULL DEFAULT 'pendente',
  error TEXT NOT NULL DEFAULT '',
  audio_id TEXT,
  dur_ms INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_lines_batch ON batch_lines(batch_id, line_no);

CREATE TABLE IF NOT EXISTS scripts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  project_id TEXT,
  default_pause_ms INTEGER NOT NULL DEFAULT 300,
  slots TEXT NOT NULL DEFAULT '{}',
  last_error TEXT NOT NULL DEFAULT '',
  audio_id TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS script_lines (
  id TEXT PRIMARY KEY,
  script_id TEXT NOT NULL,
  line_no INTEGER NOT NULL,
  slot TEXT NOT NULL,
  text TEXT NOT NULL,
  pause_ms INTEGER
);
CREATE INDEX IF NOT EXISTS idx_script_lines ON script_lines(script_id, line_no);

CREATE TABLE IF NOT EXISTS prefs (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`);

// um lote interrompido no meio não pode voltar com fala presa em "gerando"
db.exec("UPDATE batch_lines SET status = 'pendente' WHERE status = 'gerando'");

export const all = <T>(sql: string, ...params: unknown[]) =>
  db.prepare(sql).all(...(params as never[])) as T[];

export const get = <T>(sql: string, ...params: unknown[]) =>
  (db.prepare(sql).get(...(params as never[])) as T | undefined) ?? null;

export const run = (sql: string, ...params: unknown[]) =>
  db.prepare(sql).run(...(params as never[]));

export const uid = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export const now = () => Date.now();

// ---------------------------------------------------------------- queries

export const VOICE_COLS = `id, name, description, type, lang, favorite, archived, ref_text AS refText,
  ref_ms AS refMs, consent_at AS consentAt, seed, uses, last_used_at AS lastUsedAt,
  created_at AS createdAt, ref_path <> '' AS hasRef`;

export const AUDIO_COLS = `a.id, a.kind, a.title, a.text, a.project_id AS projectId, a.voice_id AS voiceId,
  a.meta, a.created_at AS createdAt, v.id AS versionId, v.path AS versionPath, v.dur_ms AS durMs,
  v.created_at AS versionAt, (SELECT count(*) FROM audio_versions x WHERE x.audio_id = a.id) AS versions`;

/** versão aberta por padrão (a mais nova marcada como atual) */
export const AUDIO_JOIN = `LEFT JOIN audio_versions v ON v.audio_id = a.id AND v.current = 1`;

export function touchVoice(voiceId: string | null | undefined) {
  if (!voiceId) return;
  run("UPDATE voices SET uses = uses + 1, last_used_at = ? WHERE id = ?", now(), voiceId);
}

export function pruneAudios(limit: number) {
  if (!Number.isFinite(limit) || limit <= 0) return [] as string[];
  const stale = all<{ id: string }>(
    "SELECT id FROM audios ORDER BY created_at DESC LIMIT -1 OFFSET ?",
    limit,
  );
  for (const row of stale) {
    run("DELETE FROM audio_versions WHERE audio_id = ?", row.id);
    run("DELETE FROM audios WHERE id = ?", row.id);
  }
  return stale.map((r) => r.id);
}

export type Prefs = { defaultFormat: "wav" | "mp3"; historyLimit: number };

export function readPrefs(): Prefs {
  const rows = all<{ key: string; value: string }>("SELECT key, value FROM prefs");
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    defaultFormat: map.defaultFormat === "mp3" ? "mp3" : "wav",
    historyLimit: Number(map.historyLimit) > 0 ? Number(map.historyLimit) : 300,
  };
}

export function writePrefs(p: Partial<Prefs>) {
  const cur = readPrefs();
  const next = { ...cur, ...p };
  const put = db.prepare("INSERT INTO prefs (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value");
  put.run("defaultFormat", next.defaultFormat);
  put.run("historyLimit", String(next.historyLimit));
  return next;
}
