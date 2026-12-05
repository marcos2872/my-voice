// Biblioteca de vozes: busca, ordenação, favoritas, arquivadas e criação.

import { api, blobToDataUrl, type Voice } from "../store";
import { encodeWav } from "../wav";
import { setTitle } from "../layout";
import { go } from "../router";
import { btn, empty, fail, field, fmtDay, h, iconBtn, modal, toast } from "../ui";
import { selectOptions } from "./shared";

export async function render(view: HTMLElement) {
  setTitle("");
  const params = new URLSearchParams(location.search);
  let query = params.get("q") ?? "";
  let sort = params.get("sort") ?? "updated";
  let favorites = params.get("fav") === "1";
  let archived = params.get("arch") === "1";

  const grid = h("div", { class: "voice-grid" });
  const count = h("span", { class: "hint", text: "" });

  const load = async () => {
    const voices = await api.voices.list({ q: query, sort, favorites: favorites ? 1 : 0, archived: archived ? 1 : 0 });
    count.textContent = `${voices.length} voz${voices.length === 1 ? "" : "es"}`;
    grid.replaceChildren(...(voices.length ? voices.map((v) => card(v, load)) : [empty("Nenhuma voz aqui. Crie a primeira a partir de uma amostra autorizada.")]));
  };

  const search = h("input", {
    type: "search",
    placeholder: "Buscar por nome ou descrição…",
    "aria-label": "Buscar por nome ou descrição",
    oninput: (e: Event) => {
      query = (e.target as HTMLInputElement).value;
      void load();
    },
  });
  search.value = query;

  const sortSel = selectOptions(
    [
      ["updated", "Atualizadas"],
      ["created", "Criadas"],
      ["name", "Nome"],
    ],
    sort,
    (v) => {
      sort = v;
      void load();
    },
    "Ordenar vozes",
  );

  const toggle = (label: string, initial: boolean, apply: (v: boolean) => void) => {
    const b = btn(label, () => {
      const next = !b.classList.contains("on");
      b.classList.toggle("on", next);
      apply(next);
      void load();
    }, { class: initial ? "ghost on" : "ghost" });
    return b;
  };

  view.append(
    h(
      "div",
      { class: "page-head" },
      h("div", {}, h("h2", { text: "Vozes" })),
      btn("+ Criar voz", () => createVoice(load), { class: "primary" }),
    ),
    h("p", {
      class: "hint",
      text: "Clone uma referência autorizada ou reaproveite uma voz já salva. Toda prévia acontece aqui mesmo.",
    }),
    h(
      "div",
      { class: "toolbar" },
      search,
      sortSel,
      toggle("★ Favoritas", favorites, (v) => {
        favorites = v;
      }),
      toggle("Arquivadas", archived, (v) => {
        archived = v;
      }),
      count,
    ),
    grid,
  );

  await load();
}

