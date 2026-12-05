// Lotes: colar/importar falas, revisar, gerar em sequência, baixar ZIP.

import { strToU8, Zip, ZipPassThrough } from "fflate";
import { all, get, now, run, uid } from "../db.ts";
import { bad, missing, route, type Route } from "../http.ts";
import { removeAudioDir, wavBytesOf } from "../files.ts";
import { enqueue } from "../queue.ts";

type BatchRow = { id: string; name: string; project_id: string | null; default_voice_id: string | null; created_at: number };
type LineRow = {
  id: string;
  line_no: number;
  text: string;
  voice_id: string | null;
  speed: string;
  status: string;
  error: string;
  audio_id: string | null;
  dur_ms: number;
};

const countsOf = (batchId: string) =>
  get<{ total: number; done: number; failed: number; working: number; pending: number }>(
    `SELECT count(*) AS total,
       COALESCE(sum(status = 'concluido'), 0) AS done,
       COALESCE(sum(status = 'falha'), 0) AS failed,
       COALESCE(sum(status = 'gerando'), 0) AS working,
       COALESCE(sum(status = 'pendente'), 0) AS pending
     FROM batch_lines WHERE batch_id = ?`,
    batchId,
  ) ?? { total: 0, done: 0, failed: 0, working: 0, pending: 0 };

const statusOf = (c: { total: number; done: number; failed: number; working: number; pending: number }) =>
  c.working > 0
    ? "gerando"
    : c.total > 0 && c.done === c.total
      ? "concluido"
      : c.done > 0 && c.pending === 0
        ? "parcial"
        : c.done === 0 && c.failed > 0 && c.pending === 0
          ? "falha"
          : "rascunho";

const summary = (row: BatchRow) => {
  const c = countsOf(row.id);
  return {
    id: row.id,
    name: row.name,
    projectId: row.project_id,
    defaultVoiceId: row.default_voice_id,
    createdAt: row.created_at,
    ...c,
    status: statusOf(c),
  };
};

const lineOut = (l: LineRow) => ({
  id: l.id,
  lineNo: l.line_no,
  text: l.text,
  voiceId: l.voice_id,
  speed: l.speed,
  status: l.status,
  error: l.error,
  audioId: l.audio_id,
  durMs: l.dur_ms,
});

const linesOf = (batchId: string) =>
  all<LineRow>("SELECT * FROM batch_lines WHERE batch_id = ? ORDER BY line_no", batchId).map(lineOut);

const dropAudio = (audioId: string | null) => {
  if (!audioId) return;
  run("DELETE FROM audio_versions WHERE audio_id = ?", audioId);
  run("DELETE FROM audios WHERE id = ?", audioId);
  removeAudioDir(audioId);
};

const slug = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/<\|[^|]+\|>/g, "")
    .replace(/[^\w]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40)
    .toLowerCase() || "fala";

