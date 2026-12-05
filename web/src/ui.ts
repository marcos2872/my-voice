// Helpers de DOM/UI: sem framework, só o suficiente para não repetir boilerplate.

type Child = Node | string | number | null | undefined | false;
export type Props = Record<string, unknown>;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") node.className = String(value);
    else if (key === "text") node.textContent = String(value);
    else if (key === "html") node.innerHTML = String(value);
    else if (key === "dataset") Object.assign(node.dataset, value as Record<string, string>);
    else if (key.startsWith("on") && typeof value === "function") {
      node.addEventListener(key.slice(2).toLowerCase(), value as EventListener);
    } else if (key in node && key !== "list" && key !== "form") {
      (node as unknown as Record<string, unknown>)[key] = value;
    } else {
      node.setAttribute(key, String(value));
    }
  }
  add(node, ...children);
  // <select>.value só vale depois de existirem as <option>
  if (tag === "select" && typeof props.value === "string") (node as HTMLSelectElement).value = props.value;
  return node;
}

export function add(host: Node, ...children: Child[]) {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    host.appendChild(typeof child === "string" || typeof child === "number" ? document.createTextNode(String(child)) : child);
  }
  return host;
}

export const clear = (node: Element) => {
  node.textContent = "";
  return node;
};

export const fmtDur = (ms: number) => (ms > 0 ? `${(ms / 1000).toFixed(1)}s` : "—");

export const fmtDate = (ms: number) =>
  ms ? new Date(ms).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—";

export const fmtDay = (ms: number) => (ms ? new Date(ms).toLocaleDateString("pt-BR") : "—");

export const clip = (s: string, n = 90) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export const plain = (s: string) => s.replace(/<\|[^|]+\|>/g, "").replace(/\s+/g, " ").trim();

export const slug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase()
    .slice(0, 40) || "audio";

let toastTimer = 0;
export function toast(message: string, error = false) {
  const node = document.getElementById("toast");
  if (!node) return;
  node.setAttribute("aria-live", error ? "assertive" : "polite");
  node.textContent = message;
  node.className = `toast${error ? " bad" : ""}`;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    node.hidden = true;
  }, error ? 6000 : 3200);
}

export const fail = (e: unknown) => toast(e instanceof Error ? e.message : String(e), true);

export async function guard<T>(run: () => Promise<T>): Promise<T | null> {
  try {
    return await run();
  } catch (e) {
    fail(e);
    return null;
  }
}

export function field(label: string, control: HTMLElement, hint?: string) {
  // campos de texto deste app não são credenciais nem endereços: evita o gerenciador de senhas
  if (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) {
    control.setAttribute("autocomplete", "off");
  }
  return h("label", { class: "field" }, h("span", { class: "label", text: label }), control, hint ? h("span", { class: "hint", text: hint }) : null);
}

export const empty = (text: string) => h("p", { class: "empty", text });

export const chip = (text: string, tone?: "ok" | "warn" | "bad" | "muted") =>
  h("span", { class: `chip tag${tone ? ` ${tone}` : ""}`, text });

export const btn = (text: string, onClick: () => void, opts: { class?: string; title?: string; disabled?: boolean } = {}) =>
  h("button", { type: "button", class: opts.class ?? "", title: opts.title ?? text, onclick: onClick, disabled: opts.disabled ?? false }, text);

export const iconBtn = (icon: string, title: string, onClick: (e: MouseEvent) => void) =>
  h("button", { type: "button", class: "icon", title, "aria-label": title, onclick: onClick }, icon);

export const dlLink = (href: string, name: string, text = "↓") =>
  h("a", { class: "icon", href, download: name, title: `baixar ${name}`, "aria-label": `baixar ${name}` }, text);

export function modal(title: string, body: HTMLElement, actions: HTMLElement[]) {
  const wrap = h("div", { class: "modal-backdrop" });
  const previous = document.activeElement as HTMLElement | null;
  const close = () => {
    document.removeEventListener("keydown", onKey);
    wrap.remove();
    previous?.focus?.();
  };
  const card = h(
    "div",
    { class: "modal", role: "dialog", "aria-modal": "true", "aria-label": title },
    h("div", { class: "row spread" }, h("h3", { text: title }), iconBtn("×", "fechar", close)),
    body,
    h("div", { class: "row end" }, ...actions),
  );
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
      return;
    }
    if (e.key !== "Tab") return;
    const list = [
      ...card.querySelectorAll<HTMLElement>(
        'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
      ),
    ].filter((el) => !el.hidden);
    if (!list.length) return;
    const first = list[0];
    const last = list[list.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };
  document.addEventListener("keydown", onKey);
  wrap.append(card);
  wrap.addEventListener("click", (e) => {
    if (e.target === wrap) close();
  });
  document.body.append(wrap);
  (card.querySelector("input, select, textarea") as HTMLElement | null)?.focus();
  return close;
}

export const option = (value: string, label: string) => h("option", { value }, label);

export const kindLabel: Record<string, string> = {
  simples: "Gerado",
  multi: "Multi-falante",
  lote: "Lote",
};

export const statusChip = (status: string) => {
  const map: Record<string, [string, "ok" | "warn" | "bad" | "muted"]> = {
    concluido: ["concluído", "ok"],
    pendente: ["pendente", "muted"],
    gerando: ["gerando", "warn"],
    falha: ["falha", "bad"],
    rascunho: ["rascunho", "muted"],
    parcial: ["parcial", "warn"],
    pronto: ["pronto para gerar", "ok"],
    pendencias: ["pendências", "warn"],
    ignorado: ["ignorado", "muted"],
  };
  const [label, tone] = map[status] ?? [status, "muted"];
  return chip(label, tone);
};
