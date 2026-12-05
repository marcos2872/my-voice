// Fila única (1 worker): lote e multi-falante rodam no servidor, então continuam
// mesmo com a aba fechada. Prioridade: multi > fala de lote (regenerar) > lote.

import { all, get, now, pruneAudios, readPrefs, run, touchVoice, uid } from "./db.ts";
import { removeAudioDir, saveVersion, voiceRefDataUrl } from "./files.ts";
import { parseWav, encodeWav, concat, silence } from "./wav.ts";
import { synth } from "./engine.ts";
import { prefixForSpeed } from "../../web/src/delivery.ts";

type Job = { kind: "multi" | "line" | "batch"; id: string };

type LineRow = {
  id: string;
  batch_id: string;
  line_no: number;
  text: string;
  voice_id: string | null;
  speed: string;
  status: string;
  audio_id: string | null;
};

type BatchRow = { id: string; name: string; project_id: string | null; default_voice_id: string | null };

type ScriptRow = {
  id: string;
  name: string;
  project_id: string | null;
  default_pause_ms: number;
  slots: string;
  last_error: string;
};

const lanes: Record<Job["kind"], Job[]> = { multi: [], line: [], batch: [] };
let busy = false;

export const queueStats = () => ({
  busy,
  pending: lanes.multi.length + lanes.line.length + lanes.batch.length,
});

export function enqueue(kind: Job["kind"], id: string) {
  if (!lanes[kind].some((j) => j.id === id)) lanes[kind].push({ kind, id });
  void pump();
}

async function pump() {
  if (busy) return;
  busy = true;
  try {
    for (;;) {
      const job = lanes.multi.shift() ?? lanes.line.shift() ?? lanes.batch.shift();
      if (!job) return;
      try {
        await runJob(job);
      } catch (e) {
        console.error(`[fila] ${job.kind} ${job.id}:`, (e as Error).message);
      }
    }
  } finally {
    busy = false;
  }
}

async function runJob(job: Job) {
  if (job.kind === "multi") return runMulti(job.id);
  if (job.kind === "line") return generateLine(job.id);
  const pending = all<{ id: string }>(
    "SELECT id FROM batch_lines WHERE batch_id = ? AND status IN ('pendente','falha') ORDER BY line_no",
    job.id,
  );
  for (const line of pending) await generateLine(line.id);
}

// ---------------------------------------------------------------- gravação

export function saveGenerated(o: {
  kind: "simples" | "multi" | "lote";
  title: string;
  text: string;
  projectId?: string | null;
  voiceId?: string | null;
  meta?: Record<string, unknown>;
  wav: Buffer;
  params?: Record<string, unknown>;
  seed?: number | null;
  versionKind?: "geracao" | "ajuste";
}) {
  const audioId = uid();
  const versionId = uid();
  const rel = saveVersion(audioId, versionId, o.wav);
  const parsed = parseWav(o.wav);
  const durMs = Math.round((parsed.pcm.length / parsed.sampleRate) * 1000);
  const meta = JSON.stringify({ ...o.meta, voiceName: o.meta?.voiceName ?? voiceName(o.voiceId) });

  run(
    "INSERT INTO audios (id, kind, title, text, project_id, voice_id, meta, created_at) VALUES (?,?,?,?,?,?,?,?)",
    audioId,
    o.kind,
    o.title,
    o.text,
    o.projectId ?? null,
    o.voiceId ?? null,
    meta,
    now(),
  );
  run(
    "INSERT INTO audio_versions (id, audio_id, kind, path, dur_ms, params, seed, current, created_at) VALUES (?,?,?,?,?,?,?,1,?)",
    versionId,
    audioId,
    o.versionKind ?? "geracao",
    rel,
    durMs,
    JSON.stringify(o.params ?? {}),
    o.seed ?? null,
    now(),
  );
  afterGeneration();
  return { audioId, versionId, durMs };
}

export function addVersion(o: {
  audioId: string;
  wav: Buffer;
  versionKind: "geracao" | "ajuste";
  params?: Record<string, unknown>;
  seed?: number | null;
}) {
  const versionId = uid();
  const rel = saveVersion(o.audioId, versionId, o.wav);
  const parsed = parseWav(o.wav);
  const durMs = Math.round((parsed.pcm.length / parsed.sampleRate) * 1000);
  run("UPDATE audio_versions SET current = 0 WHERE audio_id = ?", o.audioId);
  run(
    "INSERT INTO audio_versions (id, audio_id, kind, path, dur_ms, params, seed, current, created_at) VALUES (?,?,?,?,?,?,?,1,?)",
    versionId,
    o.audioId,
    o.versionKind,
    rel,
    durMs,
    JSON.stringify(o.params ?? {}),
    o.seed ?? null,
    now(),
  );
  afterGeneration();
  return { versionId, durMs };
}

