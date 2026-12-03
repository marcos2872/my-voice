// Início: atalhos, últimos áudios, números do acervo.

import { api } from "../store";
import { LICENSE, setTitle } from "../layout";
import { empty, fmtDur, h } from "../ui";
import { audioRow } from "./shared";

export async function render(view: HTMLElement) {
  setTitle("");
  const [stats, recent, projects] = await Promise.all([
    api.stats(),
    api.audios.list({ limit: 8 }),
    api.projects.list(),
  ]);

  const quick = (href: string, title: string, text: string) =>
    h(
      "a",
      { class: "quick", href, "data-link": "" },
      h("strong", { text: title }),
      h("span", { class: "hint", text }),
    );

  view.append(
    h(
      "section",
      { class: "hero" },
      h("div", { class: "eyebrow", text: "estúdio local · Higgs TTS 3" }),
      h("h2", { class: "hero-title" }, "Do texto à voz, ", h("em", { text: "com presença." })),
      h("p", {
        class: "hero-sub",
        text: "Escolha a voz, cuide do texto e leve o áudio para onde precisar. Sem nuvem, sem conta, sem espera de upload.",
      }),
      h(
        "div",
        { class: "row" },
        h("a", { class: "btn primary", href: "/gerar", "data-link": "" }, "Gerar um áudio"),
        h("a", { class: "btn", href: "/vozes", "data-link": "" }, "Conhecer as vozes"),
      ),
    ),

    h(
      "section",
      { class: "section" },
      h("div", { class: "section-head" }, h("h3", { text: "Comece pelo que precisa" }), h("span", { class: "hint", text: "tudo processado localmente" })),
      h(
        "div",
        { class: "quick-grid" },
        quick("/gerar", "Gerar áudio", "Do texto a um WAV pronto, com voz e ritmo sob controle."),
        quick("/lotes", "Criar lote", "Várias falas em sequência, com revisão antes de gerar."),
        quick("/multi", "Criar multi-falante", "Diálogo com vozes diferentes em um único áudio."),
        quick("/vozes", "Criar voz", "Clone uma referência autorizada ou ouça uma voz salva."),
      ),
    ),

    h(
      "div",
      { class: "split" },
      h(
        "section",
        { class: "card grow" },
        h(
          "div",
          { class: "section-head" },
          h("h3", { text: "Seus últimos áudios" }),
          h("a", { class: "hint link", href: "/historico", "data-link": "" }, "ver histórico"),
        ),
        recent.length
          ? h("div", { class: "list" }, ...recent.map((item) => audioRow(item, recent)))
          : empty("Nenhum áudio por aqui ainda. Gere o primeiro e ele aparece nesta lista."),
      ),
      h(
        "aside",
        { class: "side-col" },
        h(
          "div",
          { class: "card stats" },
          stat(stats.audios, "áudios"),
          stat(stats.voices, "vozes"),
          stat(stats.projects, "projetos"),
          stat((stats.durMs / 60000).toFixed(0), "minutos de áudio"),
        ),
        projects.length
          ? h(
              "div",
              { class: "card" },
              h("h3", { text: "Projetos" }),
              ...projects.slice(0, 5).map((p) =>
                h(
                  "a",
                  { class: "link-line", href: `/historico?project=${p.id}`, "data-link": "" },
                  p.name,
                  h("span", { class: "hint", text: `${p.audios} áudios` }),
                ),
              ),
            )
          : null,
        h(
          "div",
          { class: "card" },
          h("strong", { text: "Nesta máquina" }),
          h("p", {
            class: "hint",
            text: "Seu texto e seus áudios não saem do computador: a interface fala com a API local, que chama o motor Higgs TTS 3.",
          }),
        ),
      ),
    ),

    h("footer", { class: "app-foot hint", text: LICENSE }),
  );
  void fmtDur;
}

const stat = (value: number | string, label: string) =>
  h("div", { class: "stat" }, h("strong", { text: String(value) }), h("span", { class: "hint", text: label }));
