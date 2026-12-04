// Cliente do motor TTS (OpenAI-compatible). Usado pela fila (lote/multi);
// a geração avulsa continua no navegador, para tocar enquanto chega.

import { DEFAULT_MAX_TOKENS, engineBody, type Engine, type Reference } from "../../web/src/engine-body.ts";
import { planChunks } from "../../web/src/split.ts";
import { concat, encodeWav, parseWav, silence } from "./wav.ts";

export const TTS_URL = (process.env.TTS_URL || "http://127.0.0.1:8080").replace(/\/+$/, "");
export const ENGINE = (process.env.TTS_ENGINE || process.env.VITE_TTS_ENGINE || "audiocpp") as Engine;
export const MODEL_ID =
  process.env.TTS_MODEL ||
  process.env.VITE_TTS_MODEL ||
  (ENGINE === "sglang" ? "bosonai/higgs-tts-3-4b" : "higgs-tts");
const SAMPLE_RATE = Number(process.env.TTS_SAMPLE_RATE || 24000);

export type SynthOpts = {
  text: string;
  reference?: Reference | null;
  seed?: number | null;
  temperature?: number;
  topP?: number;
  topK?: number;
  maxTokens?: number;
};

/** Gera um WAV único (sem stream) — é o que a fila precisa para salvar e concatenar. */
async function synthOne(o: SynthOpts): Promise<Buffer> {
  const body = engineBody(
    ENGINE,
    MODEL_ID,
    {
      text: o.text,
      temperature: o.temperature ?? 0.8,
      topP: o.topP ?? 0.8,
      topK: o.topK ?? 30,
      maxTokens: o.maxTokens ?? DEFAULT_MAX_TOKENS,
      seed: o.seed ?? null,
      format: "wav",
      stream: false,
      reference: o.reference ?? null,
    },
    false,
  );

  const res = await fetch(`${TTS_URL}/v1/audio/speech`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "audio/*" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(300_000),
  });

  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 400);
    throw new Error(`motor ${res.status}${detail ? ` — ${detail}` : ""}`);
  }

  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > 11 && bytes.toString("ascii", 0, 4) === "RIFF") return bytes;

  // motor respondeu PCM cru: empacota antes de tocar em disco
  const rate = Number(res.headers.get("x-sample-rate")) || SAMPLE_RATE;
  const usable = bytes.length & ~1;
  const pcm = new Int16Array(usable / 2);
  for (let i = 0; i < pcm.length; i++) pcm[i] = bytes.readInt16LE(i * 2);
  return encodeWav(pcm, rate);
}

/** Divide o texto em trechos (como a UI) e emenda o PCM num WAV único. */
export async function synth(o: SynthOpts): Promise<Buffer> {
  const plan = planChunks(o.text, 600);
  if (plan.length <= 1) return synthOne(o);

  const parts: Int16Array[] = [];
  let rate = 0;
  for (const step of plan) {
    const parsed = parseWav(await synthOne({ ...o, text: step.text }));
    if (!rate) rate = parsed.sampleRate;
    else if (parsed.sampleRate !== rate) throw new Error("motor devolveu sample rates diferentes");
    parts.push(parsed.pcm);
    if (step.pauseAfterMs) parts.push(silence(step.pauseAfterMs, rate));
  }
  return encodeWav(concat(parts), rate);
}

export async function engineHealth(): Promise<{ ok: boolean; detail: string }> {
  try {
    const res = await fetch(`${TTS_URL}/health`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return { ok: false, detail: `HTTP ${res.status}` };
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const detail = [data.backend, data.version].filter(Boolean).join(" · ");
    return { ok: true, detail: detail || "ok" };
  } catch {
    return { ok: false, detail: "sem conexão" };
  }
}
