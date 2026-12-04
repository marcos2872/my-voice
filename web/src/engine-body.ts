// Payload do motor OpenAI-compatible. Vive no web/src porque o navegador é o
// principal consumidor, mas o server importa o mesmo arquivo (sem DOM/env):
// assim as duas rotas de geração nunca divergem no formato do request.

export type Engine = "sglang" | "audiocpp";

export type Reference = { dataUrl: string; text: string };

// padrão seguro: 600 chars ~ 1.000 tokens de áudio; 32k levava o motor ao limite
export const DEFAULT_MAX_TOKENS = 4096;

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

export function engineBody(
  engine: Engine,
  modelId: string,
  r: GenRequest,
  stream: boolean,
): Record<string, unknown> {
  const shared: Record<string, unknown> = {
    input: r.text,
    response_format: stream ? "pcm" : r.format,
  };
  if (stream) shared.stream = true;

  if (engine === "sglang") {
    Object.assign(shared, {
      model: modelId,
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
    model: modelId,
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
}
