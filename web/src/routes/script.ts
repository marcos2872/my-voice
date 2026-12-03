// Revisão do roteiro multi-falante: vozes por slot, pausas e prévia por fala.

import { api, type Script } from "../store";
import { setTitle } from "../layout";
import { go } from "../router";
import { previewUrl } from "../gen";
import { play, playUrl } from "../player";
import {
  btn,
  clip,
  fail,
  field,
  h,
  iconBtn,
  toast,
} from "../ui";
import { selectOptions, voicePairs } from "./shared";

export async function render(view: HTMLElement, params: Record<string, string>) {
  setTitle("");
  let script = await api.scripts.get(params.id);
  let generating = false;

  const head = h("div", { class: "page-head" });
  const slotsBox = h("div", { class: "card side-col" });
  const linesHost = h("div", { class: "list" });
  const editor = h("textarea", { class: "editor short", value: toText(script) });

  view.append(
    head,
    h(
      "div",
      { class: "split" },
      h(
        "section",
        { class: "card grow" },
        h("div", { class: "section-head" }, h("h3", { text: "Roteiro" }), h("span", { class: "hint", text: "use [s1], [s2]…; linha sem marcador continua a fala anterior" })),
        editor,
        h("div", { class: "row" }, btn("Salvar roteiro", () => void saveText(), { class: "ghost" })),
        h("div", { class: "section-head" }, h("h3", { text: "Falas" }), h("span", { class: "hint", text: "pausa por fala sobrepõe a pausa padrão" })),
        linesHost,
      ),
      slotsBox,
    ),
  );

  paint();

  const timer = window.setInterval(() => {
    if (!generating) return;
    void api.scripts
      .get(script.id)
      .then((fresh) => {
        const done = fresh.audioId !== script.audioId || Boolean(fresh.lastError);
        if (done) generating = false;
        script = fresh;
        paint();
      })
      .catch(() => undefined);
  }, 2000);

  return () => clearInterval(timer);

  function paint() {
    const pending = script.pendings.length;
    head.replaceChildren(
      h(
        "div",
        {},
        h("div", { class: "eyebrow", text: "roteiro multi-falante" }),
        h("h2", { text: script.name }),
        h(
          "p",
          { class: "hint" },
          `${script.lines.length} falas · ${Object.keys(script.slots).length} slots · pausa padrão ${script.defaultPauseMs} ms`,
        ),
      ),
      h(
        "div",
        { class: "row" },
        script.audioId
          ? btn("▶ Último áudio", () => play({ audioId: script.audioId!, title: script.name }), { class: "ghost" })
          : null,
        btn(generating ? "gerando…" : "Gerar áudio", () => void generate(), { class: "primary", disabled: pending > 0 || generating }),
        h("a", { class: "btn ghost", href: "/multi", "data-link": "" }, "voltar"),
        btn("Excluir", () => void remove(), { class: "ghost danger" }),
      ),
    );

    const slotChildren: (Node | null)[] = [
      h("h3", { text: "Falantes" }),
      field(
        "Pausa padrão entre falas (ms)",
        h("input", {
          type: "number",
          min: 0,
          max: 5000,
          step: 50,
          value: String(script.defaultPauseMs),
          onchange: (e: Event) => void saveSlots({}, Number((e.target as HTMLInputElement).value)),
        }),
      ),
      ...Object.entries(script.slots).map(([slot, cfg]) => slotCard(slot, cfg)),
      pending ? h("p", { class: "hint error", text: `${pending} fala(s) sem voz — escolha a voz de cada slot.` }) : null,
      script.lastError ? h("p", { class: "hint error", text: script.lastError }) : null,
    ];
    slotsBox.replaceChildren(...slotChildren.filter((n): n is Node => Boolean(n)));

    linesHost.replaceChildren(
      ...script.lines.map((line, index) =>
        h(
          "div",
          { class: "row-item" },
          h("span", { class: "line-no", text: String(index + 1).padStart(2, "0") }),
          h("span", { class: "tag", text: (line.slot || "—").toUpperCase() }),
          h(
            "div",
            { class: "grow" },
            h("div", { class: "row-title", text: line.text }),
            script.pendings.includes(line.lineNo) ? h("div", { class: "hint error", text: "slot sem voz" }) : null,
          ),
          h("input", {
            type: "number",
            class: "pause-input",
            min: 0,
            max: 5000,
            step: 50,
            value: String(line.pauseMs ?? script.defaultPauseMs),
            title: "pausa depois desta fala (ms)",
            onchange: (e: Event) => void savePause(line.id, Number((e.target as HTMLInputElement).value)),
          }),
          iconBtn("▶", "prévia desta fala", () => void preview(line.slot, line.text)),
        ),
      ),
    );
  }

  function slotCard(slot: string, cfg: { voiceId?: string; displayName?: string }) {
    const voice = selectOptions(voicePairs(script.voices ?? [], "Escolher voz"), cfg.voiceId ?? "", (v) => {
      void saveSlots({ ...script.slots, [slot]: { ...cfg, voiceId: v || undefined } });
    });
    const display = h("input", {
      type: "text",
      value: cfg.displayName ?? "",
      placeholder: "nome de exibição",
      onchange: (e: Event) => void saveSlots({ ...script.slots, [slot]: { ...cfg, displayName: (e.target as HTMLInputElement).value } }),
    });
    return h(
      "div",
      { class: "slot" },
      h("strong", { text: slot.toUpperCase() }),
      field("Voz", voice),
      field("Nome de exibição", display),
    );
  }

  async function saveSlots(slots: Record<string, { voiceId?: string; displayName?: string }>, pause?: number) {
    try {
      script = await api.scripts.update(script.id, {
        slots,
        ...(pause !== undefined ? { defaultPauseMs: pause } : {}),
      });
      paint();
    } catch (e) {
      fail(e);
    }
  }

  async function savePause(lineId: string, ms: number) {
    try {
      script = await api.scripts.update(script.id, { pauses: { [lineId]: ms } });
      paint();
    } catch (e) {
      fail(e);
    }
  }

  async function saveText() {
    try {
      script = await api.scripts.update(script.id, { text: (editor as HTMLTextAreaElement).value });
      (editor as HTMLTextAreaElement).value = toText(script);
      paint();
      toast("roteiro salvo");
    } catch (e) {
      fail(e);
    }
  }

  async function preview(slot: string, text: string) {
    const voiceId = script.slots[slot]?.voiceId;
    if (!voiceId) return toast(`escolha a voz do slot ${slot || "—"}`, true);
    try {
      const url = await previewUrl({ text, voiceId });
      playUrl(url, script.name, `prévia · ${slot.toUpperCase()}`);
    } catch (e) {
      fail(e);
    }
  }

  async function generate() {
    try {
      generating = true;
      await api.scripts.generate(script.id);
      paint();
      toast("roteiro na fila");
    } catch (e) {
      generating = false;
      fail(e);
    }
  }

  async function remove() {
    if (!confirm(`Excluir o roteiro “${clip(script.name, 50)}”? O áudio já gerado continua no acervo.`)) return;
    await api.scripts.remove(script.id);
    toast("roteiro excluído");
    go("/multi");
  }
}

const toText = (script: Script) =>
  script.lines.map((line) => `${line.slot ? `[${line.slot}] ` : ""}${line.text}`).join("\n");
