// Lotes: colar lista ou importar TXT/CSV/XLSX, revisar e gerar em sequência.

import { api, type Batch, type Project, type Voice } from "../store";
import { setTitle } from "../layout";
import { go } from "../router";
import { btn, empty, fail, field, fmtDate, h, modal, statusChip, toast } from "../ui";
import { projectPairs, selectOptions, voicePairs } from "./shared";

export async function render(view: HTMLElement) {
  setTitle("");
  const [projects, voices] = await Promise.all([api.projects.list(), api.voices.list()]);

  let query = "";
  let status = "";

  const linesBox = h("textarea", {
    class: "editor short",
    placeholder: "Primeira fala…\nSegunda fala…\nTerceira fala…",
  });
  const counter = h("span", { class: "hint", text: "0 falas prontas" });
  const syncCount = () => {
    const n = splitLines((linesBox as HTMLTextAreaElement).value).length;
    counter.textContent = `${n} fala${n === 1 ? "" : "s"} pronta${n === 1 ? "" : "s"}`;
  };
  linesBox.addEventListener("input", syncCount);

  const name = h("input", { type: "text", placeholder: "Ex.: Campanha de novembro" });
  const project = selectOptions(projectPairs(projects as Project[]), "");
  const voice = selectOptions(voicePairs(voices as Voice[], "Escolher por fala"), "");

  const createBtn = btn("Criar lote para revisão", () => void create(), { class: "primary wide" });

  view.append(
    h(
      "div",
      { class: "page-head" },
      h("div", {}, h("h2", { text: "Lotes" })),
    ),
    h("p", {
      class: "hint",
      text: "Produza várias falas independentes em sequência, revise antes de gerar e baixe os concluídos em um ZIP.",
    }),
    h(
      "div",
      { class: "split" },
      h(
        "section",
        { class: "card grow" },
        h("h3", { text: "Colar lista" }),
        field("Nome do lote", name),
        h("div", { class: "grid-2" }, field("Voz padrão", voice), field("Projeto", project)),
        field("Falas", linesBox, "uma fala por linha; linhas em branco são ignoradas"),
        h("div", { class: "row spread" }, counter, createBtn),
      ),
      h(
        "aside",
        { class: "side-col" },
        h(
          "div",
          { class: "card" },
          h("h3", { text: "Importar arquivo" }),
          h("p", { class: "hint", text: "TXT, CSV ou XLSX: você escolhe a coluna das falas antes de criar." }),
          h("input", {
            type: "file",
            accept: ".txt,.csv,.xlsx,.xls",
            "aria-label": "Importar lista de falas",
            onchange: (e: Event) => {
              const file = (e.target as HTMLInputElement).files?.[0];
              if (file) void importFile(file, linesBox, syncCount);
            },
          }),
        ),
        h(
          "div",
          { class: "card" },
          h("h3", { text: "Como funciona" }),
          h("p", { class: "hint", text: "O lote nasce como rascunho. Ao gerar, a fila processa uma fala por vez e salva cada áudio no acervo." }),
          h("p", { class: "hint", text: "Pode fechar a aba: a geração continua no servidor." }),
        ),
      ),
    ),

    h(
      "section",
      { class: "section" },
      h(
        "div",
        { class: "section-head" },
        h("h3", { text: "Seus lotes" }),
        h(
          "div",
          { class: "row" },
          h("input", {
            type: "search",
            placeholder: "Buscar lote…",
            "aria-label": "Buscar lote",
            oninput: (e: Event) => {
              query = (e.target as HTMLInputElement).value;
              void load();
            },
          }),
          selectOptions(
            [
              ["", "Todos os status"],
              ["rascunho", "Rascunhos"],
              ["gerando", "Gerando"],
              ["concluido", "Concluídos"],
              ["parcial", "Parciais"],
            ],
            status,
            (v) => {
              status = v;
              void load();
            },
            "Status do lote",
          ),
        ),
      ),
      h("div", { class: "list", id: "batch-list" }),
    ),
  );

  const list = view.querySelector("#batch-list") as HTMLElement;
  const load = async () => {
    const items = await api.batches.list({ q: query, status });
    list.replaceChildren(
      ...(items.length
        ? items.map((b) => row(b))
        : [empty("Nenhum lote ainda. Cole a lista acima e crie o primeiro.")]),
    );
  };

  syncCount();
  await load();

  function row(b: Batch) {
    const pct = b.total ? Math.round(((b.done + b.failed) / b.total) * 100) : 0;
    return h(
      "a",
      { class: "row-item link-row", href: `/lotes/${b.id}`, "data-link": "" },
      h(
        "div",
        { class: "grow" },
        h("div", { class: "row" }, h("strong", { text: b.name }), statusChip(b.status)),
        h("div", { class: "row-meta", text: `${b.done}/${b.total} concluídos${b.failed ? ` · ${b.failed} com falha` : ""} · ${fmtDate(b.createdAt)}` }),
        h("div", { class: "bar" }, h("span", { style: `width:${pct}%` })),
      ),
      h("span", { class: "hint", text: `${pct}% →` }),
    );
  }

  async function create() {
    const batchName = (name as HTMLInputElement).value.trim();
    const lines = splitLines((linesBox as HTMLTextAreaElement).value);
    if (!batchName) return toast("dê um nome ao lote", true);
    if (!lines.length) return toast("cole ao menos uma fala", true);
    try {
      const created = await api.batches.create({
        name: batchName,
        projectId: (project as HTMLSelectElement).value || null,
        defaultVoiceId: (voice as HTMLSelectElement).value || null,
        lines,
      });
      go(`/lotes/${created.id}`);
    } catch (e) {
      fail(e);
    }
  }
}

