// Revisão e geração do lote, com progresso por polling.

import { api, type Batch, type BatchLine, type Voice } from "../store";
import { setTitle } from "../layout";
import { go } from "../router";
import { speeds } from "../delivery";
import { play } from "../player";
import {
  btn,
  clip,
  dlLink,
  empty,
  fail,
  field,
  fmtDate,
  fmtDur,
  h,
  iconBtn,
  modal,
  statusChip,
  toast,
} from "../ui";
import { projectPairs, selectOptions, voicePairs } from "./shared";

export async function render(view: HTMLElement, params: Record<string, string>) {
  setTitle("");
  const [voices, projects] = await Promise.all([api.voices.list(), api.projects.list()]);
  let batch = await api.batches.get(params.id);
  let started = false;

  const head = h("div", { class: "page-head" });
  const progress = h("div", { class: "card" });
  const host = h("div", { class: "list" });
  const addBox = h(
    "div",
    { class: "card row" },
    h("input", { type: "text", placeholder: "nova fala…", class: "grow", id: "new-line" }),
    btn("+ Adicionar fala", () => void add(), { class: "ghost" }),
  );

  view.append(head, progress, h("div", { class: "section-head" }, h("h3", { text: "Falas" })), host, addBox);
  paint();

  const timer = window.setInterval(() => {
    if (!shouldPoll(batch, started)) return;
    void api.batches
      .get(batch.id)
      .then((fresh) => {
        batch = fresh;
        paint();
      })
      .catch(() => undefined);
  }, 2000);

  return () => clearInterval(timer);

  function paint() {
    const pct = batch.total ? Math.round(((batch.done + batch.failed) / batch.total) * 100) : 0;

    head.replaceChildren(
      h(
        "div",
        {},
        h("div", { class: "eyebrow", text: "lote" }),
        h("h2", { text: batch.name }),
        h("p", { class: "hint" }, statusChip(batch.status), ` ${batch.total} falas · ${fmtDate(batch.createdAt)}`),
      ),
      h(
        "div",
        { class: "row" },
        btn("↻ Gerar lote", () => void generate(), { class: "primary", disabled: !batch.pending && !batch.failed }),
        h("a", { class: "btn", href: api.batches.zipUrl(batch.id), download: `${batch.name}.zip` }, "↓ Baixar ZIP"),
        btn("Renomear", () => rename(), { class: "ghost" }),
        btn("Excluir", () => void remove(), { class: "ghost danger" }),
      ),
    );

    progress.replaceChildren(
      h(
        "div",
        { class: "row spread" },
        h("strong", { text: `${batch.done} de ${batch.total} concluídos` }),
        h("span", { class: "hint", text: `${pct}%` }),
      ),
      h("div", { class: "bar" }, h("span", { style: `width:${pct}%` })),
      h("div", {
        class: "hint",
        text: `${batch.pending} pendentes · ${batch.failed} com falha · ${batch.working ? "gerando agora" : "fila livre"}`,
      }),
      h(
        "div",
        { class: "row" },
        field(
          "Voz padrão",
          selectOptions(voicePairs(voices as Voice[], "escolher por fala"), batch.defaultVoiceId ?? "", (v) => {
            void api.batches.update(batch.id, { defaultVoiceId: v || null, applyDefaultVoice: true }).then((b) => {
              batch = b;
              paint();
            }).catch(fail);
          }),
        ),
        field(
          "Projeto",
          selectOptions(projectPairs(projects), batch.projectId ?? "", (v) => {
            void api.batches.update(batch.id, { projectId: v || null }).then((b) => {
              batch = b;
              paint();
            }).catch(fail);
          }),
        ),
      ),
    );

    host.replaceChildren(...(batch.lines?.length ? batch.lines.map((line) => row(line)) : [empty("Nenhuma fala neste lote.")]));
  }

  function row(line: BatchLine) {
    const voice = voices.find((v) => v.id === line.voiceId);
    const tag = voice ? `${voice.name} · ${voice.lang}` : "voz padrão";
    return h(
      "div",
      { class: "row-item" },
      h("span", { class: "line-no", text: String(line.lineNo).padStart(2, "0") }),
      h(
        "div",
        { class: "grow" },
        h(
          "div",
          { class: "row" },
          statusChip(line.status),
          h("span", { class: "hint", text: `${tag} · ${line.speed}${line.durMs ? ` · ${fmtDur(line.durMs)}` : ""}` }),
        ),
        h("div", { class: "row-title", text: line.text }),
        line.error ? h("div", { class: "hint error", text: line.error }) : null,
      ),
      h(
        "div",
        { class: "row-actions" },
        line.audioId
          ? iconBtn("▶", "ouvir", () => play({ audioId: line.audioId!, title: `${batch.name} · ${line.lineNo}`, sub: fmtDur(line.durMs) }))
          : null,
        line.audioId ? dlLink(api.audios.wavUrl(line.audioId), `${batch.name}-${String(line.lineNo).padStart(3, "0")}.wav`) : null,
        iconBtn("✎", "editar fala", () => edit(line)),
        iconBtn("↻", "regenerar só esta fala", () => void regenerate(line)),
        iconBtn("↑", "subir", () => void move(line, -1)),
        iconBtn("↓", "descer", () => void move(line, 1)),
        iconBtn("×", "excluir fala", () => void removeLine(line)),
      ),
    );
  }

  function edit(line: BatchLine) {
    const text = h("textarea", { class: "editor short", value: line.text });
    const voice = selectOptions(voicePairs(voices as Voice[], "voz padrão do lote"), line.voiceId ?? "");
    const speed = selectOptions(speeds.map((s) => [s.id, s.label]), line.speed);
    const close = modal(
      `Editar fala ${line.lineNo}`,
      h("div", { class: "form" }, field("Texto", text), field("Voz", voice), field("Velocidade", speed)),
      [
        btn("cancelar", () => close(), { class: "ghost" }),
        btn("Salvar", () => void (async () => {
          try {
            await api.batches.updateLine(batch.id, line.id, {
              text: (text as HTMLTextAreaElement).value.trim() || line.text,
              voiceId: (voice as HTMLSelectElement).value || null,
              speed: (speed as HTMLSelectElement).value,
            });
            close();
            batch = await api.batches.get(batch.id);
            paint();
          } catch (e) {
            fail(e);
          }
        })(), { class: "primary" }),
      ],
    );
  }

  async function regenerate(line: BatchLine) {
    try {
      await api.batches.regenerate(batch.id, line.id);
      started = true;
      batch = await api.batches.get(batch.id);
      paint();
      toast(`fala ${line.lineNo} na fila`);
    } catch (e) {
      fail(e);
    }
  }

  async function move(line: BatchLine, direction: number) {
    const ids = (batch.lines ?? []).map((l) => l.id);
    const from = ids.indexOf(line.id);
    const to = from + direction;
    if (to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    try {
      await api.batches.reorder(batch.id, ids);
      batch = await api.batches.get(batch.id);
      paint();
    } catch (e) {
      fail(e);
    }
  }

  async function removeLine(line: BatchLine) {
    if (!confirm(`Excluir a fala ${line.lineNo} e seu áudio?`)) return;
    try {
      await api.batches.removeLine(batch.id, line.id);
      batch = await api.batches.get(batch.id);
      paint();
    } catch (e) {
      fail(e);
    }
  }

  async function add() {
    const input = document.querySelector("#new-line") as HTMLInputElement | null;
    const text = input?.value.trim();
    if (!text) return;
    try {
      if (input) input.value = "";
      await api.batches.addLine(batch.id, { text });
      batch = await api.batches.get(batch.id);
      paint();
    } catch (e) {
      fail(e);
    }
  }

  async function generate() {
    try {
      started = true;
      await api.batches.generate(batch.id);
      batch = await api.batches.get(batch.id);
      paint();
      toast("lote na fila");
    } catch (e) {
      fail(e);
    }
  }

  function rename() {
    const input = h("input", { type: "text", value: batch.name });
    const close = modal("Renomear lote", h("div", { class: "form" }, field("Nome", input)), [
      btn("cancelar", () => close(), { class: "ghost" }),
      btn("Salvar", () => void (async () => {
        try {
          batch = await api.batches.update(batch.id, { name: (input as HTMLInputElement).value.trim() || batch.name });
          close();
          paint();
        } catch (e) {
          fail(e);
        }
      })(), { class: "primary" }),
    ]);
  }

  async function remove() {
    if (!confirm(`Excluir o lote “${clip(batch.name, 60)}”? As falas e seus áudios vão junto.`)) return;
    await api.batches.remove(batch.id);
    toast("lote excluído");
    go("/lotes");
  }
}

const shouldPoll = (b: Batch, started: boolean) =>
  b.working > 0 || (started && b.pending + b.failed > 0);
