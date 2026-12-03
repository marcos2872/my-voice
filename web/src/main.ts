import { emotions, presets, prosody, sfx, styles, tag, type Tag } from "./tokens";
import { DEFAULT_SAMPLE_RATE, ENGINE, MODEL_ID, generate, health, type GenRequest } from "./api";
import { PcmPlayer } from "./audio";
import * as db from "./db";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const el = {
  text: $<HTMLTextAreaElement>("text"),
  generate: $<HTMLButtonElement>("generate"),
  stop: $<HTMLButtonElement>("stop"),
  genStatus: $<HTMLSpanElement>("gen-status"),
  status: $<HTMLButtonElement>("status"),
  engine: $<HTMLSpanElement>("engine"),
  presets: $<HTMLDivElement>("presets"),
  emotions: $<HTMLDivElement>("emotions"),
  styles: $<HTMLDivElement>("styles"),
  prosody: $<HTMLDivElement>("prosody"),
  sfx: $<HTMLDivElement>("sfx"),
  temperature: $<HTMLInputElement>("temperature"),
  temperatureOut: $<HTMLOutputElement>("temperature-out"),
  topP: $<HTMLInputElement>("top-p"),
  topPOut: $<HTMLOutputElement>("top-p-out"),
  topK: $<HTMLInputElement>("top-k"),
  maxTokens: $<HTMLInputElement>("max-tokens"),
  seed: $<HTMLInputElement>("seed"),
  seedDice: $<HTMLButtonElement>("seed-dice"),
  format: $<HTMLSelectElement>("format"),
  stream: $<HTMLInputElement>("stream"),
  voiceSelect: $<HTMLSelectElement>("voice-select"),
  voiceFile: $<HTMLInputElement>("voice-file"),
  voiceName: $<HTMLInputElement>("voice-name"),
  voiceText: $<HTMLInputElement>("voice-text"),
  voiceSave: $<HTMLButtonElement>("voice-save"),
  voiceDelete: $<HTMLButtonElement>("voice-delete"),
  voicePreview: $<HTMLAudioElement>("voice-preview"),
  player: $<HTMLAudioElement>("player"),
  download: $<HTMLAnchorElement>("download"),
  history: $<HTMLDivElement>("history"),
};

const clip = (s: string, n = 90) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const plain = (s: string) => s.replace(/<\|[^|]+\|>/g, "").replace(/\s+/g, " ").trim();
const fmtDate = (ms: number) => new Date(ms).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
const fmtDur = (ms: number) => (ms > 0 ? `${(ms / 1000).toFixed(1)}s` : "—");

// ---------------------------------------------------------------- chips

function chip(item: Tag, kind: "emotion" | "style" | "sfx" | "prosody") {
  const b = document.createElement("button");
  b.type = "button";
  b.className = kind === "sfx" ? "chip sfx" : "chip";
  b.textContent = item.onomatopoeia ? `${item.label} · ${item.onomatopoeia}` : item.label;
  b.title = tag(kind, item.id) + (item.hint ? ` — ${item.hint}` : "");
  b.addEventListener("click", () => {
    const snippet =
      kind === "sfx"
        ? `${tag("sfx", item.id)}${item.onomatopoeia} `
        : `${tag(kind as "emotion" | "style" | "prosody", item.id)}`;
    insert(snippet);
  });
  return b;
}

function renderChips(host: HTMLElement, items: Tag[], kind: "emotion" | "style" | "sfx" | "prosody") {
  for (const item of items) host.append(chip(item, kind));
}

function insert(snippet: string) {
  const t = el.text;
  const start = t.selectionStart ?? t.value.length;
  const end = t.selectionEnd ?? start;
  t.value = t.value.slice(0, start) + snippet + t.value.slice(end);
  const pos = start + snippet.length;
  t.focus();
  t.setSelectionRange(pos, pos);
}

$<HTMLSpanElement>("count-emotions").textContent = String(emotions.length);
$<HTMLSpanElement>("count-styles").textContent = String(styles.length);
$<HTMLSpanElement>("count-sfx").textContent = String(sfx.length);

renderChips(el.emotions, emotions, "emotion");
renderChips(el.styles, styles, "style");
renderChips(el.sfx, sfx, "sfx");
for (const group of prosody) {
  const wrap = document.createElement("div");
  wrap.className = "prosody-group";
  const title = document.createElement("div");
  title.className = "title";
  title.textContent = group.title;
  const chips = document.createElement("div");
  chips.className = "chips";
  renderChips(chips, group.items, "prosody");
  wrap.append(title, chips);
  el.prosody.append(wrap);
}

for (const p of presets) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "chip";
  b.textContent = p.name;
  b.title = clip(p.text, 160);
  b.addEventListener("click", () => {
    el.text.value = p.text;
    el.text.focus();
    el.text.setSelectionRange(p.text.length, p.text.length);
  });
  el.presets.append(b);
}

// ---------------------------------------------------------------- params

const bindRange = (input: HTMLInputElement, out: HTMLOutputElement) => {
  const sync = () => (out.textContent = Number(input.value).toFixed(2));
  input.addEventListener("input", sync);
  sync();
};
bindRange(el.temperature, el.temperatureOut);
bindRange(el.topP, el.topPOut);