function card(v: Voice, reload: () => Promise<void>) {
  const star = iconBtn(v.favorite ? "★" : "☆", v.favorite ? "remover dos favoritos" : "favoritar", (e) => {
    e.preventDefault();
    e.stopPropagation();
    void api.voices
      .update(v.id, { favorite: !v.favorite })
      .then(reload)
      .catch(fail);
  });
  star.classList.toggle("on", !!v.favorite);
  star.setAttribute("aria-pressed", String(!!v.favorite));

  return h(
    "div",
    { class: "voice-card" },
    h(
      "a",
      { class: "voice-open", href: `/vozes/${v.id}`, "data-link": "" },
      h("div", { class: "voice-top" }, h("span", { class: "avatar", "aria-hidden": "true", text: initials(v.name) })),
      h("strong", { class: "voice-name", text: v.name }),
      h("span", { class: "hint", text: `${v.type === "clonada" ? "Clonada" : v.type} · ${v.lang}` }),
      h("p", { class: "hint", text: v.description || "Sem descrição." }),
      h(
        "div",
        { class: "voice-foot" },
        h("span", { class: "hint", text: v.lastUsedAt ? `Usada em ${fmtDay(v.lastUsedAt)}` : v.uses ? `${v.uses} usos` : "Ainda não utilizada" }),
        h("span", { class: "link", text: "Abrir detalhe" }),
      ),
    ),
    star,
  );
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("") || "V";

function createVoice(reload: () => Promise<void>) {
  let sample: { dataUrl: string; label: string } | null = null;
  let recorder: MediaRecorder | null = null;
  let recorderTimer = 0;
  let chunks: Blob[] = [];

  const file = h("input", { type: "file", accept: "audio/*" }) as HTMLInputElement;
  const name = h("input", { type: "text", placeholder: "Ex.: Narrador" });
  const description = h("input", { type: "text", placeholder: "Ex.: voz grave para narração" });
  const refText = h("input", { type: "text", placeholder: "transcrição da amostra (melhora muito o clone)" });
  const lang = selectOptions(
    [
      ["pt-BR", "Português (Brasil)"],
      ["en-US", "Inglês (EUA)"],
      ["es-ES", "Espanhol"],
      ["fr-FR", "Francês"],
      ["it-IT", "Italiano"],
      ["de-DE", "Alemão"],
    ],
    "pt-BR",
  );
  const consent = h("input", { type: "checkbox" }) as HTMLInputElement;
  const preview = h("audio", { controls: true, hidden: true }) as HTMLAudioElement;
  const recHint = h("span", { class: "hint", text: "grave 5 a 15 s de fala, sem música" });
  const recBtn = btn("● Gravar", () => void toggleRecord(), { class: "ghost" });

  file.addEventListener("change", () => {
    const f = file.files?.[0];
    if (!f) return;
    if (f.size > 8 * 1024 * 1024) {
      toast("amostra grande demais (máx. 8 MiB)", true);
      file.value = "";
      return;
    }
    void (async () => {
      sample = { dataUrl: await blobToDataUrl(f), label: f.name.replace(/\.[^.]+$/, "") };
      preview.src = sample.dataUrl;
      preview.hidden = false;
      if (!name.value) name.value = sample.label;
      recHint.textContent = `${f.name} · ${(f.size / 1024).toFixed(0)} KiB`;
    })();
  });

  async function toggleRecord() {
    if (recorder) {
      recorder.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      toast("microfone exige https ou localhost", true);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false },
      });
      chunks = [];
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        clearInterval(recorderTimer);
        recorder = null;
        recBtn.textContent = "● Gravar";
        recBtn.classList.remove("recording");
        void useRecording(new Blob(chunks, { type: chunks[0]?.type || "audio/webm" }));
      };
      recorder.start();
      recBtn.textContent = "■ Parar";
      recBtn.classList.add("recording");
      const startedAt = Date.now();
      recHint.textContent = "0,0s gravando…";
      recorderTimer = window.setInterval(() => {
        recHint.textContent = `${((Date.now() - startedAt) / 1000).toFixed(1)}s gravando…`;
      }, 200);
    } catch (e) {
      recorder = null;
      toast(`não consegui abrir o microfone: ${(e as Error).message}`, true);
    }
  }

  async function useRecording(blob: Blob) {
    try {
      const wav = await toWav24k(blob);
      if (wav.size < 44 + 24000 * 2 * 0.4) return toast("gravação curta demais (grave 5 a 15 s)", true);
      sample = { dataUrl: await blobToDataUrl(wav), label: "gravação" };
      preview.src = sample.dataUrl;
      preview.hidden = false;
      recHint.textContent = `${((wav.size - 44) / 2 / 24000).toFixed(1)}s de gravação prontos`;
      if (!name.value) name.value = "Minha voz";
    } catch (e) {
      toast(`não consegui usar a gravação: ${(e as Error).message}`, true);
    }
  }

  const body = h(
    "div",
    { class: "form" },
    h("div", { class: "row" }, recBtn, recHint),
    h("p", { class: "hint", text: "ou use um arquivo de áudio já gravado:" }),
    field("Amostra de voz", file, "5 a 15 s, sem música (WAV/MP3/etc.: convertido para WAV)"),
    preview,
    field("Nome", name),
    field("Descrição", description),
    field("Idioma da amostra", lang),
    field("Transcrição", refText, "o que a amostra fala, exatamente"),
    h("label", { class: "check" }, consent, "tenho autorização para clonar esta voz"),
  );

  const close = modal("Criar voz", body, [
    btn("cancelar", () => {
      if (recorder) recorder.stop();
      close();
    }, { class: "ghost" }),
    btn("Salvar voz", () => void save(), { class: "primary" }),
  ]);

  async function save() {
    if (!sample) return toast("grave ou escolha uma amostra de voz", true);
    if (!name.value.trim()) return toast("dê um nome à voz", true);
    if (!consent.checked) return toast("confirme a autorização da referência", true);
    try {
      const voice = await api.voices.create({
        name: name.value.trim(),
        description: description.value.trim(),
        lang: (lang as HTMLSelectElement).value,
        text: refText.value.trim(),
        ref: sample.dataUrl,
        consent: consent.checked,
      });
      close();
      toast("voz salva");
      await reload();
      go(`/vozes/${voice.id}`);
    } catch (e) {
      fail(e);
    }
  }
}

/** gravação do microfone (webm/ogg) → WAV mono 24 kHz, que é o que o motor espera */
async function toWav24k(blob: Blob): Promise<Blob> {
  const ctx = new AudioContext({ sampleRate: 24000 });
  try {
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
    const mono = new Float32Array(decoded.length);
    for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
      const data = decoded.getChannelData(ch);
      for (let i = 0; i < data.length; i++) mono[i] += data[i] / decoded.numberOfChannels;
    }
    const pcm = new Int16Array(decoded.length);
    for (let i = 0; i < mono.length; i++) {
      pcm[i] = Math.max(-1, Math.min(1, mono[i])) * 32767;
    }
    return encodeWav([pcm], decoded.sampleRate);
  } finally {
    void ctx.close();
  }
}