export const batchRoutes: Route[] = [
  route("GET", /^\/api\/batches$/, ({ url }) => {
    const q = (url.searchParams.get("q") || "").trim().toLowerCase();
    const status = url.searchParams.get("status") || "";
    return all<BatchRow>("SELECT * FROM batches ORDER BY created_at DESC")
      .map(summary)
      .filter((b) => (!q || b.name.toLowerCase().includes(q)) && (!status || b.status === status));
  }),

  route("POST", /^\/api\/batches$/, ({ body }) => {
    const name = String(body?.name || "").trim();
    if (!name) throw bad("dê um nome ao lote");
    const input: unknown[] = Array.isArray(body?.lines) ? body.lines : [];
    const lines = input
      .map((l) => (typeof l === "string" ? { text: l } : (l as { text?: string; voiceId?: string; speed?: string })))
      .map((l) => ({ text: String(l?.text || "").trim(), voiceId: l?.voiceId || null, speed: l?.speed || "normal" }))
      .filter((l) => l.text);
    if (!lines.length) throw bad("cole ao menos uma fala");

    const id = uid();
    run(
      "INSERT INTO batches (id, name, project_id, default_voice_id, created_at) VALUES (?,?,?,?,?)",
      id,
      name,
      body?.projectId || null,
      body?.defaultVoiceId || null,
      now(),
    );
    for (const [i, line] of lines.entries()) {
      run(
        "INSERT INTO batch_lines (id, batch_id, line_no, text, voice_id, speed, status) VALUES (?,?,?,?,?,?,'pendente')",
        uid(),
        id,
        i + 1,
        line.text,
        line.voiceId,
        line.speed,
      );
    }
    return summary(get<BatchRow>("SELECT * FROM batches WHERE id = ?", id)!);
  }),

  route("GET", /^\/api\/batches\/(?<id>[\w-]+)$/, ({ params }) => {
    const row = get<BatchRow>("SELECT * FROM batches WHERE id = ?", params.id);
    if (!row) throw missing("lote não encontrado");
    return { ...summary(row), lines: linesOf(row.id) };
  }),

  route("PATCH", /^\/api\/batches\/(?<id>[\w-]+)$/, ({ params, body }) => {
    const row = get<BatchRow>("SELECT * FROM batches WHERE id = ?", params.id);
    if (!row) throw missing("lote não encontrado");
    if (body?.name !== undefined) run("UPDATE batches SET name = ? WHERE id = ?", String(body.name).trim(), row.id);
    if (body?.projectId !== undefined) run("UPDATE batches SET project_id = ? WHERE id = ?", body.projectId || null, row.id);
    if (body?.defaultVoiceId !== undefined) {
      run("UPDATE batches SET default_voice_id = ? WHERE id = ?", body.defaultVoiceId || null, row.id);
    }
    if (body?.applyDefaultVoice) {
      run("UPDATE batch_lines SET voice_id = ? WHERE batch_id = ? AND status != 'concluido'", row.default_voice_id ?? null, row.id);
    }
    return summary(get<BatchRow>("SELECT * FROM batches WHERE id = ?", row.id)!);
  }),

  route("DELETE", /^\/api\/batches\/(?<id>[\w-]+)$/, ({ params }) => {
    const row = get<BatchRow>("SELECT * FROM batches WHERE id = ?", params.id);
    if (!row) throw missing("lote não encontrado");
    for (const line of all<{ audio_id: string | null }>("SELECT audio_id FROM batch_lines WHERE batch_id = ?", row.id)) {
      dropAudio(line.audio_id);
    }
    run("DELETE FROM batch_lines WHERE batch_id = ?", row.id);
    run("DELETE FROM batches WHERE id = ?", row.id);
    return undefined;
  }),

  route("POST", /^\/api\/batches\/(?<id>[\w-]+)\/lines$/, ({ params, body }) => {
    const row = get<BatchRow>("SELECT * FROM batches WHERE id = ?", params.id);
    if (!row) throw missing("lote não encontrado");
    const text = String(body?.text || "").trim();
    if (!text) throw bad("fala vazia");
    const last = get<{ n: number }>("SELECT COALESCE(max(line_no), 0) AS n FROM batch_lines WHERE batch_id = ?", row.id);
    run(
      "INSERT INTO batch_lines (id, batch_id, line_no, text, voice_id, speed, status) VALUES (?,?,?,?,?,?,'pendente')",
      uid(),
      row.id,
      (last?.n ?? 0) + 1,
      text,
      body?.voiceId || null,
      body?.speed || "normal",
    );
    return linesOf(row.id);
  }),

  route("PATCH", /^\/api\/batches\/(?<id>[\w-]+)\/lines\/(?<lineId>[\w-]+)$/, ({ params, body }) => {
    const line = get<LineRow>("SELECT * FROM batch_lines WHERE id = ? AND batch_id = ?", params.lineId, params.id);
    if (!line) throw missing("fala não encontrada");

    let reset = false;
    if (body?.text !== undefined) {
      run("UPDATE batch_lines SET text = ? WHERE id = ?", String(body.text).trim(), line.id);
      reset = true;
    }
    if (body?.voiceId !== undefined) {
      run("UPDATE batch_lines SET voice_id = ? WHERE id = ?", body.voiceId || null, line.id);
      reset = true;
    }
    if (body?.speed !== undefined) {
      run("UPDATE batch_lines SET speed = ? WHERE id = ?", String(body.speed), line.id);
      reset = true;
    }
    if (reset) {
      // o áudio antigo não representa mais essa linha
      dropAudio(line.audio_id);
      run("UPDATE batch_lines SET status = 'pendente', audio_id = NULL, dur_ms = 0, error = '' WHERE id = ?", line.id);
    }
    return linesOf(params.id);
  }),

  route("DELETE", /^\/api\/batches\/(?<id>[\w-]+)\/lines\/(?<lineId>[\w-]+)$/, ({ params }) => {
    const line = get<LineRow>("SELECT * FROM batch_lines WHERE id = ? AND batch_id = ?", params.lineId, params.id);
    if (!line) throw missing("fala não encontrada");
    dropAudio(line.audio_id);
    run("DELETE FROM batch_lines WHERE id = ?", line.id);
    return linesOf(params.id);
  }),

  route("POST", /^\/api\/batches\/(?<id>[\w-]+)\/lines\/reorder$/, ({ params, body }) => {
    const ids: string[] = Array.isArray(body?.ids) ? body.ids : [];
    const current = new Set(linesOf(params.id).map((l) => l.id));
    if (!ids.length || ids.some((id) => !current.has(id)) || ids.length !== current.size) {
      throw bad("lista de reordenação inválida");
    }
    for (const [i, id] of ids.entries()) run("UPDATE batch_lines SET line_no = ? WHERE id = ?", i + 1, id);
    return linesOf(params.id);
  }),

  route("POST", /^\/api\/batches\/(?<id>[\w-]+)\/lines\/(?<lineId>[\w-]+)\/regenerate$/, ({ params }) => {
    const line = get<LineRow>("SELECT * FROM batch_lines WHERE id = ? AND batch_id = ?", params.lineId, params.id);
    if (!line) throw missing("fala não encontrada");
    dropAudio(line.audio_id);
    run("UPDATE batch_lines SET status = 'pendente', audio_id = NULL, error = '', dur_ms = 0 WHERE id = ?", line.id);
    enqueue("line", line.id);
    return linesOf(params.id);
  }),

  route("POST", /^\/api\/batches\/(?<id>[\w-]+)\/generate$/, ({ params }) => {
    const row = get<BatchRow>("SELECT * FROM batches WHERE id = ?", params.id);
    if (!row) throw missing("lote não encontrado");
    const lines = all<LineRow>("SELECT * FROM batch_lines WHERE batch_id = ?", row.id);
    if (!lines.length) throw bad("lote sem falas");
    run("UPDATE batch_lines SET status = 'pendente', error = '' WHERE batch_id = ? AND status = 'falha'", row.id);
    enqueue("batch", row.id);
    return summary(row);
  }),

  route("GET", /^\/api\/batches\/(?<id>[\w-]+)\/zip$/, ({ params, res }) => {
    const row = get<BatchRow>("SELECT * FROM batches WHERE id = ?", params.id);
    if (!row) throw missing("lote não encontrado");
    const lines = linesOf(row.id);

    // streaming: um WAV por vez na memória, sem travar o event loop da fila
    res.writeHead(200, {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="${slug(row.name)}.zip"`,
    });
    const zip = new Zip((err, chunk, final) => {
      if (err) return res.destroy(err);
      res.write(chunk);
      if (final) res.end();
    });
    // shortcut: não espera o 'drain' do res (download local, cliente rápido).
    // Se o zip for servido em rede, aguarde o drain entre um arquivo e outro.
    const add = (name: string, bytes: Uint8Array) => {
      const file = new ZipPassThrough(name);
      zip.add(file);
      file.push(bytes, true);
    };

    for (const line of lines) {
      if (line.status !== "concluido" || !line.audioId) continue;
      const audio = get<{ path: string }>(
        "SELECT v.path FROM audio_versions v WHERE v.audio_id = ? AND v.current = 1",
        line.audioId,
      );
      if (!audio) continue;
      add(`${String(line.lineNo).padStart(3, "0")}-${slug(line.text)}.wav`, new Uint8Array(wavBytesOf(String(audio.path))));
    }

    add(
      "creditos.txt",
      strToU8(
        [
          `Lote: ${row.name}`,
          `Gerado em: ${new Date().toLocaleString("pt-BR")}`,
          "",
          "Este áudio foi criado com o Higgs Audio da Boson AI — https://www.boson.ai/higgs-audio",
          "Pesquisa e uso não comercial; produção exige licença comercial.",
        ].join("\n"),
      ),
    );
    add(
      "lote.json",
      strToU8(
        JSON.stringify(
          {
            name: row.name,
            projectId: row.project_id,
            generatedAt: new Date().toISOString(),
            lines: lines.map((l) => ({ line: l.lineNo, text: l.text, status: l.status, durMs: l.durMs })),
          },
          null,
          2,
        ),
      ),
    );
    zip.end();
  }),
];
