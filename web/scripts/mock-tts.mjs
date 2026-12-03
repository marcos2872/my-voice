// Motor falso para desenvolver a UI sem GPU. Fala a mesma API dos dois motores:
//   POST /v1/audio/speech   (wav, pcm cru ou sse)
//   GET  /health
// Uso: node scripts/mock-tts.mjs
import { createServer } from "node:http";

const SR = 24000;
const PORT = Number(process.env.PORT || 8080);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const plain = (s) => s.replace(/<\|[^|]+\|>/g, "").replace(/\s+/g, " ").trim();

function synthesize(text) {
  const words = plain(text).split(" ").filter(Boolean).slice(0, 80);
  const total = Math.min(10, Math.max(0.6, words.length * 0.24));
  const out = new Int16Array(Math.round(total * SR));
  const f0 = 150; // voz de referência do mock
  let p = 0;
  for (const [i, word] of words.entries()) {
    const len = Math.min(out.length - p, Math.round(Math.max(0.12, word.length * 0.055) * SR));
    if (len <= 0) break;
    const base = f0 * (0.92 + ((i * 37) % 13) / 60);
    for (let n = 0; n < len; n++) {
      const env = Math.min(1, n / (SR * 0.02)) * Math.min(1, (len - n) / (SR * 0.03));
      const vib = 1 + 0.02 * Math.sin((2 * Math.PI * 5 * n) / SR);
      const s =
        Math.sin((2 * Math.PI * base * vib * n) / SR) * 0.6 +
        Math.sin((2 * Math.PI * base * 2 * vib * n) / SR) * 0.2 +
        Math.sin((2 * Math.PI * base * 3 * vib * n) / SR) * 0.08;
      out[p + n] = Math.max(-32768, Math.min(32767, Math.round(s * env * 12000)));
    }
    p += len + Math.round(SR * 0.045);
  }
  return out.slice(0, Math.max(p, 1));
}

const wav = (pcm) => {
  const buf = Buffer.alloc(44 + pcm.length * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + pcm.length * 2, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(pcm.length * 2, 40);
  Buffer.from(pcm.buffer, pcm.byteOffset, pcm.length * 2).copy(buf, 44);
  return buf;
};

const json = (res, code, data) => {
  res.writeHead(code, { "content-type": "application/json", "access-control-allow-origin": "*" });
  res.end(JSON.stringify(data));
};

const server = createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET,POST,OPTIONS",
      "access-control-allow-headers": "content-type,accept",
    });
    return res.end();
  }

  if (req.url?.startsWith("/health")) {
    return json(res, 200, { status: "ok", backend: "mock", models: 1 });
  }

  if (!req.url?.startsWith("/v1/audio/speech") || req.method !== "POST") {
    return json(res, 404, { message: "rota não existe no mock" });
  }

  let raw = "";
  for await (const chunk of req) raw += chunk;
  let body = {};
  try {
    body = JSON.parse(raw || "{}");
  } catch {
    return json(res, 400, { message: "json inválido" });
  }
  if (!body.input) return json(res, 400, { message: "campo input é obrigatório" });

  console.log(
    `[mock] model=${body.model ?? "(default)"} stream=${Boolean(body.stream || body.stream_format)} ref=${Boolean(body.voice_ref || body.references)} chars=${body.input.length}`,
  );
  const pcm = synthesize(body.input);
  const streaming = Boolean(body.stream || body.stream_format);
  const sse = process.env.MOCK_SSE === "1" || body.stream_format === "sse";

  if (!streaming) {
    const data = wav(pcm);
    res.writeHead(200, {
      "content-type": "audio/wav",
      "content-length": data.length,
      "access-control-allow-origin": "*",
    });
    return res.end(data);
  }

  res.writeHead(200, {
    "content-type": sse ? "text/event-stream" : "audio/pcm",
    "cache-control": "no-cache",
    "x-sample-rate": String(SR),
    "x-channels": "1",
    "x-sample-format": "s16le",
    "access-control-allow-origin": "*",
  });

  const step = Math.round(SR * 0.04); // 40 ms
  for (let i = 0; i < pcm.length; i += step) {
    const slice = pcm.subarray(i, i + step);
    if (sse) {
      res.write(`data: ${JSON.stringify({ type: "speech.audio.delta", audio: Buffer.from(slice.buffer, slice.byteOffset, slice.byteLength).toString("base64") })}\n\n`);
    } else {
      res.write(Buffer.from(slice.buffer, slice.byteOffset, slice.byteLength));
    }
    await sleep(12); // ~3x mais rápido que tempo real
  }
  if (sse) {
    res.write(`data: ${JSON.stringify({ type: "speech.audio.done", timing: {} })}\n\n`);
    res.write("data: [DONE]\n\n");
  }
  res.end();
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`[mock] higgs falso em http://0.0.0.0:${PORT} (${SR} Hz, ${PORT === 8080 ? "api openai" : ""})`);
});
