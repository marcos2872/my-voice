// Router mínimo: rotas por regex sobre location.pathname, sem dependência.

import { h } from "./ui";

export type Render = (
  view: HTMLElement,
  params: Record<string, string>,
  query: URLSearchParams,
) => void | Promise<void> | (() => void) | Promise<() => void>;

export type Entry = { path: RegExp; render: Render };

let routes: Entry[] = [];
let cleanup: (() => void) | null = null;
let view: HTMLElement | null = null;
let onNavigate: ((path: string) => void) | null = null;

export function setRoutes(list: Entry[], hooks: { view: HTMLElement; onNavigate: (path: string) => void }) {
  routes = list;
  view = hooks.view;
  onNavigate = hooks.onNavigate;
}

export async function renderRoute() {
  if (!view) return;
  const path = location.pathname.replace(/\/+$/, "") || "/";
  cleanup?.();
  cleanup = null;
  view.textContent = "";
  onNavigate?.(path);
  document.body.dataset.busy = "1";
  view.setAttribute("aria-busy", "true");

  try {
    for (const entry of routes) {
      const m = entry.path.exec(path);
      if (!m) continue;
      try {
        const result = await entry.render(view, m.groups ?? {}, new URLSearchParams(location.search));
        if (typeof result === "function") cleanup = result;
      } catch (e) {
        view.append(
          h(
            "div",
            { class: "card error-card", role: "alert" },
            h("strong", { text: "Não consegui abrir esta tela" }),
            h("p", { class: "hint", text: e instanceof Error ? e.message : String(e) }),
            h("button", { type: "button", class: "btn", onclick: () => void renderRoute() }, "Tentar de novo"),
          ),
        );
      }
      return;
    }

    view.append(h("div", { class: "card" }, h("strong", { text: "Página não encontrada" }), h("p", { class: "hint", text: path })));
  } finally {
    delete document.body.dataset.busy;
    view.removeAttribute("aria-busy");
  }
}

export function go(path: string, replace = false) {
  if (replace) history.replaceState({}, "", path);
  else history.pushState({}, "", path);
  void renderRoute();
}

export function start() {
  if (typeof window === "undefined") return;
  window.addEventListener("popstate", () => void renderRoute());
  document.addEventListener("click", (e) => {
    const anchor = (e.target as HTMLElement | null)?.closest?.("a[data-link]") as HTMLAnchorElement | null;
    if (!anchor) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || anchor.target === "_blank") return;
    e.preventDefault();
    go(anchor.getAttribute("href") || "/");
  });
  void renderRoute();
}
