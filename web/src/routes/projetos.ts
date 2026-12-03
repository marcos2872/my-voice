// Projetos: agrupar áudios, lotes e roteiros.

import { api } from "../store";
import { setTitle } from "../layout";
import { go } from "../router";
import { btn, empty, fail, field, h, modal, toast } from "../ui";

export async function render(view: HTMLElement) {
  setTitle("");
  const projects = await api.projects.list();
  const reload = () => go("/projetos", true);

  view.append(
    h(
      "div",
      { class: "page-head" },
      h("div", {}, h("div", { class: "eyebrow", text: "acervo" }), h("h2", { text: "Projetos" })),
      btn("+ Novo projeto", () => create(), { class: "primary" }),
    ),
    h("p", { class: "hint", text: "Excluir um projeto não apaga nada: os áudios, lotes e roteiros ficam sem projeto." }),
    projects.length
      ? h(
          "div",
          { class: "project-grid" },
          ...projects.map((p) =>
            h(
              "div",
              { class: "card project" },
              h("h3", { text: p.name }),
              h("p", { class: "hint", text: p.description || "Sem descrição." }),
              h("p", { class: "hint", text: `${p.audios} áudios · ${p.batches} lotes · ${p.scripts} roteiros` }),
              h(
                "div",
                { class: "row" },
                h("a", { class: "btn small", href: `/historico?project=${p.id}`, "data-link": "" }, "ver acervo"),
                btn("Editar", () => edit(p.id, p.name, p.description), { class: "ghost small" }),
                btn("Excluir", () => void remove(p.id, p.name), { class: "ghost small danger" }),
              ),
            ),
          ),
        )
      : empty("Nenhum projeto ainda. Crie um para organizar áudios, lotes e roteiros."),
  );

  function create() {
    const name = h("input", { type: "text", placeholder: "Ex.: Curso de inglês" });
    const description = h("input", { type: "text", placeholder: "para que serve este projeto" });
    const close = modal("Novo projeto", h("div", { class: "form" }, field("Nome", name), field("Descrição", description)), [
      btn("cancelar", () => close(), { class: "ghost" }),
      btn("Criar", () => void (async () => {
        try {
          await api.projects.create({ name: (name as HTMLInputElement).value.trim(), description: (description as HTMLInputElement).value });
          close();
          reload();
        } catch (e) {
          fail(e);
        }
      })(), { class: "primary" }),
    ]);
  }

  function edit(id: string, currentName: string, currentDescription: string) {
    const name = h("input", { type: "text", value: currentName });
    const description = h("input", { type: "text", value: currentDescription });
    const close = modal("Editar projeto", h("div", { class: "form" }, field("Nome", name), field("Descrição", description)), [
      btn("cancelar", () => close(), { class: "ghost" }),
      btn("Salvar", () => void (async () => {
        try {
          await api.projects.update(id, {
            name: (name as HTMLInputElement).value.trim() || currentName,
            description: (description as HTMLInputElement).value,
          });
          close();
          reload();
        } catch (e) {
          fail(e);
        }
      })(), { class: "primary" }),
    ]);
  }

  async function remove(id: string, name: string) {
    if (!confirm(`Excluir o projeto “${name}”? Os áudios continuam no acervo.`)) return;
    try {
      await api.projects.remove(id);
      toast("projeto excluído");
      reload();
    } catch (e) {
      fail(e);
    }
  }
}
