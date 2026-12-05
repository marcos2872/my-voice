// Áudio gerado: versões, regenerar, reutilizar como base, ajustes e downloads.

import { api, blobToDataUrl } from "../store";
import { setTitle } from "../layout";
import { go } from "../router";
import { synthesize } from "../gen";
import { speeds } from "../delivery";
import { play } from "../player";
import { btn, clip, dlLink, fail, field, fmtDate, fmtDur, h, kindLabel, modal, plain, toast } from "../ui";
import { projectPairs, selectOptions } from "./shared";

export async function render(view: HTMLElement, params: Record<string, string>) {
  setTitle("");
  const [audio, projects] = await Promise.all([api.audios.get(params.id), api.projects.list()]);
  const voice = audio.voiceId ? await api.voices.get(audio.voiceId).catch(() => null) : null;
  const meta = audio.meta as Record<string, any>;
  const baseName = plain(audio.title).slice(0, 40) || "audio";
  const status = h("span", { class: "muted", text: "" });

  const regenerate = async (versionKind: "geracao" | "ajuste", overrides: Record<string, unknown> = {}) => {
    const style = String(overrides.style ?? meta.style ?? "neutro");
    const tone = String(overrides.tone ?? meta.tone ?? "normal");
    const speed = String(overrides.speed ?? meta.speed ?? "normal");
    status.className = "muted";
    status.textContent = "gerando nova versão…";
    try {
      const current = audio.versions.find((v) => v.current);
      const { wav, ms } = await synthesize({
        text: audio.text,
        voiceId: audio.voiceId,
        voiceText: voice?.refText ?? "",
        delivery: { style, tone, speed },
        gapMs: Number(meta.gapMs ?? 0),
        seed: current?.seed ?? null,
        onStatus: (msg) => {
          status.textContent = msg;
        },
      });
      await api.audios.addVersion(audio.id, {
        kind: versionKind,
        wav: await blobToDataUrl(wav),
        // os parâmetros do modelo continuam na versão: "reutilizar como base" os lê
        params: { ...(current?.params ?? {}), style, tone, speed },
      });
      status.textContent = `nova versão · ${fmtDur(ms)}`;
      toast(`versão de ${fmtDur(ms)} criada`);
      go(`/gerar/item/${audio.id}`, true);
    } catch (e) {
      status.className = "error";
      status.textContent = (e as Error).message;
    }
  };

  const versions = h("div", { class: "list" });
  for (const [i, v] of audio.versions.entries()) {
    const label = v.kind === "ajuste" ? "Ajuste" : "Geração";
    versions.append(
      h(
        "div",
        { class: `row-item${v.current ? " current" : ""}` },
        h(
          "div",
          { class: "grow" },
          h(
            "div",
            { class: "row" },
            h("strong", { text: `v${audio.versions.length - i}` }),
            h("span", { class: "hint", text: label }),
            v.current ? h("span", { class: "tag ok", text: "atual" }) : null,
          ),
          h(
            "div",
            { class: "row-meta" },
            `${fmtDur(v.durMs)} · ${fmtDate(v.createdAt)} · ${String((v.params as Record<string, unknown>).speed ?? "1.00×")}`,
          ),
        ),
        h(
          "div",
          { class: "row-actions" },
          btn("▶", () => play({ audioId: audio.id, versionId: v.id, title: audio.title, sub: `v${audio.versions.length - i} · ${fmtDur(v.durMs)}` }), { class: "icon" }),
          dlLink(api.audios.wavUrl(audio.id, v.id), `${baseName}-v${audio.versions.length - i}.wav`),
          v.current
            ? null
            : btn("usar como atual", () => void api.audios.setCurrent(audio.id, v.id).then(() => go(`/gerar/item/${audio.id}`, true)).catch(fail), { class: "ghost small" }),
        ),
      ),
    );
  }

  const speedSelect = selectOptions(speeds.map((s) => [s.id, s.label]), String(meta.speed ?? "normal"));

  const projectSel = selectOptions(projectPairs(projects), audio.projectId ?? "", (v) => {
    void api.audios
      .update(audio.id, { projectId: v || null })
      .then(() => toast("projeto atualizado"))
      .catch(fail);
  });

  view.append(
    h(
      "div",
      { class: "page-head" },
      h(
        "div",
        {},
        h("div", { class: "eyebrow", text: "áudio gerado" }),
        h("h2", { text: audio.title }),
        h(
          "p",
          { class: "hint" },
          `${kindLabel[audio.kind] ?? audio.kind} · ${fmtDate(audio.createdAt)} · ${fmtDur(audio.durMs)} · ${audio.versions.length} versão(ões)`,
        ),
      ),
      h(
        "div",
        { class: "row" },
        btn("▶ Ouvir", () => play({ audioId: audio.id, title: audio.title, sub: fmtDur(audio.durMs) }), { class: "primary" }),
        h("a", { class: "btn", href: api.audios.wavUrl(audio.id), download: `${baseName}.wav` }, "↓ WAV"),
        h("a", { class: "btn", href: api.audios.mp3Url(audio.id), download: `${baseName}.mp3` }, "↓ MP3"),
      ),
    ),

    h(
      "div",
      { class: "split" },
      h(
        "section",
        { class: "card grow" },
        h("div", { class: "section-head" }, h("h3", { text: "Versões" }), h("span", { class: "hint", text: "a versão atual é aberta por padrão" })),
        versions,
        h(
          "div",
          { class: "params-line" },
          param("Estilo", String(meta.style ?? "neutro")),
          param("Tom", String(meta.tone ?? "normal")),
          param("Velocidade", String(meta.speed ?? "1.00×")),
          param("Seed", String(audio.versions.find((v) => v.current)?.seed ?? "—")),
        ),
        h(
          "details",
          { class: "card inner" },
          h("summary", { text: "Texto completo" }),
          h("pre", { class: "pre", text: audio.text }),
        ),
      ),
      h(
        "aside",
        { class: "side-col" },
        h(
          "div",
          { class: "card" },
          h("h3", { text: "Ações" }),
          h("div", { class: "stack" },
            btn("↻ Regenerar (nova versão)", () => void regenerate("geracao"), { class: "primary" }),
            h("a", { class: "btn", href: `/gerar?reuse=${audio.id}`, "data-link": "" }, "↺ Reutilizar como base"),
            h(
              "div",
              { class: "row" },
              speedSelect,
              btn("Ajustes simples", () => void regenerate("ajuste", { speed: (speedSelect as HTMLSelectElement).value }), { class: "ghost" }),
            ),
            btn("Renomear", () => rename(), { class: "ghost" }),
            btn("Excluir áudio", () => remove(), { class: "ghost danger" }),
            status,
          ),
        ),
        h(
          "div",
          { class: "card" },
          h("h3", { text: "Sobre este áudio" }),
          field("Projeto", projectSel),
          h("p", { class: "hint", text: `Formato: ${audio.kind}` }),
          audio.voice?.name ? h("p", { class: "hint", text: `Voz: ${audio.voice.name}` }) : null,
          meta.slots
            ? h("div", {}, ...Object.entries(meta.slots as Record<string, { name?: string }>).map(([slot, cfg]) => h("p", { class: "hint", text: `${slot.toUpperCase()}: ${cfg.name ?? "—"}` })))
            : null,
          h("p", { class: "hint", text: "O histórico guarda o nome e a descrição da voz mesmo que ela seja excluída." }),
        ),
      ),
    ),
  );

  function rename() {
    const input = h("input", { type: "text", value: audio.title });
    const close = modal("Renomear áudio", h("div", { class: "form" }, field("Título", input)), [
      btn("cancelar", () => close(), { class: "ghost" }),
      btn("Salvar", () => void (async () => {
        try {
          await api.audios.update(audio.id, { title: (input as HTMLInputElement).value.trim() || audio.title });
          close();
          go(`/gerar/item/${audio.id}`, true);
        } catch (e) {
          fail(e);
        }
      })(), { class: "primary" }),
    ]);
  }

  async function remove() {
    if (!confirm(`Excluir “${clip(audio.title, 60)}”?`)) return;
    await api.audios.remove(audio.id);
    toast("áudio excluído");
    go("/historico");
  }
}

const param = (label: string, value: string) =>
  h("span", { class: "param" }, h("span", { class: "hint", text: label }), h("strong", { text: value }));
