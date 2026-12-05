// Smoke do backend: sobe o motor falso + a API num diretório temporário e
// exercita voz, áudio/versões, lote com ZIP, multi-falante e MP3.
// node scripts/smoke.mjs

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, readdirSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const freePort = () =>
  new Promise((resolve) => {
    const srv = createServer();
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });

const API_PORT = await freePort();
const MOCK_PORT = await freePort();
const BASE = `http://127.0.0.1:${API_PORT}/api`;
const DATA = mkdtempSync(join(tmpdir(), "my-voice-smoke-"));

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function json(path, init) {
  const res = await fetch(BASE + path, init);
  const text = await res.text();
  if (!res.ok) throw new Error(`${init?.method ?? "GET"} ${path} → ${res.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

const post = (path, body) => json(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const patch = (path, body) => json(path, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

async function until(label, fn, timeout = 90_000) {
  const start = Date.now();
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() - start > timeout) throw new Error(`${label}: timeout`);
    await wait(400);
  }
}

async function wavFromMock(text) {
  const res = await fetch(`http://127.0.0.1:${MOCK_PORT}/v1/audio/speech`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ input: text, response_format: "wav" }),
  });
  assert.equal(res.status, 200, "mock responde wav");
  return Buffer.from(await res.arrayBuffer());
}

const dataUrl = (buf) => `data:audio/wav;base64,${buf.toString("base64")}`;

const children = [];
function start(args, env, label) {
  const child = spawn(process.execPath, args, {
    env: { ...process.env, ...env },
    stdio: ["ignore", "ignore", "inherit"],
  });
  child.on("exit", (code) => {
    if (code && code !== 0) console.error(`[smoke] ${label} saiu com código ${code}`);
  });
  children.push(child);
  return child;
}

function cleanup() {
  for (const child of children) child.kill("SIGKILL");
  rmSync(DATA, { recursive: true, force: true });
}

