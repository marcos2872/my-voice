// Detalhe da voz: prévia com seed, perfil, usos, amostra e transcrição.

import { api } from "../store";
import { setTitle } from "../layout";
import { go } from "../router";
import { synthesize } from "../gen";
import { playUrl } from "../player";
import { btn, fail, field, fmtDay, fmtDur, h, modal, toast } from "../ui";
import { audioRow, selectOptions } from "./shared";

const PREVIEW_TEXT = "Esta é uma prévia da voz. Ouça antes de usar.";

export async function render(view: HTMLElement, params: Record<string, string>) {
  setTitle("");
  const voice = await api.voices.get(params.id);
  const used = await api.audios.list({ voiceId: voice.id, limit: 5 });

  const seedInput = h("input", { type: "number", placeholder: "aleatório", value: voice.seed ? String(voice.seed) : "" });
  const previewStatus = h("span", { class: "muted", text: "" });
  const previewBtn = btn("Gerar prévia", () => void preview(), { class: "primary" });

  const preview = async () => {
    previewBtn.disabled = true;
    previewStatus.className = "muted";
    previewStatus.textContent = "gerando…";
    try {
      const seed = String((seedInput as HTMLInputElement).value).trim();
      const { wav } = await synthesize({
        text: PREVIEW_TEXT,
        voiceId: voice.id,
        voiceText: voice.refText,
        seed: seed === "" ? null : Number(seed),
      });
      playUrl(URL.createObjectURL(wav), voice.name, "prévia");
      previewStatus.textContent = "prévia pronta";
    } catch (e) {
      previewStatus.className = "error";
      previewStatus.textContent = (e as Error).message;
    } finally {
      previewBtn.disabled = false;
    }
  };

  const transcription = h("textarea", { class: "editor short", value: voice.refText, placeholder: "transcrição da amostra" });

  view.append(
    h(
      "div",
      { class: "page-head" },
      h(
        "div",
        {},
        h("div", { class: "eyebrow", text: `${voice.type} · ${voice.lang}` }),
        h("h2", { text: voice.name }),
        h("p", { class: "hint", text: voice.description || "Sem descrição." }),
        h("p", {
          class: "hint",
          text: `${voice.lang} · criada em ${fmtDay(voice.createdAt)} · ${voice.uses} áudios gerados`,
        }),
      ),
      h(
        "div",
        { class: "row" },
        btn(voice.favorite ? "★ Favorita" : "☆ Favoritar", () => void toggleFavorite(), { class: "ghost" }),
        btn("Editar", () => edit(),
        { class: "ghost" }),
        btn("Duplicar", () => void duplicate(), { class: "ghost" }),
        btn(voice.archived ? "Desarquivar" : "Arquivar", () => void archive(), { class: "ghost" }),
        btn("Excluir", () => void remove(), { class: "ghost danger" }),
      ),
    ),

    h(
      "div",
      { class: "split" },
      h(
        "div",
        { class: "side-col grow" },
        h(
          "section",
          { class: "card" },
          h("h3", { text: "Prévia" }),
          h("p", {
            class: "hint",
            text: "Frase fixa de aproximadamente 5 segundos. Mudar a seed gera outra leitura e invalida a prévia em cache; a voz em si não muda.",
          }),
          h(
            "div",
            { class: "row" },
            field("Seed", seedInput),
            previewBtn,
            previewStatus,
          ),
        ),
        h(
          "section",
          { class: "card" },
          h("h3", { text: "Amostras da voz" }),
          voice.hasRef
            ? h(
                "div",
                {},
                h("audio", { src: api.voices.refUrl(voice.id), controls: true, class: "w-full" }),
                h(
                  "div",
                  { class: "row spread" },
                  h("span", { class: "hint", text: voice.refMs ? `${(voice.refMs / 1000).toFixed(1)}s de referência` : "referência carregada" }),
                  h("span", { class: "tag", text: "amostra" }),
                ),
              )
            : h("p", { class: "hint", text: "Sem amostra carregada." }),
          field("Transcrição da referência", transcription, "corrigir aqui melhora a clonagem"),
          btn("Salvar transcrição", () => void saveTranscription(), { class: "ghost" }),
        ),
        h(
          "section",
          { class: "card" },
          h("h3", { text: "Áudios com esta voz" }),
          used.length ? h("div", { class: "list" }, ...used.map((a) => audioRow(a, used))) : h("p", { class: "hint", text: "Nenhum áudio gerado com esta voz ainda." }),
        ),
      ),
      h(
        "aside",
        { class: "card side-col" },
        h("h3", { text: "Perfil" }),
        profile("Tipo", voice.type),
        profile("Idioma", voice.lang),
        profile("Amostras", "1"),
        profile("Consentimento", voice.consentAt ? fmtDay(voice.consentAt) : "—"),
        profile("Duração", fmtDur(voice.refMs)),
        profile("Usos", String(voice.uses)),
        profile("Última utilização", voice.lastUsedAt ? fmtDay(voice.lastUsedAt) : "—"),
      ),
    ),
  );

  async function toggleFavorite() {
    await api.voices.update(voice.id, { favorite: !voice.favorite });
    go(`/vozes/${voice.id}`, true);
  }

  async function archive() {
    await api.voices.update(voice.id, { archived: !voice.archived });
    toast(voice.archived ? "voz desarquivada" : "voz arquivada");
    go(`/vozes/${voice.id}`, true);
  }

  async function duplicate() {
    try {
      const copy = await api.voices.duplicate(voice.id);
      toast("voz duplicada");
      go(`/vozes/${copy.id}`);
    } catch (e) {
      fail(e);
    }
  }

  async function remove() {
    if (!confirm(`Excluir a voz “${voice.name}”? O histórico mantém o nome nos áudios já gerados.`)) return;
    await api.voices.remove(voice.id);
    go("/vozes");
  }

  async function saveTranscription() {
    try {
      await api.voices.update(voice.id, { refText: (transcription as HTMLTextAreaElement).value });
      toast("transcrição salva");
    } catch (e) {
      fail(e);
    }
  }

  function edit() {
    const name = h("input", { type: "text", value: voice.name });
    const description = h("input", { type: "text", value: voice.description });
    const lang = selectOptions(
      [
        ["pt-BR", "Português (Brasil)"],
        ["en-US", "Inglês (EUA)"],
        ["es-ES", "Espanhol"],
        ["fr-FR", "Francês"],
        ["it-IT", "Italiano"],
        ["de-DE", "Alemão"],
      ],
      voice.lang,
    );
    const close = modal("Editar voz", h("div", { class: "form" }, field("Nome", name), field("Descrição", description), field("Idioma", lang)), [
      btn("cancelar", () => close(), { class: "ghost" }),
      btn("Salvar", () => void (async () => {
        try {
          await api.voices.update(voice.id, {
            name: (name as HTMLInputElement).value.trim() || voice.name,
            description: (description as HTMLInputElement).value,
            lang: (lang as HTMLSelectElement).value,
          });
          close();
          go(`/vozes/${voice.id}`, true);
        } catch (e) {
          fail(e);
        }
      })(), { class: "primary" }),
    ]);
  }
}

const profile = (label: string, value: string) =>
  h("div", { class: "profile-line" }, h("span", { class: "hint", text: label }), h("span", { text: value }));
