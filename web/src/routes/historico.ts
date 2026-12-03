// Histórico: todo áudio gerado, com filtro por tipo, projeto e busca.

import { api, type Project } from "../store";
import { setTitle } from "../layout";
import { empty, h } from "../ui";
import { audioRow, projectPairs, selectOptions } from "./shared";

export async function render(view: HTMLElement, _params: Record<string, string>, query: URLSearchParams) {
  setTitle("");
  const [projects] = await Promise.all([api.projects.list()]);
  let kind = "";
  let projectId = query.get("project") ?? "";
  let text = "";

  const list = h("div", { class: "list" });
  const count = h("span", { class: "hint", text: "" });

  const load = async () => {
    const items = await api.audios.list({ kind, projectId, q: text, limit: 100 });
    count.textContent = `${items.length} áudio${items.length === 1 ? "" : "s"}`;
    list.replaceChildren(
      ...(items.length
        ? items.map((item) => audioRow(item, items, () => void load()))
        : [empty("Nada por aqui com esses filtros.")]),
    );
  };

  view.append(
    h("div", { class: "page-head" }, h("div", {}, h("div", { class: "eyebrow", text: "acervo" }), h("h2", { text: "Histórico" })), count),
    h(
      "div",
      { class: "toolbar" },
      h("input", {
        type: "search",
        placeholder: "Buscar no título ou no texto",
        oninput: (e: Event) => {
          text = (e.target as HTMLInputElement).value;
          void load();
        },
      }),
      selectOptions(
        [
          ["", "Todos os tipos"],
          ["simples", "Gerados"],
          ["multi", "Multi-falante"],
          ["lote", "Lote"],
        ],
        kind,
        (v) => {
          kind = v;
          void load();
        },
      ),
      selectOptions(projectPairs(projects as Project[]), projectId, (v) => {
        projectId = v;
        void load();
      }),
    ),
    list,
  );

  await load();
}
