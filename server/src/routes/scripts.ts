// Multi-falante: roteiro [s1]/[s2], voz e nome por slot, pausa padrão e por fala.

import { all, get, now, run, tx, uid } from "../db.ts";
import { bad, missing, route, type Route } from "../http.ts";
import { enqueue } from "../queue.ts";
import { parseScript, slotsIn, type Plate } from "../script.ts";

type ScriptRow = {
  id: string;
  name: string;
  project_id: string | null;
  default_pause_ms: number;
  slots: string;
  last_error: string;
  audio_id: string | null;
  created_at: number;
};

type SlotCfg = { voiceId?: string; displayName?: string };
type ScriptLine = { id: string; slot: string; text: string; pauseMs: number | null; lineNo: number };

const MAX_CHARS = 1200;
const MAX_PAUSE_MS = 5000;

/** a pausa vira silêncio em memória na geração: sem teto, um valor enorme derruba a api */
const pauseMs = (value: unknown, fallback: number) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.max(0, Math.min(MAX_PAUSE_MS, n)) : fallback;
};

const linesOf = (scriptId: string): ScriptLine[] =>
  all<{ id: string; slot: string; text: string; pause_ms: number | null; line_no: number }>(
    "SELECT id, slot, text, pause_ms, line_no FROM script_lines WHERE script_id = ? ORDER BY line_no",
    scriptId,
  ).map((l) => ({ id: l.id, slot: l.slot, text: l.text, pauseMs: l.pause_ms, lineNo: l.line_no }));

const slotsOf = (row: ScriptRow, lines = linesOf(row.id)) => {
  const cfg = safeSlots(row.slots);
  // slot usado no texto mas sem configuração aparece na revisão para o usuário escolher a voz
  for (const slot of slotsIn(lines)) if (!cfg[slot]) cfg[slot] = {};
  return cfg;
};

const safeSlots = (raw: string): Record<string, SlotCfg> => {
  try {
    return JSON.parse(raw || "{}") as Record<string, SlotCfg>;
  } catch {
    return {};
  }
};

const pendings = (slots: Record<string, SlotCfg>, lines: ScriptLine[]) =>
  lines.filter((l) => !l.slot || !slots[l.slot]?.voiceId).map((l) => l.lineNo);

/** valida antes de qualquer escrita: roteiro inválido não vira linha órfã na lista */
const parseText = (text: string): Plate[] => {
  const plates = parseScript(text);
  for (const p of plates) {
    if (!p.text) throw bad("há uma fala vazia no roteiro");
    if (p.text.length > MAX_CHARS) throw bad(`máximo de ${MAX_CHARS} caracteres por fala`);
  }
  return plates;
};

const detail = (id: string) => {
  const row = get<ScriptRow>("SELECT * FROM scripts WHERE id = ?", id);
  if (!row) throw missing("roteiro não encontrado");
  const lines = linesOf(row.id);
  const slots = slotsOf(row, lines);
  const voices = all<{ id: string; name: string }>("SELECT id, name FROM voices WHERE archived = 0");
  return {
    id: row.id,
    name: row.name,
    projectId: row.project_id,
    defaultPauseMs: row.default_pause_ms,
    createdAt: row.created_at,
    slots,
    lines,
    pendings: pendings(slots, lines),
    lastError: row.last_error,
    audioId: row.audio_id,
    voices,
  };
};

const writeLines = (scriptId: string, plates: Plate[]) => {
  run("DELETE FROM script_lines WHERE script_id = ?", scriptId);
  for (const [i, p] of plates.entries()) {
    run(
      "INSERT INTO script_lines (id, script_id, line_no, slot, text, pause_ms) VALUES (?,?,?,?,?,?)",
      uid(),
      scriptId,
      i + 1,
      p.slot,
      p.text,
      p.pauseMs,
    );
  }
};

