// Gerar: texto + voz + entrega (estilo/tom/velocidade) + parâmetros do modelo.

import { api, blobToDataUrl } from "../store";
import { setTitle } from "../layout";
import { synthesize } from "../gen";
import { DEFAULT_MAX_TOKENS } from "../engine-body";
import { gaps, speeds, styles, tones } from "../delivery";
import { emotions, presets, prosody, sfx, tag, type Tag } from "../tokens";
import { play, playUrl } from "../player";
import { btn, field, fmtDur, h, plain, toast } from "../ui";
import { selectOptions, voicePairs, projectPairs } from "./shared";

let voiceId = "";
let projectId = "";
let style = "neutro";
let tone = "normal";
let speed = "normal";
let gap = "0";
let lang = "pt-BR";
let seed: number | null = null;
let temperature = 0.8;
let topP = 0.8;
let topK = 30;
let maxTokens = DEFAULT_MAX_TOKENS;

export async function render(view: HTMLElement, _params: Record<string, string>, query: URLSearchParams) {
  setTitle("");
  const [voices, projects] = await Promise.all([api.voices.list(), api.projects.list()]);

  // "reutilizar como base": traz texto, voz e ajustes de um áudio do acervo
  const reuseId = query.get("reuse");
  const base = reuseId ? await api.audios.get(reuseId).catch(() => null) : null;
  if (base) {
    voiceId = base.voiceId ?? "";
    projectId = base.projectId ?? "";
    const p = (base.versions.find((v) => v.current)?.params ?? {}) as Record<string, unknown>;
    style = String(base.meta.style ?? p.style ?? style);
    tone = String(base.meta.tone ?? p.tone ?? tone);
    speed = String(base.meta.speed ?? p.speed ?? speed);
    if (typeof p.temperature === "number") temperature = p.temperature;
    if (typeof p.topK === "number") topK = p.topK;
    if (typeof p.maxTokens === "number") maxTokens = p.maxTokens;
    if (typeof p.topP === "number") topP = p.topP;
  }

  const text = h("textarea", {
    class: "editor",
    spellcheck: false,
    maxlength: 4000,
    value: base?.text ?? "",
    placeholder: "<|emotion:enthusiasm|>Digite a fala aqui. As tags de entrega vão no início; pausas e efeitos, no meio.",
  });
  const counter = h("span", { class: "hint", text: "0 caracteres" });
  const status = h("span", { class: "muted", text: "" });
  const result = h("div", { class: "result" });
  const generateBtn = btn("Gerar áudio", () => void run(), { class: "primary wide" });

  const voiceSel = selectOptions(voicePairs(voices), voiceId, (v) => {
    voiceId = v;
  });
  const projectSel = selectOptions(projectPairs(projects), projectId, (v) => {
    projectId = v;
  });
  const langSel = selectOptions(
    [
      ["pt-BR", "Português (Brasil)"],
      ["en-US", "Inglês (EUA)"],
      ["es-ES", "Espanhol"],
      ["fr-FR", "Francês"],
      ["it-IT", "Italiano"],
      ["de-DE", "Alemão"],
      ["ja-JP", "Japonês"],
    ],
    lang,
    (v) => {
      lang = v;
    },
  );
  const styleSel = selectOptions(styles.map((s) => [s.id, s.label]), style, (v) => {
    style = v;
  });
  const toneSel = selectOptions(tones.map((t) => [t.id, t.label]), tone, (v) => {
    tone = v;
  });
  const speedSel = selectOptions(speeds.map((s) => [s.id, s.label]), speed, (v) => {
    speed = v;
  });
  const gapSel = selectOptions(gaps.map((g) => [g.id, g.label]), gap, (v) => {
    gap = v;
  });

  const syncCount = () => {
    const n = text.value.length;
    counter.textContent = `${n} caracteres${n > 600 ? " · vai em trechos" : ""}`;
    counter.classList.toggle("warn", n > 1200);
  };
  text.addEventListener("input", syncCount);

  const insert = (snippet: string) => {
    const start = text.selectionStart ?? text.value.length;
    const end = text.selectionEnd ?? start;
    text.value = text.value.slice(0, start) + snippet + text.value.slice(end);
    const pos = start + snippet.length;
    text.focus();
    text.setSelectionRange(pos, pos);
    syncCount();
  };

  const chip = (item: Tag, kind: "emotion" | "style" | "sfx" | "prosody") =>
    btn(item.onomatopoeia ? `${item.label} · ${item.onomatopoeia}` : item.label, () => {
      const snippet =
        kind === "sfx" ? `${tag("sfx", item.id)}${item.onomatopoeia} ` : `${tag(kind, item.id)}`;
      insert(snippet);
    }, { class: kind === "sfx" ? "chip sfx" : "chip", title: tag(kind, item.id) + (item.hint ? ` — ${item.hint}` : "") });

  const chips = h(
    "div",
    { class: "chips" },
    ...emotions.map((e) => chip(e, "emotion")),
    ...styles.map((s) => chip(s, "style")),
    ...sfx.map((s) => chip(s, "sfx")),
    ...prosody.flatMap((group) => group.items.map((i) => chip(i, "prosody"))),
  );

  const presetsRow = h(
    "div",
    { class: "chips" },
    ...presets.map((p) =>
      btn(p.name, () => {
        text.value = p.text;
        syncCount();
        text.focus();
      }, { class: "chip" }),
    ),
  );

  const adv = h(
    "details",
    { class: "card inner" },
    h("summary", { text: "Parâmetros do modelo" }),
    range("temperatura", 0, 1.5, 0.05, temperature, (v) => { temperature = v; }),
    range("top_p", 0.1, 1, 0.05, topP, (v) => { topP = v; }),
    numberField("top_k", 1, 200, 1, topK, (v) => { topK = v; }),
    numberField("max tokens", 128, 32000, 64, maxTokens, (v) => { maxTokens = v; }),
    h(
      "div",
      { class: "field" },
      h("span", { class: "label", text: "seed" }),
      h(
        "div",
        { class: "row" },
        h("input", {
          type: "number",
          placeholder: "aleatório",
          "aria-label": "seed",
          value: seed === null ? "" : String(seed),
          oninput: (e: Event) => {
            const raw = (e.target as HTMLInputElement).value.trim();
            seed = raw === "" ? null : Number(raw);
          },
        }),
        btn("🎲", () => {
          seed = Math.floor(Math.random() * 2 ** 31);
          toast(`seed ${seed}`);
        }, { class: "ghost", title: "sortear seed" }),
      ),
    ),
  );

  let abort: AbortController | null = null;

  const run = async () => {
    if (!text.value.trim()) {
      toast("escreva a fala antes de gerar", true);
      return;
    }
    generateBtn.disabled = true;
    status.className = "muted";
    status.textContent = "gerando…";
    abort = new AbortController();
    const started = performance.now();
    try {
      const res = await synthesize({
        text: text.value,
        voiceId: voiceId || null,
        voiceText: voices.find((v) => v.id === voiceId)?.refText ?? "",
        delivery: { style, tone, speed },
        gapMs: Number(gap),
        seed,
        temperature,
        topP,
        topK,
        maxTokens,
        onStatus: (msg) => {
          status.textContent = msg;
        },
        signal: abort.signal,
      });

      status.textContent = "salvando…";
      const saved = await api.audios.create({
        kind: "simples",
        text: text.value,
        voiceId: voiceId || null,
        projectId: projectId || null,
        meta: { style, tone, speed, lang, gapMs: Number(gap), chunks: res.chunks },
        params: { temperature, topP, topK, maxTokens, style, tone, speed, lang, gapMs: Number(gap) },
        seed,
        wav: await blobToDataUrl(res.wav),
      });
      const detail = await api.audios.get(saved.id);
      const wall = ((performance.now() - started) / 1000).toFixed(1);
      status.textContent = `ok · ${wall}s de geração · ${fmtDur(res.ms)} de áudio${res.chunks > 1 ? ` · ${res.chunks} trechos` : ""}`;
      play({ audioId: detail.id, title: detail.title, sub: fmtDur(detail.durMs) });
      result.replaceChildren(
        h(
          "div",
          { class: "card" },
          h("strong", { text: detail.title }),
          h("div", { class: "hint", text: `${fmtDur(detail.durMs)} · ${detail.versions.length} versão(ões)` }),
          h(
            "div",
            { class: "row" },
            btn("▶ ouvir", () => play({ audioId: detail.id, title: detail.title, sub: fmtDur(detail.durMs) }), { class: "primary" }),
            h("a", { class: "btn", href: `/gerar/item/${detail.id}`, "data-link": "" }, "abrir detalhe"),
            h("a", { class: "btn", href: api.audios.wavUrl(detail.id), download: `${plain(detail.title).slice(0, 40)}.wav` }, "WAV"),
            h("a", { class: "btn", href: api.audios.mp3Url(detail.id), download: `${plain(detail.title).slice(0, 40)}.mp3` }, "MP3"),
          ),
        ),
      );
    } catch (e) {
      status.className = "error";
      status.textContent = abort?.signal.aborted ? "cancelado" : (e as Error).message;
    } finally {
      generateBtn.disabled = false;
      abort = null;
    }
  };

  const stopBtn = btn("Parar", () => {
    abort?.abort();
  }, { class: "ghost" });

  view.append(
    h(
      "div",
      { class: "page-head" },
      h("div", {}, h("h2", { text: "Gerar" }), h("p", { class: "hint", text: "Escreva a fala, escolha a voz e a entrega. O áudio fica nesta máquina." })),
    ),
    h(
      "div",
      { class: "compose-grid" },
      h(
        "section",
        { class: "card compose" },
        h("div", { class: "section-head" }, h("h3", { text: "Fala" }), counter),
        text,
        h("details", { class: "card inner" }, h("summary", { text: "Biblioteca de tags" }), chips),
        h("details", { class: "card inner" }, h("summary", { text: "Presets" }), presetsRow),
      ),
      h(
        "aside",
        { class: "side-col" },
        h(
          "div",
          { class: "card" },
          h("h3", { text: "Voz e ajustes" }),
          field(
            "Voz",
            h(
              "div",
              { class: "row" },
              voiceSel,
              btn("♪", () => {
                if (!voiceId) return toast("escolha uma voz para ouvir", true);
                const voice = voices.find((v) => v.id === voiceId);
                playUrl(api.voices.refUrl(voiceId), voice?.name ?? "voz", "amostra de referência");
              }, { class: "ghost", title: "ouvir a voz" }),
            ),
          ),
          h("div", { class: "hint", text: voices.length ? "" : "nenhuma voz salva ainda — crie em Vozes" }),
          field("Idioma", langSel, "o modelo infere pelo texto; o campo é metadado"),
          field("Projeto", projectSel),
          h("div", { class: "grid-2" }, field("Tom", toneSel), field("Estilo", styleSel)),
          field("Velocidade", speedSel),
          field("Pausa entre trechos", gapSel),
          adv,
        ),
        h("div", { class: "card" }, h("div", { class: "row" }, generateBtn, stopBtn), status),
        result,
      ),
    ),
  );

  syncCount();
  // no celular o teclado abriria por cima do contexto
  if (matchMedia("(pointer: fine)").matches) text.focus();
}

const range = (label: string, min: number, max: number, step: number, value: number, onInput: (v: number) => void) => {
  const out = h("output", { text: value.toFixed(2) });
  return h(
    "label",
    { class: "field" },
    h("span", { class: "label" }, label, " ", out),
    h("input", {
      type: "range",
      min,
      max,
      step,
      value: String(value),
      oninput: (e: Event) => {
        const v = Number((e.target as HTMLInputElement).value);
        out.textContent = v.toFixed(2);
        onInput(v);
      },
    }),
  );
};

const numberField = (label: string, min: number, max: number, step: number, value: number, onInput: (v: number) => void) =>
  h(
    "div",
    { class: "field" },
    h("span", { class: "label", text: label }),
    h("input", {
      type: "number",
      min,
      max,
      step,
      value: String(value),
      oninput: (e: Event) => onInput(Number((e.target as HTMLInputElement).value)),
    }),
  );
