// Geração no navegador: sem playback ao vivo — junta os trechos (~600 chars)
// e devolve um WAV único para tocar só depois de pronto.

import { DEFAULT_MAX_TOKENS, DEFAULT_SAMPLE_RATE, generate, type GenRequest } from "./api";
import { encodeWav, pcmFromWav, sampleRateOf } from "./wav";
import { prefixFor, type Delivery } from "./delivery";
import { planChunks } from "./split";
import { voiceReference } from "./store";

export type GenInput = {
  text: string;
  voiceId?: string | null;
  voiceText?: string;
  delivery?: Partial<Delivery>;
  gapMs?: number;
  seed?: number | null;
  temperature?: number;
  topP?: number;
  topK?: number;
  maxTokens?: number;
  onStatus?: (msg: string) => void;
  signal?: AbortSignal;
};

export type GenResult = { wav: Blob; ms: number; chunks: number };

export async function synthesize(o: GenInput): Promise<GenResult> {
  const text = prefixFor(o.delivery ?? {}) + o.text.trim();
  if (!text.trim()) throw new Error("escreva a fala antes de gerar");

  const reference = o.voiceId ? await voiceReference(o.voiceId, o.voiceText ?? "") : null;
  const plan = planChunks(text);
  const parts: Int16Array[] = [];
  let rate = 0;

  const base = {
    temperature: o.temperature ?? 0.8,
    topP: o.topP ?? 0.8,
    topK: o.topK ?? 30,
    maxTokens: o.maxTokens ?? DEFAULT_MAX_TOKENS,
    seed: o.seed ?? null,
    reference,
  } satisfies Omit<GenRequest, "text" | "format" | "stream">;

  for (const [i, step] of plan.entries()) {
    o.onStatus?.(plan.length > 1 ? `trecho ${i + 1}/${plan.length}…` : "gerando…");
    const wav = await generate(
      { ...base, text: step.text, format: "wav", stream: false },
      {},
      o.signal ?? new AbortController().signal,
    );
    if (!wav) throw new Error("o motor não devolveu áudio");

    const bytes = new Uint8Array(await wav.arrayBuffer());
    const pcm = pcmFromWav(bytes);
    if (!pcm) throw new Error("WAV do motor sem bloco de dados");
    const chunkRate = sampleRateOf(bytes) || DEFAULT_SAMPLE_RATE;
    if (!rate) rate = chunkRate;
    if (chunkRate !== rate) throw new Error("motor devolveu sample rates diferentes");

    parts.push(pcm);
    // long_pause vira silêncio real; nos demais trechos usa a pausa escolhida
    const pauseMs = i < plan.length - 1 ? step.pauseAfterMs || o.gapMs || 0 : 0;
    if (pauseMs) parts.push(new Int16Array(Math.round((pauseMs / 1000) * chunkRate)));
  }

  const samples = parts.reduce((n, p) => n + p.length, 0);
  const wav = encodeWav(parts, rate || DEFAULT_SAMPLE_RATE);
  return { wav, ms: Math.round((samples / (rate || DEFAULT_SAMPLE_RATE)) * 1000), chunks: plan.length };
}

/** prévia de uma fala (multi-falante) sem persistir nada */
export async function previewUrl(o: GenInput): Promise<string> {
  const { wav } = await synthesize(o);
  return URL.createObjectURL(wav);
}
