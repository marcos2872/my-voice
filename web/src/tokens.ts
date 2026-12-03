// Catálogo completo de control tokens do Higgs TTS 3 (PROMPTING.md do modelo).
// Regras: entrega (emoção/estilo/velocidade/tom/expressividade) no início da frase;
// pausas e efeitos exatamente onde acontecem; sfx sempre colado à onomatopeia.

export type Tag = {
  id: string;
  label: string;
  hint?: string;
  onomatopoeia?: string;
};

export const tag = (kind: "emotion" | "style" | "sfx" | "prosody", id: string) => `<|${kind}:${id}|>`;

export const emotions: Tag[] = [
  { id: "elation", label: "Euforia", hint: "alegria intensa" },
  { id: "amusement", label: "Diversão", hint: "riso no tom" },
  { id: "enthusiasm", label: "Entusiasmo", hint: "empolgação" },
  { id: "determination", label: "Determinação", hint: "firmeza" },
  { id: "pride", label: "Orgulho", hint: "confiança" },
  { id: "contentment", label: "Satisfação", hint: "calma plena" },
  { id: "affection", label: "Afeto", hint: "calor humano" },
  { id: "relief", label: "Alívio" },
  { id: "contemplation", label: "Reflexão", hint: "pensativo" },
  { id: "confusion", label: "Confusão" },
  { id: "surprise", label: "Surpresa" },
  { id: "awe", label: "Deslumbramento", hint: "admiração" },
  { id: "longing", label: "Saudade", hint: "anseio" },
  { id: "arousal", label: "Excitação", hint: "desejo elevado" },
  { id: "anger", label: "Raiva" },
  { id: "fear", label: "Medo" },
  { id: "disgust", label: "Nojo" },
  { id: "bitterness", label: "Amargura" },
  { id: "sadness", label: "Tristeza" },
  { id: "shame", label: "Vergonha" },
  { id: "helplessness", label: "Impotência" },
];

export const styles: Tag[] = [
  { id: "singing", label: "Canto" },
  { id: "shouting", label: "Gritando", hint: "voz projetada" },
  { id: "whispering", label: "Sussurro" },
];

export const sfx: Tag[] = [
  { id: "cough", label: "Tosse", onomatopoeia: "Ahem" },
  { id: "laughter", label: "Risada", onomatopoeia: "Haha" },
  { id: "crying", label: "Choro", onomatopoeia: "Boohoo" },
  { id: "screaming", label: "Grito", onomatopoeia: "Ahh" },
  { id: "burping", label: "Arroto", onomatopoeia: "Burp" },
  { id: "humming", label: "Cantarolando", onomatopoeia: "Hmm" },
  { id: "sigh", label: "Suspiro", onomatopoeia: "Uh" },
  { id: "sniff", label: "Fungando", onomatopoeia: "Sff" },
  { id: "sneeze", label: "Espirro", onomatopoeia: "Achoo" },
];

export const prosody: { title: string; items: Tag[] }[] = [
  {
    title: "Velocidade",
    items: [
      { id: "speed_very_slow", label: "Muito devagar", hint: "≈0.65×" },
      { id: "speed_slow", label: "Devagar", hint: "≈0.85×" },
      { id: "speed_fast", label: "Rápido", hint: "≈1.2×" },
      { id: "speed_very_fast", label: "Muito rápido", hint: "≈1.4×" },
    ],
  },
  {
    title: "Tom",
    items: [
      { id: "pitch_low", label: "Grave", hint: "≈−3 semitons" },
      { id: "pitch_high", label: "Agudo", hint: "≈+2.5 semitons" },
    ],
  },
  {
    title: "Expressividade",
    items: [
      { id: "expressive_high", label: "Mais expressivo" },
      { id: "expressive_low", label: "Mais plano" },
    ],
  },
  {
    title: "Pausas",
    items: [
      { id: "pause", label: "Pausa", hint: "400–700 ms" },
      { id: "long_pause", label: "Pausa longa", hint: "700–1500 ms" },
    ],
  },
];

export type Preset = { name: string; text: string };

export const presets: Preset[] = [
  {
    name: "Diversão + risada",
    text: "<|emotion:amusement|><|prosody:expressive_high|>Espera, espera, isso foi hilário. <|sfx:laughter|>Hehe, não, sério, eu não estava pronto pra isso.",
  },
  {
    name: "Raiva + grito",
    text: "<|emotion:anger|><|style:shouting|>Não, isso não está certo! Não podemos entregar algo que soa quebrado, atrasado e artificial.",
  },
  {
    name: "Tristeza + choro",
    text: "<|emotion:sadness|><|sfx:crying|>Eu... desculpa. <|sfx:sniff|>Sff, a gente tentou de verdade. Depois de todas aquelas noites em claro, eu achei que tudo tinha falhado.",
  },
  {
    name: "Confusão + hum",
    text: "<|emotion:confusion|><|sfx:humming|>Hmm... espera. <|sfx:sigh|>Uh, não tenho certeza se entendi. Você quer que a voz fale mais rápido, ou que o sistema responda antes?",
  },
  {
    name: "Surpresa + grito",
    text: "<|emotion:surprise|><|prosody:pitch_high|><|sfx:screaming|>Ah! Espera, eu quase esqueci! O Higgs fala mais de cem idiomas.",
  },
  {
    name: "Sussurro",
    text: "<|style:whispering|><|prosody:speed_slow|>Chega mais perto, eu tenho um segredo pra te contar.",
  },
  {
    name: "Narração calma",
    text: "<|emotion:contentment|><|prosody:expressive_low|>O trilho seguia pela encosta até desaparecer entre as árvores. Nada se mexia, <|prosody:pause|> e o silêncio parecia inteiro.",
  },
  {
    name: "Pergunta pensativa",
    text: "<|emotion:contemplation|><|prosody:speed_slow|>Mas se a voz muda no meio da frase, <|prosody:pause|> quem decide onde a emoção começa?",
  },
];
