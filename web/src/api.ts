// Um request só, dois motores com a mesma API OpenAI (/v1/audio/speech):
//  - sglang:    SGLang-Omni (método oficial, CUDA NVIDIA)
//  - audiocpp:  audio.cpp GGUF (CPU / AMD Vulkan / NVIDIA)

export type Engine = "sglang" | "audiocpp";

export const ENGINE: Engine = (import.meta.env.VITE_TTS_ENGINE || "audiocpp") as Engine;
export const MODEL_ID =
  import.meta.env.VITE_TTS_MODEL || (ENGINE === "sglang" ? "bosonai/higgs-tts-3-4b" : "higgs-tts");
export const DEFAULT_SAMPLE_RATE = Number(import.meta.env.VITE_TTS_SAMPLE_RATE || 24000);

export type Reference = { dataUrl: string; text: string };

export type GenRequest = {
  text: string;
  temperature: number;
  topP: number;
  topK: number;
  maxTokens: number;
  seed: number | null;
  format: string;
  stream: boolean;
  reference: Reference | null;
};

type Handler = {
  onPcm?: (chunk: Int16Array, sampleRate: number) => void;
  onStatus?: (msg: string) => void;
};

const body = (r: GenRequest, stream: boolean) => {
  const shared: Record<string, unknown> = {
    input: r.text,
    response_format: stream ? "pcm" : r.format,
  };
  if (stream) shared.stream = true;

  if (ENGINE === "sglang") {
    Object.assign(shared, {
      model: MODEL_ID,
      temperature: r.temperature,
      top_p: r.topP,
      top_k: r.topK,
      max_new_tokens: r.maxTokens,
    });
    if (r.seed !== null) shared.seed = r.seed;
    if (r.reference) {
      shared.references = [{ audio_path: r.reference.dataUrl, text: r.reference.text }];
    }
    return shared;
  }

  Object.assign(shared, {
    model: MODEL_ID,
    options: {
      temperature: r.temperature,
      top_p: r.topP,
      top_k: r.topK,
      max_tokens: r.maxTokens,
      ...(r.seed !== null ? { seed: r.seed } : {}),
    },
  });
  if (stream) shared.stream_format = "audio";
  if (r.reference) {
    shared.voice_ref = { type: "base64", data: r.reference.dataUrl };
    shared.reference_text = r.reference.text;
  }
  return shared;
};

const int16 = (bytes: Uint8Array, into: Int16Array, offset: number) => {
  // WAV 16-bit LE -> Int16Array
  for (let i = 0; i < into.length; i++) {
    const b = offset + i * 2;
    into[i] = (bytes[b] | (bytes[b + 1] << 8)) << 16 >> 16;
  }
  return into;
};

const isRiff = (bytes: Uint8Array) =>
  bytes.length > 11 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46;

/** Extrai o primeiro bloco PCM de um WAV (fallback quando o motor manda WAV no SSE). */
const pcmFromWav = (bytes: Uint8Array): Int16Array | null => {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 12;
  while (p + 8 <= bytes.length) {
    const id = String.fromCharCode(bytes[p], bytes[p + 1], bytes[p + 2], bytes[p + 3]);
    const size = dv.getUint32(p + 4, true);
    if (id === "data") {
      const out = new Int16Array(Math.floor(size / 2));
      return int16(bytes.subarray(p + 8, p + 8 + out.length * 2), out, 0);
    }
    p += 8 + size + (size & 1);
  }
  return null;
};

/**
 * Streams o áudio. Devolve o WAV final (o mesmo áudio já tocado) quando disponível,
 * ou null quando o motor não devolveu bytes decodificáveis.
 */
