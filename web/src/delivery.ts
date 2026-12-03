// Tom / estilo / velocidade → control tokens do modelo (tokens.ts).
// O server importa este arquivo para o lote usar exatamente o mesmo prefixo.

export type Option = { id: string; label: string; tags: string[] };

export const styles: Option[] = [
  { id: "neutro", label: "Neutro", tags: [] },
  { id: "dramatico", label: "Dramático", tags: ["<|emotion:determination|>", "<|prosody:expressive_high|>"] },
  { id: "serio", label: "Sério", tags: ["<|emotion:pride|>", "<|prosody:expressive_low|>"] },
  { id: "sussurrado", label: "Sussurrado", tags: ["<|style:whispering|>"] },
  { id: "alegre", label: "Alegre", tags: ["<|emotion:enthusiasm|>"] },
  { id: "triste", label: "Triste", tags: ["<|emotion:sadness|>"] },
  { id: "tenso", label: "Tenso", tags: ["<|emotion:fear|>", "<|prosody:expressive_high|>"] },
];

export const tones: Option[] = [
  { id: "normal", label: "Normal", tags: [] },
  { id: "grave", label: "Grave", tags: ["<|prosody:pitch_low|>"] },
  { id: "agudo", label: "Agudo", tags: ["<|prosody:pitch_high|>"] },
];

export const speeds: Option[] = [
  { id: "normal", label: "1.00×", tags: [] },
  { id: "devagar", label: "0.85×", tags: ["<|prosody:speed_slow|>"] },
  { id: "muito-devagar", label: "0.65×", tags: ["<|prosody:speed_very_slow|>"] },
  { id: "rapido", label: "1.20×", tags: ["<|prosody:speed_fast|>"] },
  { id: "muito-rapido", label: "1.40×", tags: ["<|prosody:speed_very_fast|>"] },
];

/** silêncio inserido entre trechos quando o texto é dividido (o modelo não tem "gap" próprio) */
export const gaps = [
  { id: "0", label: "Sem pausa extra", ms: 0 },
  { id: "400", label: "400 ms", ms: 400 },
  { id: "900", label: "900 ms", ms: 900 },
];

export const pick = (list: Option[], id: string | undefined) =>
  list.find((o) => o.id === id) ?? list[0];

export type Delivery = { style: string; tone: string; speed: string };

export const prefixFor = (d: Partial<Delivery>) =>
  [...pick(styles, d.style).tags, ...pick(tones, d.tone).tags, ...pick(speeds, d.speed).tags].join("");

export const prefixForSpeed = (speed: string) => pick(speeds, speed).tags.join("");