el.seedDice.addEventListener("click", () => {
  el.seed.value = String(Math.floor(Math.random() * 2 ** 31));
});

el.engine.textContent = ENGINE === "sglang" ? `motor: SGLang · ${MODEL_ID}` : `motor: audio.cpp · ${MODEL_ID}`;
if (ENGINE === "audiocpp") {
  for (const opt of el.format.options) if (opt.value !== "wav") opt.disabled = true;
  el.format.value = "wav";
}

// ---------------------------------------------------------------- voices

let voices: db.Voice[] = [];
let activeVoice: db.Voice | null = null;
let pendingVoice: { dataUrl: string; name: string } | null = null;

function renderVoices() {
  el.voiceSelect.innerHTML = "";
  const none = new Option("sem referência (voz padrão)", "");
  el.voiceSelect.add(none);
  for (const v of voices) el.voiceSelect.add(new Option(v.name, v.id));
  el.voiceSelect.value = activeVoice?.id ?? "";
  el.voiceDelete.disabled = !activeVoice;
}

function selectVoice(id: string) {
  activeVoice = voices.find((v) => v.id === id) ?? null;
  el.voiceText.value = activeVoice?.text ?? "";
  el.voicePreview.hidden = !activeVoice;
  if (activeVoice) el.voicePreview.src = activeVoice.dataUrl;
  renderVoices();
}

el.voiceSelect.addEventListener("change", () => selectVoice(el.voiceSelect.value));

el.voiceFile.addEventListener("change", async () => {
  const file = el.voiceFile.files?.[0];
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) {
    setStatus(`referência de ${Math.round(file.size / 1024 / 1024)} MiB — o motor aceita até 5 MiB`, true);
    el.voiceFile.value = "";
    return;
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
  pendingVoice = { dataUrl, name: el.voiceName.value.trim() || file.name.replace(/\.[^.]+$/, "") };
  el.voiceName.value = pendingVoice.name;
  el.voicePreview.hidden = false;
  el.voicePreview.src = dataUrl;
  setStatus(`referência carregada (${Math.round(file.size / 1024)} KiB) — clique em salvar`);
});

el.voiceSave.addEventListener("click", async () => {
  if (!pendingVoice) {
    setStatus("escolha um arquivo de referência primeiro", true);
    return;
  }
  const voice: db.Voice = {
    id: db.uid(),
    name: el.voiceName.value.trim() || pendingVoice.name || "voz",
    createdAt: Date.now(),
    dataUrl: pendingVoice.dataUrl,
    text: el.voiceText.value.trim(),
  };
  await db.putVoice(voice);
  voices = await db.listVoices();
  pendingVoice = null;
  selectVoice(voice.id);
  setStatus(`voz “${voice.name}” salva`);
});

el.voiceDelete.addEventListener("click", async () => {
  if (!activeVoice) return;
  await db.delVoice(activeVoice.id);
  voices = await db.listVoices();
  activeVoice = null;
  el.voiceText.value = "";
  el.voicePreview.hidden = true;
  renderVoices();
});

// ---------------------------------------------------------------- history

let currentUrl: string | null = null;

function useBlob(blob: Blob, name: string) {
  if (currentUrl) URL.revokeObjectURL(currentUrl);
  const url = URL.createObjectURL(blob);
  currentUrl = url;
  el.player.src = url;
  el.download.href = url;
  el.download.download = name;
  el.download.hidden = false;
}

async function renderHistory() {
  const items = (await db.listHistory()).sort((a, b) => b.createdAt - a.createdAt).slice(0, db.LIMIT);
  el.history.innerHTML = "";
  if (!items.length) {
    el.history.innerHTML = '<p class="hint">Nada gerado ainda.</p>';
    return;
  }
  for (const g of items) {
    const row = document.createElement("div");
    row.className = "history-item";

    const info = document.createElement("div");
    const text = document.createElement("div");
    text.className = "text";
    text.textContent = clip(plain(g.text), 110) || "(vazio)";
    text.title = g.text;
    const meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = `${fmtDate(g.createdAt)} · ${fmtDur(g.ms)} · ${g.engine}`;
    info.append(text, meta);

    const actions = document.createElement("div");
    actions.className = "actions";
    const play = document.createElement("button");
    play.textContent = "▶";
    play.title = "ouvir";
    play.setAttribute("aria-label", "ouvir este áudio");
    play.addEventListener("click", async () => {
      const clip = await db.getClip(g.id);
      if (clip) useBlob(clip, `my-voice-${g.id}.${g.ext}`);
      else setStatus("o áudio desta geração não está mais no histórico", true);
    });
    const reuse = document.createElement("button");
    reuse.textContent = "↺";
    reuse.title = "reusar texto e parâmetros";
    reuse.setAttribute("aria-label", "reusar texto e parâmetros");
    reuse.addEventListener("click", () => {
      el.text.value = g.text;
      applyParams(g.params);
    });
    const del = document.createElement("button");
    del.textContent = "×";
    del.title = "apagar";
    del.setAttribute("aria-label", "apagar do histórico");
    del.addEventListener("click", async () => {
      await db.delHistory(g.id);
      void renderHistory();
    });
    actions.append(play, reuse, del);

    row.append(info, actions);
    el.history.append(row);
  }
}

