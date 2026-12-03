// Multi-falante: criar roteiro com [s1]/[s2] e listar diálogos salvos.

import { api, type Project, type ScriptSummary } from "../store";
import { setTitle } from "../layout";
import { go } from "../router";
import { btn, empty, fail, field, fmtDate, h, statusChip, toast } from "../ui";
import { projectPairs, selectOptions } from "./shared";

const EXAMPLE = "[s1] Bom dia a todos. Hoje vamos falar sobre o estúdio de voz local.\n[s2] E eu conto como funciona a geração em um único arquivo.\n[s1] Vamos começar pela escolha das vozes.";

export async function render(view: HTMLElement) {
  setTitle("");
  const [scripts, projects] = await Promise.all([api.scripts.list(), api.projects.list()]);

  const name = h("input", { type: "text", placeholder: "Ex.: Diálogo de abertura" });
  const project = selectOptions(projectPairs(projects as Project[]), "");
  const text = h("textarea", { class: "editor", value: EXAMPLE });
  const pause = h("input", { type: "number", min: 0, max: 5000, step: 50, value: "300" });

  view.append(
    h("div", { class: "page-head" }, h("div", {}, h("div", { class: "eyebrow", text: "diálogo" }), h("h2", { text: "Multi-falante" }))),
    h("p", {
      class: "hint",
      text: "Escreva um roteiro com marcadores [s1], [s2]…, escolha uma voz por personagem e gere um único WAV na ordem das falas.",
    }),
    h(
      "div",
      { class: "split" },
      h(
        "section",
        { class: "card grow" },
        h("h3", { text: "+ Novo roteiro" }),
        h("div", { class: "grid-2" }, field("Nome do roteiro", name), field("Projeto", project)),
        field("Roteiro", text),
        h("div", { class: "row spread" }, field("Pausa padrão (ms)", pause), btn("Criar e revisar", () => void create(), { class: "primary" })),
      ),
      h(
        "aside",
        { class: "card side-col" },
        h("h3", { text: "Como escrever" }),
        h(
          "ul",
          { class: "hint list-bullets" },
          h("li", { text: "Cada fala começa com [s1], [s2] etc." }),
          h("li", { text: "[s1] e [s1] são o mesmo slot." }),
          h("li", { text: "Linha sem marcador continua a fala anterior." }),
          h("li", { text: "Use ao menos dois slots." }),
          h("li", { text: "Máximo de 1.200 caracteres por fala." }),
        ),
      ),
    ),
    h(
      "section",
      { class: "section" },
      h("div", { class: "section-head" }, h("h3", { text: "Seus diálogos" })),
      scripts.length
        ? h("div", { class: "list" }, ...scripts.map((s) => row(s)))
        : empty("Nenhum roteiro ainda. O exemplo acima já está pronto para revisar."),
    ),
  );

  function row(s: ScriptSummary) {
    return h(
      "a",
      { class: "row-item link-row", href: `/multi/${s.id}`, "data-link": "" },
      h(
        "div",
        { class: "grow" },
        h("div", { class: "row" }, h("strong", { text: s.name }), statusChip(s.status)),
        h("div", {
          class: "row-meta",
          text: `${s.slotCount} slots · ${s.lineCount} falas · ${s.pendings ? `${s.pendings} pendências` : "pronto para gerar"} · ${fmtDate(s.createdAt)}`,
        }),
      ),
      h("span", { class: "hint", text: "abrir →" }),
    );
  }

  async function create() {
    if (!(name as HTMLInputElement).value.trim()) return toast("dê um nome ao roteiro", true);
    try {
      const script = await api.scripts.create({
        name: (name as HTMLInputElement).value.trim(),
        projectId: (project as HTMLSelectElement).value || null,
        defaultPauseMs: Number((pause as HTMLInputElement).value) || 300,
        text: (text as HTMLTextAreaElement).value,
      });
      go(`/multi/${script.id}`);
    } catch (e) {
      fail(e);
    }
  }
}