try {
  start(["../web/scripts/mock-tts.mjs"], { PORT: String(MOCK_PORT) }, "mock");
  start(["src/main.ts"], { PORT: String(API_PORT), DATA_DIR: DATA, TTS_URL: `http://127.0.0.1:${MOCK_PORT}` }, "api");

  const health = await until("health", async () => {
    try {
      const h = await json("/health");
      return h.engine.ok ? h : null;
    } catch {
      return null;
    }
  });
  assert.equal(health.ok, true);
  assert.equal(health.engine.id, "audiocpp");

  // ---- voz clonada -------------------------------------------------------
  const sample = await wavFromMock("Amostra de referência para clonar a voz.");
  const voice = await post("/voices", {
    name: "Smoke",
    description: "voz do teste",
    lang: "pt-BR",
    ref: dataUrl(sample),
    text: "Amostra de referência para clonar a voz.",
  });
  assert.ok(voice.id);
  assert.equal(voice.name, "Smoke");
  assert.ok(voice.refMs > 0, "duração da amostra medida");

  const voices = await json("/voices");
  assert.equal(voices.length, 1);
  assert.equal(voices[0].hasRef, 1);

  const copy = await post(`/voices/${voice.id}/duplicate`, {});
  assert.match(copy.name, /cópia/);
  await json(`/voices/${copy.id}`, { method: "DELETE" });

  // ---- áudio gerado + versão de ajuste -----------------------------------
  const audio = await post("/audios", {
    kind: "simples",
    text: "Primeira geração do smoke.",
    voiceId: voice.id,
    wav: dataUrl(await wavFromMock("Primeira geração do smoke.")),
    meta: { style: "dramatico" },
    params: { speed: "normal" },
  });
  assert.ok(audio.id);
  assert.ok(audio.durMs > 0);

  const ajuste = await post(`/audios/${audio.id}/versions`, {
    kind: "ajuste",
    wav: dataUrl(await wavFromMock("Segunda versão do smoke.")),
    params: { speed: "devagar" },
  });
  assert.ok(ajuste.id);

  const detail = await json(`/audios/${audio.id}`);
  assert.equal(detail.versions.length, 2);
  assert.equal(detail.versions.filter((v) => v.current).length, 1, "uma versão atual");
  assert.equal(detail.meta.style, "dramatico");
  assert.ok(detail.meta.voiceName, "nome da voz congelado no metadado");

  const wavRes = await fetch(`${BASE}/audios/${audio.id}/wav`);
  assert.equal(wavRes.headers.get("content-type"), "audio/wav");
  assert.ok(Buffer.from(await wavRes.arrayBuffer()).subarray(0, 4).toString() === "RIFF");

  const mp3 = Buffer.from(await (await fetch(`${BASE}/audios/${audio.id}/mp3`)).arrayBuffer());
  assert.equal(mp3[0], 0xff, "mp3 com frame sync");
  assert.ok(mp3.length > 1000);

  // ---- lote ---------------------------------------------------------------
  const batch = await post("/batches", {
    name: "Smoke lote",
    defaultVoiceId: voice.id,
    lines: [
      "Chame um adulto para ajudar!",
      "Cachorro",
      "Papagaio",
      "Texto longo ".repeat(30) + "<|prosody:long_pause|>" + "Fim do texto longo ".repeat(30),
    ],
  });
  assert.equal(batch.total, 4);
  assert.equal(batch.status, "rascunho");

  await post(`/batches/${batch.id}/generate`, {});
  const done = await until("lote concluído", async () => {
    const b = await json(`/batches/${batch.id}`);
    return b.status === "concluido" ? b : null;
  });
  assert.equal(done.done, 4);
  assert.ok(done.lines.every((l) => l.audioId && l.durMs > 0), "cada fala virou um áudio");

  const zip = Buffer.from(await (await fetch(`${BASE}/batches/${batch.id}/zip`)).arrayBuffer());
  assert.equal(zip.subarray(0, 2).toString(), "PK", "zip válido");
  assert.ok(zip.includes(Buffer.from("creditos.txt")), "zip com créditos");

  const lineId = done.lines[0].id;
  await post(`/batches/${batch.id}/lines/${lineId}/regenerate`, {});
  await until("regeração da fala", async () => {
    const b = await json(`/batches/${batch.id}`);
    const line = b.lines.find((l) => l.id === lineId);
    return line.status === "concluido" && b.status === "concluido" ? b : null;
  });

  // ---- multi-falante ------------------------------------------------------
  const script = await post("/scripts", {
    name: "Smoke diálogo",
    defaultPauseMs: 200,
    text: "[s1] Bom dia a todos.\n[s2] Vamos falar do estúdio de voz local.\n[s1] E explicar a geração.\nlinha sem marcador continua a fala anterior.",
  });
  assert.equal(script.lines.length, 3);
  assert.match(script.lines[2].text, /continua a fala anterior/);
  assert.equal(script.pendings.length, 3, "todas as falas ainda sem voz");

  await patch(`/scripts/${script.id}`, {
    slots: { s1: { voiceId: voice.id, displayName: "Bento" }, s2: { voiceId: voice.id, displayName: "Marcela" } },
  });
  await post(`/scripts/${script.id}/generate`, {});
  const generated = await until("multi gerado", async () => {
    const s = await json(`/scripts/${script.id}`);
    return s.audioId ? s : null;
  });

  const multi = await json(`/audios/${generated.audioId}`);
  assert.equal(multi.kind, "multi");
  assert.equal(multi.versions.length, 1);
  assert.equal(multi.meta.slots.s1.name, "Bento");
  assert.ok(multi.durMs > 0);

  // ---- acervo / projetos / prefs -----------------------------------------
  const all = await json("/audios?limit=50");
  assert.ok(all.length >= 5, `acervo com os áudios gerados (${all.length})`);

  const project = await post("/projects", { name: "Smoke projeto" });
  await patch(`/audios/${audio.id}`, { projectId: project.id });
  const projects = await json("/projects");
  assert.equal(projects[0].audios, 1);

  const prefs = await json("/prefs", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ historyLimit: 500 }) });
  assert.equal(prefs.historyLimit, 500);

  // voz usada por todos os fluxos
  const after = await json(`/voices/${voice.id}`);
  assert.ok(after.uses >= 5, `contador de usos (${after.uses})`);

  const removed = await fetch(`${BASE}/audios/${audio.id}`, { method: "DELETE" });
  assert.equal(removed.status, 204);
  assert.equal(existsSync(join(DATA, "audios", audio.id)), false, "pasta do áudio apagada");
  assert.equal(
    readdirSync(join(DATA, "audios")).some((f) => f.startsWith(audio.id)),
    false,
    "MP3 em cache foi junto",
  );

  // ---- retenção também na geração avulsa (POST /audios) -------------------
  await json("/prefs", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ historyLimit: 10 }) });
  const made = [];
  for (let i = 0; i < 11; i++) {
    made.push(await post("/audios", { kind: "simples", text: `podado ${i}`, wav: dataUrl(await wavFromMock(`podado ${i}`)) }));
  }
  const kept = await json("/audios?limit=100");
  assert.equal(kept.length, 10, `acervo preso ao historyLimit (${kept.length})`);
  assert.ok(!kept.some((a) => a.id === made[0].id), "o mais antigo foi podado");
  assert.equal(existsSync(join(DATA, "audios", made[0].id)), false, "arquivo do áudio podado apagado");

  console.log(`smoke ok: ${all.length} áudios, zip ${zip.length} bytes, mp3 ${mp3.length} bytes, multi ${multi.durMs}ms`);
} finally {
  cleanup();
}
