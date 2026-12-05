// Peças reaproveitadas pelas telas (selects de voz/projeto, linha de áudio).

import { api, type AudioItem, type Project } from "../store";
import { play } from "../player";
import { clip, dlLink, fmtDate, fmtDur, h, iconBtn, kindLabel, plain } from "../ui";

export const selectOptions = (
  pairs: [string, string][],
  value: string,
  onchange?: (value: string) => void,
  label?: string,
) =>
  h(
    "select",
    {
      value,
      "aria-label": label,
      onchange: (e: Event) => onchange?.((e.target as HTMLSelectElement).value),
    },
    ...pairs.map(([v, l]) => h("option", { value: v }, l)),
  );

export const voicePairs = (
  voices: { id: string; name: string; lang?: string }[],
  noneLabel = "sem referência (voz padrão)",
): [string, string][] => [
  ["", noneLabel],
  ...voices.map((v) => [v.id, v.lang ? `${v.name} · ${v.lang}` : v.name] as [string, string]),
];

export const projectPairs = (projects: Project[]): [string, string][] => [
  ["", "Sem projeto"],
  ...projects.map((p) => [p.id, p.name] as [string, string]),
];

export function audioRow(item: AudioItem, queue: AudioItem[] = [item], onDelete?: () => void) {
  return h(
    "div",
    { class: "row-item" },
    h(
      "div",
      { class: "grow" },
      h("a", { class: "row-title", href: `/gerar/item/${item.id}`, "data-link": "" }, item.title),
      h(
        "div",
        { class: "row-meta" },
        `${kindLabel[item.kind] ?? item.kind} · ${fmtDate(item.createdAt)} · ${fmtDur(item.durMs)}`,
        item.meta?.voiceName ? ` · ${item.meta.voiceName}` : "",
      ),
    ),
    h(
      "div",
      { class: "row-actions" },
      iconBtn("▶", "ouvir", () =>
        play({
          audioId: item.id,
          title: item.title,
          sub: fmtDur(item.durMs),
          queue: queue.map((q) => ({ audioId: q.id, title: q.title, sub: fmtDur(q.durMs) })),
        }),
      ),
      dlLink(api.audios.wavUrl(item.id), `${plain(item.title).slice(0, 40) || "audio"}.wav`),
      onDelete
        ? iconBtn("×", "apagar", () => {
            if (!confirm(`Apagar “${clip(item.title, 60)}”?`)) return;
            void api.audios
              .remove(item.id)
              .then(onDelete)
              .catch(() => onDelete());
          })
        : null,
    ),
  );
}