const splitLines = (text: string) =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

async function importFile(file: File, target: HTMLTextAreaElement, sync: () => void) {
  try {
    const rows = await readRows(file);
    if (!rows.length) return toast("arquivo sem linhas", true);

    const columns = rows[0]?.length ?? 1;
    const preview = (index: number) =>
      rows
        .slice(0, 3)
        .map((r) => String(r[index] ?? "").trim())
        .filter(Boolean)
        .join(" · ") || "(vazio)";

    const select = h(
      "select",
      { onchange: (e: Event) => previewNode.textContent = preview(Number((e.target as HTMLSelectElement).value)) },
      ...Array.from({ length: columns }, (_, i) => h("option", { value: String(i) }, `Coluna ${i + 1}`)),
    );
    const previewNode = h("p", { class: "hint", text: preview(0) });

    const close = modal(
      `Importar ${file.name}`,
      h("div", { class: "form" }, field("Coluna com as falas", select), previewNode, h("p", { class: "hint", text: `${rows.length} linha(s) no arquivo` })),
      [
        btn("cancelar", () => close(), { class: "ghost" }),
        btn("Usar esta coluna", () => {
          const index = Number((select as HTMLSelectElement).value);
          const lines = rows.map((r) => String(r[index] ?? "").trim()).filter(Boolean);
          if (!lines.length) return toast("essa coluna está vazia", true);
          target.value = lines.join("\n");
          sync();
          close();
          toast(`${lines.length} falas importadas`);
        }, { class: "primary" }),
      ],
    );
  } catch (e) {
    fail(e);
  }
}

async function readRows(file: File): Promise<(string | number)[][]> {
  if (/\.txt$/i.test(file.name)) {
    const text = await file.text();
    return text.split(/\r?\n/).filter((l) => l.trim()).map((l) => [l.trim()]);
  }
  // xlsx só entra no bundle quando alguém importa arquivo
  const XLSX = await import("xlsx");
  const wb = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: "array" });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json<(string | number)[]>(sheet, { header: 1, blankrows: false });
}