export const scriptRoutes: Route[] = [
  route("GET", /^\/api\/scripts$/, () =>
    all<ScriptRow>("SELECT * FROM scripts ORDER BY created_at DESC").map((row) => {
      const lines = linesOf(row.id);
      const slots = slotsOf(row, lines);
      const pending = pendings(slots, lines);
      return {
        id: row.id,
        name: row.name,
        projectId: row.project_id,
        createdAt: row.created_at,
        defaultPauseMs: row.default_pause_ms,
        lineCount: lines.length,
        slotCount: new Set(lines.map((l) => l.slot)).size,
        pendings: pending.length,
        status: pending.length ? "pendencias" : "pronto",
        lastError: row.last_error,
      };
    }),
  ),

  route("POST", /^\/api\/scripts$/, ({ body }) => {
    const name = String(body?.name || "").trim();
    if (!name) throw bad("dê um nome ao roteiro");
    // valida antes de gravar: roteiro inválido não pode virar linha órfã na lista
    const plates = parseText(String(body?.text || ""));
    const id = uid();
    tx(() => {
      run(
        "INSERT INTO scripts (id, name, project_id, default_pause_ms, slots, created_at) VALUES (?,?,?,?,?,?)",
        id,
        name,
        body?.projectId || null,
        pauseMs(body?.defaultPauseMs, 300),
        JSON.stringify(body?.slots || {}),
        now(),
      );
      writeLines(id, plates);
    });
    return detail(id);
  }),

  route("GET", /^\/api\/scripts\/(?<id>[\w-]+)$/, ({ params }) => detail(params.id)),

  route("PATCH", /^\/api\/scripts\/(?<id>[\w-]+)$/, ({ params, body }) => {
    const row = get<ScriptRow>("SELECT * FROM scripts WHERE id = ?", params.id);
    if (!row) throw missing("roteiro não encontrado");
    if (body?.name !== undefined) run("UPDATE scripts SET name = ? WHERE id = ?", String(body.name).trim(), row.id);
    if (body?.projectId !== undefined) run("UPDATE scripts SET project_id = ? WHERE id = ?", body.projectId || null, row.id);
    if (body?.defaultPauseMs !== undefined) {
      run("UPDATE scripts SET default_pause_ms = ? WHERE id = ?", pauseMs(body.defaultPauseMs, row.default_pause_ms), row.id);
    }
    if (body?.slots !== undefined) run("UPDATE scripts SET slots = ? WHERE id = ?", JSON.stringify(body.slots), row.id);
    if (body?.text !== undefined) {
      const plates = parseText(String(body.text));
      tx(() => {
        writeLines(row.id, plates);
        run("UPDATE scripts SET audio_id = NULL, last_error = '' WHERE id = ?", row.id);
      });
    }
    if (body?.pauses && typeof body.pauses === "object") {
      for (const [lineId, pause] of Object.entries(body.pauses as Record<string, number | null>)) {
        const value = pause === null ? null : pauseMs(pause, row.default_pause_ms);
        run("UPDATE script_lines SET pause_ms = ? WHERE id = ? AND script_id = ?", value, lineId, row.id);
      }
    }
    return detail(row.id);
  }),

  route("DELETE", /^\/api\/scripts\/(?<id>[\w-]+)$/, ({ params }) => {
    const row = get<ScriptRow>("SELECT * FROM scripts WHERE id = ?", params.id);
    if (!row) throw missing("roteiro não encontrado");
    run("DELETE FROM script_lines WHERE script_id = ?", row.id);
    run("DELETE FROM scripts WHERE id = ?", row.id);
    return undefined;
  }),

  route("POST", /^\/api\/scripts\/(?<id>[\w-]+)\/generate$/, ({ params }) => {
    const row = get<ScriptRow>("SELECT * FROM scripts WHERE id = ?", params.id);
    if (!row) throw missing("roteiro não encontrado");
    const lines = linesOf(row.id);
    if (!lines.length) throw bad("roteiro sem falas");
    const slots = slotsOf(row, lines);
    const pending = pendings(slots, lines);
    if (pending.length) throw bad(`faltam vozes: ${pending.map((n) => `fala ${n}`).join(", ")}`);
    run("UPDATE scripts SET last_error = '' WHERE id = ?", row.id);
    enqueue("multi", row.id);
    return { queued: true };
  }),
];
