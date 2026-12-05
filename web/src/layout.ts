// Casca do app: sidebar, cabeçalho, área da rota e player fixo.

import { api } from "./store";
import { btn, h, modal } from "./ui";

const NAV: { group: string; items: { path: string; label: string; icon: string }[] }[] = [
  { group: "", items: [{ path: "/", label: "Início", icon: "⌂" }] },
  {
    group: "Estúdio",
    items: [
      { path: "/vozes", label: "Vozes", icon: "◍" },
      { path: "/gerar", label: "Gerar", icon: "≋" },
      { path: "/lotes", label: "Lotes", icon: "▤" },
      { path: "/multi", label: "Multi-falante", icon: "◑" },
    ],
  },
  {
    group: "Acervo",
    items: [
      { path: "/historico", label: "Histórico", icon: "↺" },
      { path: "/projetos", label: "Projetos", icon: "▣" },
    ],
  },
  { group: "Sistema", items: [{ path: "/preferencias", label: "Preferências", icon: "⚙" }] },
];

export const LICENSE =
  "Este áudio foi criado com o Higgs Audio da Boson AI — boson.ai/higgs-audio. Pesquisa e uso não comercial; produção exige licença comercial.";

let heading: HTMLElement | null = null;
let engineNode: HTMLElement | null = null;
let connNode: HTMLButtonElement | null = null;
let navNodes: { path: string; node: HTMLElement }[] = [];

export function mount() {
  const app = document.getElementById("app");
  if (!app) return;

  const nav = h("nav", { class: "nav" });
  for (const section of NAV) {
    if (section.group) nav.append(h("div", { class: "nav-group", text: section.group }));
    for (const item of section.items) {
      const link = h("a", { href: item.path, class: "nav-item", "data-link": "" }, h("span", { class: "ico", "aria-hidden": "true", text: item.icon }), item.label);
      navNodes.push({ path: item.path, node: link });
      nav.append(link);
    }
  }

  heading = h("h1", { class: "sr-only", text: "my-voice" });
  engineNode = h("span", { class: "badge", text: "" });
  connNode = h("button", { type: "button", class: "status", title: "testar conexão", onclick: () => void ping() }, "verificando…");

  const sidebar = h(
    "aside",
    { class: "sidebar" },
    h("a", { class: "brand", href: "/", "data-link": "" }, h("strong", { text: "my-voice", translate: "no" }), h("span", { text: "estúdio de voz" })),
    btn("+ Nova criação", () => newCreation(), { class: "ghost new" }),
    nav,
    h("div", { class: "sidebar-foot" }, h("span", { class: "hint", text: "Higgs TTS 3 · Boson AI" }), h("span", { class: "hint", text: "uso pessoal não comercial" })),
  );

  app.append(
    h("a", { class: "skip-link", href: "#view" }, "Pular para o conteúdo"),
    sidebar,
    h(
      "div",
      { class: "content" },
      h("header", { class: "topbar" }, heading, engineNode, h("div", { class: "topbar-right" }, connNode)),
      h("main", { id: "view", class: "view", tabindex: "-1" }),
    ),
    h("div", { id: "player-bar", class: "player-bar", hidden: true }),
    h("div", { id: "toast", class: "toast", role: "status", "aria-live": "polite", hidden: true }),
  );

  void ping();
  void api.health().then((h2) => {
    if (engineNode) engineNode.textContent = `${h2.engine.id} · ${h2.engine.model}`;
  }).catch(() => {
    if (engineNode) engineNode.textContent = "motor desconhecido";
  });
}

export function setTitle(title: string) {
  // as rotas chamam setTitle("") depois do setActive: o nome vem da navegação
  const label = title || titleFor(location.pathname.replace(/\/+$/, "") || "/");
  if (heading) heading.textContent = label || "my-voice";
  document.title = label ? `${label} · my-voice` : "my-voice · estúdio de voz";
}

export function setActive(path: string) {
  for (const item of navNodes) {
    const active = item.path === "/" ? path === "/" : path === item.path || path.startsWith(`${item.path}/`);
    item.node.classList.toggle("active", active);
    if (active) item.node.setAttribute("aria-current", "page");
    else item.node.removeAttribute("aria-current");
  }
  setTitle(titleFor(path));
}

const titleFor = (path: string) => {
  if (path === "/") return "";
  if (path.startsWith("/gerar")) return "Gerar";
  if (path.startsWith("/vozes")) return "Vozes";
  if (path.startsWith("/lotes")) return "Lotes";
  if (path.startsWith("/multi")) return "Multi-falante";
  if (path.startsWith("/historico")) return "Histórico";
  if (path.startsWith("/projetos")) return "Projetos";
  if (path.startsWith("/preferencias")) return "Preferências";
  return "";
};

async function ping() {
  if (!connNode) return;
  connNode.className = "status";
  connNode.textContent = "verificando…";
  try {
    const health = await api.health();
    const ok = health.engine.ok;
    connNode.className = `status ${ok ? "ok" : "bad"}`;
    connNode.textContent = ok
      ? `backend ok · motor ${health.engine.detail}${health.queue.pending ? ` · fila ${health.queue.pending}` : ""}`
      : `backend ok · motor offline (${health.engine.detail})`;
  } catch (e) {
    connNode.className = "status bad";
    connNode.textContent = `backend offline · ${e instanceof Error ? e.message : e}`;
  }
}

function newCreation() {
  const item = (path: string, label: string, hint: string) =>
    h("a", { class: "menu-item", href: path, "data-link": "", onclick: () => close() }, h("strong", { text: label }), h("span", { class: "hint", text: hint }));
  const body = h(
    "div",
    { class: "menu" },
    item("/gerar", "Áudio", "texto → voz, com voz e ajustes"),
    item("/lotes", "Lote", "várias falas, um arquivo por linha"),
    item("/multi", "Multi-falante", "diálogo com [s1] e [s2] em um WAV só"),
    item("/vozes", "Voz", "clone uma referência autorizada"),
  );
  const close = modal("Nova criação", body, [btn("fechar", () => close(), { class: "ghost" })]);
}