function applyParams(p: Record<string, unknown>) {
  if (typeof p.temperature === "number") el.temperature.value = String(p.temperature);
  if (typeof p.topP === "number") el.topP.value = String(p.topP);
  if (typeof p.topK === "number") el.topK.value = String(p.topK);
  if (typeof p.maxTokens === "number") el.maxTokens.value = String(p.maxTokens);
  el.seed.value = typeof p.seed === "number" ? String(p.seed) : "";
  el.temperatureOut.textContent = Number(el.temperature.value).toFixed(2);
  el.topPOut.textContent = Number(el.topP.value).toFixed(2);
}

// ---------------------------------------------------------------- generate

let abort: AbortController | null = null;
let player: PcmPlayer | null = null;

function setStatus(msg: string, error = false) {
  el.genStatus.textContent = msg;
  el.genStatus.className = error ? "error" : "muted";
}

function setBusy(busy: boolean) {
  el.generate.disabled = busy;
  el.stop.disabled = !busy;
}

async function run() {
  if (el.generate.disabled) return;
  const text = el.text.value.trim();
  if (!text) {
    setStatus("escreva a fala antes de gerar", true);
    return;
  }

  const seed = el.seed.value.trim() === "" ? null : Number(el.seed.value);
  const req: GenRequest = {
    text,
    temperature: Number(el.temperature.value),
    topP: Number(el.topP.value),
    topK: Number(el.topK.value),
    maxTokens: Number(el.maxTokens.value),
    seed,
    format: el.format.value,
    stream: el.stream.checked,
    reference: activeVoice ? { dataUrl: activeVoice.dataUrl, text: el.voiceText.value.trim() } : null,
  };

  player?.stop();
  player = null;
  const live: { p: PcmPlayer | null } = { p: null };
  const ac = new AbortController();
  abort = ac;
  setBusy(true);
  setStatus(req.stream ? "conectando…" : "gerando…");
  const t0 = performance.now();

  try {
    const blob = await generate(
      req,
      {
        onPcm: (pcm, sr) => {
          if (!live.p) {
            live.p = new PcmPlayer(sr);
            player = live.p;
          }
          live.p.push(pcm, sr);
          setStatus(`recebendo · ${(live.p.elapsed / 1000).toFixed(1)}s`);
        },
        onStatus: setStatus,
      },
      ac.signal,
    );

    live.p?.closeAfterPlayback();
    const ms = live.p ? Math.round(live.p.ctxSeconds * 1000) : blob ? estimateMs(blob) : 0;
    const wall = ((performance.now() - t0) / 1000).toFixed(1);
    setStatus(`ok · ${wall}s de geração${ms ? ` · ${fmtDur(ms)} de áudio` : ""}`);

    if (blob) {
      const ext = req.stream ? "wav" : extFor(blob, req.format);
      useBlob(blob, `my-voice-${Date.now()}.${ext}`);
      try {
        await db.putHistory(
          {
            id: db.uid(),
            createdAt: Date.now(),
            text,
            engine: ENGINE,
            params: {
              temperature: req.temperature,
              topP: req.topP,
              topK: req.topK,
              maxTokens: req.maxTokens,
              seed: req.seed,
            },
            ms,
            ext,
          },
          blob,
        );
        void renderHistory();
      } catch (e) {
        setStatus(`áudio ok, mas o histórico não salvou: ${(e as Error).message}`, true);
      }
    } else {
      setStatus("o motor não devolveu áudio", true);
    }
  } catch (e) {
    if (ac.signal.aborted) setStatus("cancelado");
    else setStatus((e as Error).message || "falhou", true);
  } finally {
    setBusy(false);
    abort = null;
  }
}

const extByType: Record<string, string> = {
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/mpeg": "mp3",
  "audio/flac": "flac",
  "audio/ogg": "opus",
  "audio/mp4": "aac",
};

const extFor = (blob: Blob, fallback: string) => extByType[blob.type] ?? fallback;

function estimateMs(blob: Blob) {
  if (!blob.type.includes("wav")) return 0;
  return Math.round(((blob.size - 44) / 2 / DEFAULT_SAMPLE_RATE) * 1000);
}

el.generate.addEventListener("click", () => void run());
el.stop.addEventListener("click", () => {
  abort?.abort();
  player?.stop();
  player = null;
  setStatus("cancelado");
});
el.text.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
    e.preventDefault();
    void run();
  }
});

// ---------------------------------------------------------------- health

async function ping() {
  el.status.className = "status";
  el.status.textContent = "verificando…";
  const { ok, detail } = await health();
  el.status.className = ok ? "status ok" : "status bad";
  el.status.textContent = ok ? `motor online ${detail ? "· " + detail : ""}` : `motor offline · ${detail}`;
}
el.status.addEventListener("click", () => void ping());
void ping();

void (async () => {
  voices = await db.listVoices();
  renderVoices();
  await renderHistory();
})();
