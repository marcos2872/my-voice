// Baixa os pesos GGUF do motor audio.cpp para /models (ou MODELS_DIR).
// Idempotente e com retomada: se existir "<arquivo>.part", continua de onde parou.
// Sem dependências: usa fetch + streams do Node 18+.
//
//   MODEL_REPO=audio-cpp/audio.cpp-gguf \
//   MODEL_FILE=Higgs-Audio-v3-TTS-4B-GGUF/higgs-audio-v3-tts-4b-q8_0.gguf \
//   MODELS_DIR=./models node engines/audiocpp/fetch-model.mjs
//
// Variáveis: MODEL_REPO, MODEL_FILE, MODELS_DIR, HF_TOKEN (repo gated), FORCE=1.

import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync, truncateSync } from "node:fs";
import { dirname, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { Readable, Transform } from "node:stream";

const REPO = process.env.MODEL_REPO || "audio-cpp/audio.cpp-gguf";
const FILE = process.env.MODEL_FILE || "Higgs-Audio-v3-TTS-4B-GGUF/higgs-audio-v3-tts-4b-q8_0.gguf";
const ROOT = process.env.MODELS_DIR || "/models";
const TOKEN = process.env.HF_TOKEN || "";

const dest = join(ROOT, FILE);
const part = `${dest}.part`;
const url = `https://huggingface.co/${REPO}/resolve/main/${FILE}`;
const auth = TOKEN ? { authorization: `Bearer ${TOKEN}` } : {};

const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
const log = (...args) => console.log("[pesos]", ...args);

async function main() {
  if (process.env.FORCE === "1") {
    log("FORCE=1: apagando o que existir");
    rmSync(dest, { force: true });
    rmSync(part, { force: true });
  }

  mkdirSync(dirname(dest), { recursive: true });

  // 1) descobre o tamanho remoto sem baixar o arquivo (Range de 1 byte)
  const probe = await fetch(url, { headers: { ...auth, range: "bytes=0-0" }, redirect: "follow" });
  if (!probe.ok) throw httpError(probe.status);
  const total = remoteSize(probe);

  // 2) tamanho remoto desconhecido + arquivo no lugar: não dá para saber se está completo
  if (!total && existsSync(dest)) {
    throw new Error(
      `não consegui descobrir o tamanho remoto de ${FILE} e já existe ${mb(statSync(dest).size)} em ${ROOT} — ` +
        "rode de novo com FORCE=1 para baixar do zero",
    );
  }

  // 3) já existe e está do tamanho certo? nada a fazer. tamanho errado vira retomada.
  if (total && existsSync(dest) && statSync(dest).size === total) {
    log(`${FILE} já está em ${ROOT} (${mb(statSync(dest).size)}), nada a fazer`);
    return;
  }
  if (existsSync(dest)) {
    log(`arquivo no lugar tem ${mb(statSync(dest).size)} de ${mb(total)} — vou corrigir`);
    if (!existsSync(part)) renameSync(dest, part);
    else rmSync(dest, { force: true });
  }

  let have = existsSync(part) ? statSync(part).size : 0;
  if (total && have > total) {
    log(`retomada maior que o original (${mb(have)} > ${mb(total)}), começando do zero`);
    truncateSync(part, 0);
    have = 0;
  }

  if (total && have >= total) {
    renameSync(part, dest);
    log(`download anterior estava completo (${mb(total)}), arquivo no lugar`);
    return;
  }
  log(`${REPO}/${FILE} · ${total ? mb(total) : "tamanho desconhecido"}${have ? ` · retomando de ${mb(have)}` : ""}`);

  // 4) baixa (ou continua) a partir do byte já gravado
  const res = await fetch(url, {
    headers: { ...auth, ...(have ? { range: `bytes=${have}-` } : {}) },
    redirect: "follow",
  });
  if (!res.ok || !res.body) throw httpError(res.status);

  // servidor ignorou o Range: começa do zero
  const append = have > 0 && res.status === 206;
  if (have > 0 && !append) log("o servidor não aceitou retomada; baixando do início");

  const started = Date.now();
  const base = append ? have : 0;
  let done = base;
  let lastLog = 0;
  const progress = new Transform({
    transform(chunk, _enc, next) {
      done += chunk.length;
      const now = Date.now();
      if (now - lastLog > 5000) {
        lastLog = now;
        const seconds = Math.max(1, (now - started) / 1000);
        const perSec = ((done - base) / 1024 / 1024 / seconds).toFixed(1);
        log(`${mb(done)}${total ? ` / ${mb(total)} (${((done / total) * 100).toFixed(1)}%)` : ""} · ${perSec} MiB/s`);
      }
      next(null, chunk);
    },
  });

  await pipeline(Readable.fromWeb(res.body), progress, createWriteStream(part, { flags: append ? "a" : "w" }));

  const size = statSync(part).size;
  if (total && size !== total) {
    throw new Error(`download incompleto: ${mb(size)} de ${mb(total)} — rode de novo para retomar`);
  }
  renameSync(part, dest);
  log(`pronto: ${dest} (${mb(size)})`);
}

function remoteSize(res) {
  const range = res.headers.get("content-range"); // "bytes 0-0/5095359136"
  const fromRange = range ? Number(range.split("/")[1]) : 0;
  if (Number.isFinite(fromRange) && fromRange > 0) return fromRange;
  if (res.status === 200) return Number(res.headers.get("content-length")) || 0;
  return 0;
}

function httpError(status) {
  if (status === 401 || status === 403) {
    return new Error(`sem permissão (HTTP ${status}) — se o repo for gated, defina HF_TOKEN`);
  }
  if (status === 404) return new Error(`não encontrei ${REPO}/${FILE} (HTTP 404) — confira MODEL_REPO e MODEL_FILE`);
  return new Error(`falha ao baixar (HTTP ${status})`);
}

main().catch((e) => {
  console.error(`[pesos] ${e.message}`);
  process.exit(1);
});