/** poda o acervo em toda gravação (avulsa ou da fila); apaga WAV e MP3 juntos */
function afterGeneration() {
  const limit = readPrefs().historyLimit;
  for (const id of pruneAudios(limit)) removeAudioDir(id);
}

// ---------------------------------------------------------------- helpers

function voiceName(voiceId: string | null | undefined) {
  if (!voiceId) return "";
  return get<{ name: string }>("SELECT name FROM voices WHERE id = ?", voiceId)?.name ?? "";
}

function reference(voiceId: string | null | undefined) {
  if (!voiceId) return null;
  const v = get<{ ref_path: string; ref_text: string }>(
    "SELECT ref_path, ref_text FROM voices WHERE id = ?",
    voiceId,
  );
  if (!v?.ref_path) return null;
  try {
    return { dataUrl: voiceRefDataUrl(v.ref_path), text: v.ref_text };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- lote

export async function generateLine(lineId: string) {
  const line = get<LineRow>("SELECT * FROM batch_lines WHERE id = ?", lineId);
  if (!line) return;
  // já foi gerada (a mesma fala pode estar na fila do lote e na de regenerar)
  if (line.status !== "pendente" && line.status !== "falha") return;
  const batch = get<BatchRow>("SELECT * FROM batches WHERE id = ?", line.batch_id);
  if (!batch) return;
  const voiceId = line.voice_id || batch.default_voice_id;
  run("UPDATE batch_lines SET status = 'gerando', error = '' WHERE id = ?", line.id);

  try {
    const wav = await synth({
      text: prefixForSpeed(line.speed) + line.text,
      reference: reference(voiceId),
    });
    const saved = saveGenerated({
      kind: "lote",
      title: `${batch.name} — ${String(line.line_no).padStart(3, "0")}`,
      text: line.text,
      projectId: batch.project_id,
      voiceId,
      meta: { batchId: batch.id, batchName: batch.name, speed: line.speed, lineNo: line.line_no },
      wav,
      params: { speed: line.speed },
    });
    run(
      "UPDATE batch_lines SET status = 'concluido', audio_id = ?, dur_ms = ? WHERE id = ?",
      saved.audioId,
      saved.durMs,
      line.id,
    );
    touchVoice(voiceId);
  } catch (e) {
    run(
      "UPDATE batch_lines SET status = 'falha', error = ? WHERE id = ?",
      String((e as Error).message || e).slice(0, 300),
      line.id,
    );
  }
}

// ---------------------------------------------------------------- multi

async function runMulti(scriptId: string) {
  const script = get<ScriptRow>("SELECT * FROM scripts WHERE id = ?", scriptId);
  if (!script) return;
  const lines = all<{ slot: string; text: string; pause_ms: number | null }>(
    "SELECT slot, text, pause_ms FROM script_lines WHERE script_id = ? ORDER BY line_no",
    scriptId,
  );
  const slots = JSON.parse(script.slots || "{}") as Record<string, { voiceId?: string; displayName?: string }>;

  try {
    if (!lines.length) throw new Error("roteiro sem falas");
    const parts: Int16Array[] = [];
    let rate = 0;
    for (const [i, line] of lines.entries()) {
      const slot = slots[line.slot];
      if (!slot?.voiceId) throw new Error(`fala ${i + 1}: slot ${line.slot || "(sem marcador)"} sem voz`);
      const wav = await synth({ text: line.text, reference: reference(slot.voiceId) });
      const parsed = parseWav(wav);
      if (!rate) rate = parsed.sampleRate;
      if (parsed.sampleRate !== rate) throw new Error("trechos com sample rate diferente");
      parts.push(parsed.pcm, silence(line.pause_ms ?? script.default_pause_ms, rate));
    }

    const saved = saveGenerated({
      kind: "multi",
      title: script.name,
      text: lines.map((l) => `[${l.slot}] ${l.text}`).join("\n"),
      projectId: script.project_id,
      voiceId: null,
      meta: {
        scriptId: script.id,
        pauseMs: script.default_pause_ms,
        slots: Object.fromEntries(
          Object.entries(slots).map(([k, v]) => [k, { name: v.displayName || voiceName(v.voiceId), voiceName: voiceName(v.voiceId) }]),
        ),
      },
      wav: encodeWav(concat(parts), rate),
      params: { pauseMs: script.default_pause_ms },
    });

    for (const slot of new Set(lines.map((l) => l.slot))) touchVoice(slots[slot]?.voiceId);
    run("UPDATE scripts SET last_error = '', audio_id = ? WHERE id = ?", saved.audioId, script.id);
  } catch (e) {
    run("UPDATE scripts SET last_error = ? WHERE id = ?", String((e as Error).message || e).slice(0, 300), scriptId);
  }
}