export async function generate(
  req: GenRequest,
  { onPcm, onStatus }: Handler,
  signal: AbortSignal,
): Promise<Blob | null> {
  const stream = req.stream;
  onStatus?.(stream ? "conectando…" : "gerando…");
  const res = await fetch("/v1/audio/speech", {
    method: "POST",
    headers: { "content-type": "application/json", accept: stream ? "audio/pcm, text/event-stream" : "audio/*" },
    body: JSON.stringify(body(req, stream)),
    signal,
  });

  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 400);
    throw new Error(`${res.status} ${res.statusText}${detail ? ` — ${detail}` : ""}`);
  }

  if (!stream) return res.blob();

  const sampleRate = Number(res.headers.get("x-sample-rate")) || DEFAULT_SAMPLE_RATE;
  const type = (res.headers.get("content-type") || "").toLowerCase();

  // Sem corpo, ou o servidor ignorou o stream e mandou um container pronto.
  if (!res.body || (/wav|mpeg|mp3|ogg|flac|aac/.test(type) && !type.includes("event-stream"))) {
    return res.blob();
  }

  const reader = res.body.getReader();
  const pcmChunks: Int16Array[] = [];

  const push = (pcm: Int16Array) => {
    if (!pcm.length) return;
    pcmChunks.push(pcm);
    onPcm?.(pcm, sampleRate);
  };
  const fromBase64 = (b64: string) => {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (isRiff(bytes)) {
      const pcm = pcmFromWav(bytes);
      if (pcm) push(pcm);
      return;
    }
    push(int16(bytes, new Int16Array(Math.floor(bytes.length / 2)), 0));
  };

  if (type.includes("event-stream")) {
    const decoder = new TextDecoder();
    let buffer = "";
    const feed = (line: string) => {
      if (!line.startsWith("data:")) return;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") return;
      let evt: any;
      try {
        evt = JSON.parse(payload);
      } catch {
        return;
      }
      if (evt.type === "error") throw new Error(evt.error?.message || evt.message || "erro no stream");
      if (evt.error) throw new Error(typeof evt.error === "string" ? evt.error : evt.error.message);
      // SGLang manda {audio:{data}}; audio.cpp manda {audio:"<base64>"}.
      const b64 = typeof evt.audio === "string" ? evt.audio : evt.audio?.data;
      if (b64) fromBase64(b64);
    };

    for await (const chunk of readAll(reader)) {
      buffer += decoder.decode(chunk, { stream: true });
      let cut: number;
      while ((cut = buffer.indexOf("\n")) >= 0) {
        feed(buffer.slice(0, cut).replace(/\r$/, ""));
        buffer = buffer.slice(cut + 1);
      }
    }
    if (buffer.trim()) feed(buffer.trim());
  } else {
    // PCM cru (s16le mono): pode chegar com tamanho ímpar, então carrega o resto.
    let carry: Uint8Array | null = null;
    for await (const chunk of readAll(reader)) {
      let bytes: Uint8Array;
      if (carry) {
        bytes = new Uint8Array(carry.length + chunk.length);
        bytes.set(carry, 0);
        bytes.set(chunk, carry.length);
      } else {
        bytes = chunk;
      }
      const usable = bytes.length - (bytes.length % 2);
      if (usable < bytes.length) {
        carry = bytes.slice(usable);
        bytes = bytes.slice(0, usable);
      } else {
        carry = null;
      }
      if (usable) push(int16(bytes, new Int16Array(usable / 2), 0));
    }
  }

  if (!pcmChunks.length) return null;
  onStatus?.("pronto");
  return encodeWav(pcmChunks, sampleRate);
}

// for-await sobre reader, sem depender de ReadableStream async iterator tipado.
async function* readAll(reader: ReadableStreamDefaultReader<Uint8Array>) {
  while (true) {
    const { value, done } = await reader.read();
    if (done) return;
    if (value) yield value;
  }
}

export function encodeWav(chunks: Int16Array[], sampleRate: number): Blob {
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const buffer = new ArrayBuffer(44 + total * 2);
  const dv = new DataView(buffer);
  const str = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, "RIFF");
  dv.setUint32(4, 36 + total * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true);
  dv.setUint16(22, 1, true);
  dv.setUint32(24, sampleRate, true);
  dv.setUint32(28, sampleRate * 2, true);
  dv.setUint16(32, 2, true);
  dv.setUint16(34, 16, true);
  str(36, "data");
  dv.setUint32(40, total * 2, true);
  let o = 44;
  for (const c of chunks) {
    for (let i = 0; i < c.length; i++, o += 2) dv.setInt16(o, c[i], true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}

export async function health(): Promise<{ ok: boolean; detail: string }> {
  try {
    const res = await fetch("/health", { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return { ok: false, detail: `HTTP ${res.status}` };
    const data = await res.json().catch(() => ({}));
    return { ok: true, detail: [data.backend, data.version].filter(Boolean).join(" · ") || "ok" };
  } catch {
    return { ok: false, detail: "sem conexão" };
  }
}
