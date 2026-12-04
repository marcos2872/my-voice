// Divide texto longo em trechos que caibam no motor sem estourar memória,
// preferindo fim de frase e, na falta dele, espaço.

export const LONG_PAUSE_TAG = "<|prosody:long_pause|>";
export const LONG_PAUSE_MS = 1200;

export type EngineChunk = { text: string; pauseAfterMs: number };

/**
 * O SGLang trava no <|prosody:long_pause|>: depois da tag ele emite silêncio até
 * o teto de tokens. Aqui a tag é removida e o silêncio é inserido de verdade
 * entre os trechos.
 */
export function planChunks(text: string, max = 600): EngineChunk[] {
  const out: EngineChunk[] = [];
  const parts = text.split(LONG_PAUSE_TAG);

  for (const [i, part] of parts.entries()) {
    const chunks = splitText(part, max);
    const pauseAfterMs = i < parts.length - 1 ? LONG_PAUSE_MS : 0;
    if (!chunks.length) {
      // tag no início ou repetida: aplica o silêncio no trecho anterior
      const prev = out[out.length - 1];
      if (prev && pauseAfterMs) prev.pauseAfterMs = pauseAfterMs;
      continue;
    }
    for (const [j, chunk] of chunks.entries()) {
      out.push({ text: chunk, pauseAfterMs: j === chunks.length - 1 ? pauseAfterMs : 0 });
    }
  }

  return out;
}

export function splitText(text: string, max = 600): string[] {
  const clean = text.trim();
  if (clean.length <= max) return clean ? [clean] : [];

  const parts: string[] = [];
  let rest = clean;
  while (rest.length > max) {
    const window = rest.slice(0, max);
    let cut = Math.max(
      window.lastIndexOf(". "),
      window.lastIndexOf("! "),
      window.lastIndexOf("? "),
      window.lastIndexOf("; "),
    );
    if (cut < max * 0.45) cut = window.lastIndexOf(" ");
    if (cut <= 0) cut = max - 1;
    parts.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}
