// Roteiro multi-falante: cada linha começa com [s1]/[s2]; linha sem marcador
// continua a fala anterior (mesma regra da UI).

export type Plate = { slot: string; text: string; pauseMs: number | null };

const MARK = /^\[(s\d+)\]\s*(.*)$/i;

export function parseScript(text: string): Plate[] {
  const out: Plate[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = MARK.exec(line);
    if (m) {
      out.push({ slot: m[1].toLowerCase(), text: m[2].trim(), pauseMs: null });
      continue;
    }
    if (line.startsWith("[")) throw new Error(`marcador inválido: "${line.slice(0, 24)}" (use [s1], [s2]…)`);
    const last = out[out.length - 1];
    if (last) last.text = `${last.text} ${line}`.trim();
    else out.push({ slot: "", text: line, pauseMs: null });
  }
  return out;
}

export const slotsIn = (plates: Plate[]) => [...new Set(plates.map((p) => p.slot))];
