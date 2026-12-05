// Histórico: todo áudio gerado, com filtro por tipo, projeto e busca.

import { api, type Project } from "../store";
import { setTitle } from "../layout";
import { go } from "../router";
import { btn, empty, h } from "../ui";
import { audioRow, projectPairs, selectOptions } from "./shared";

export async function render(view: HTMLElement, _params: Record<string, string>, query: URLSearchParams) {
  setTitle("");
  const [projects] = await Promise.all([api.projects.list()]);
  let kind = query.get("kind") ?? "";
  let projectId = query.get("project") ?? "";
  let text = query.get("q") ?? "";

  const list = h("div", { class: "list" });
  const count = h("span", { class: "hint", text: "" });

  const load = async () => {
    const items = await api.audios.list({ kind, projectId, q: text, limit: 100 });
    count.textContent = `${items.length} áudio${items.length === 1 ? "" : "s"}`;
    const next = new URLSearchParams();
    if (text) next.set("q", text);
    if (kind) next.set("kind", kind);
    if (projectId) next.set("project", projectId);
    const qs = next.toString();
    history.replaceState(null, "", `/historico${qs ? `?${qs}` : ""}`);
    list.replaceChildren(
      ...(items.length
        ? items.map((item) => audioRow(item, items, () => void load()))
        : [
            h(
              "div",
              { class: "row" },
              empty("Nada por aqui com esses filtros."),
              btn("Limpar filtros", () => go("/historico"), { class: "ghost small" }),
            ),
          ]),
    );
  };

  view.append(
    h("div", { class: "page-head" }, h("div", {}, h("h2", { text: "Histórico" })), count),
    h(
      "div",
      { class: "toolbar" },
      h("input", {
        type: "search",
        placeholder: "Buscar no título ou no texto…",
        "aria-label": "Buscar no título ou no texto",
        value: text,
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
        "Tipo de áudio",
      ),
      selectOptions(
        projectPairs(projects as Project[]),
        projectId,
        (v) => {
          projectId = v;
          void load();
        },
        "Projeto",
      ),
    ),
    list,
  );

  await load();
}
