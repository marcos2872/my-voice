// Preferências: formato padrão, retenção do acervo e estado do motor.

import { api } from "../store";
import { LICENSE, setTitle } from "../layout";
import { btn, field, fmtDate, h, toast } from "../ui";
import { selectOptions } from "./shared";

export async function render(view: HTMLElement) {
  setTitle("");
  const [prefs, health] = await Promise.all([api.prefs.get(), api.health().catch(() => null)]);

  const format = selectOptions(
    [
      ["wav", "WAV (sem perdas)"],
      ["mp3", "MP3 (menor)"],
    ],
    prefs.defaultFormat,
  );
  const limit = h("input", { type: "number", min: 10, max: 5000, step: 10, value: String(prefs.historyLimit) });
  const status = h("span", { class: "muted", text: "" });

  view.append(
    h("div", { class: "page-head" }, h("div", {}, h("div", { class: "eyebrow", text: "sistema" }), h("h2", { text: "Preferências" }))),
    h(
      "div",
      { class: "split" },
      h(
        "section",
        { class: "card grow" },
        h("h3", { text: "Saída e acervo" }),
        field("Formato padrão dos downloads", format, "os botões WAV e MP3 continuam disponíveis em cada áudio"),
        field("Manter no máximo", limit, "áudios no acervo; os mais antigos saem com seus arquivos"),
        h(
          "div",
          { class: "row" },
          btn("Salvar preferências", () => void save(), { class: "primary" }),
          status,
        ),
      ),
      h(
        "aside",
        { class: "side-col" },
        h(
          "div",
          { class: "card" },
          h("h3", { text: "Backend e motor" }),
          health
            ? h(
                "div",
                {},
                line("API", "online"),
                line("motor", health.engine.ok ? health.engine.detail : `offline (${health.engine.detail})`),
                line("modelo", `${health.engine.id} · ${health.engine.model}`),
                line("endereço", health.engine.url),
                line("fila", health.queue.busy ? `gerando (${health.queue.pending} pendentes)` : "livre"),
                line("acervo", `${health.counts.audios} áudios · ${health.counts.voices} vozes`),
              )
            : h("p", { class: "hint", text: "API fora do ar." }),
          btn("Testar conexão", () => void api.health().then((x) => toast(x.engine.ok ? "motor online" : `motor offline: ${x.engine.detail}`, !x.engine.ok)).catch(() => toast("API offline", true)), { class: "ghost" }),
        ),
        h("div", { class: "card" }, h("h3", { text: "Licença" }), h("p", { class: "hint", text: LICENSE }), h("p", { class: "hint", text: `Interface · ${fmtDate(Date.now())}` })),
      ),
    ),
  );

  async function save() {
    try {
      await api.prefs.put({
        defaultFormat: (format as HTMLSelectElement).value as "wav" | "mp3",
        historyLimit: Number((limit as HTMLInputElement).value),
      });
      status.textContent = "salvo";
      toast("preferências salvas");
    } catch (e) {
      status.className = "error";
      status.textContent = (e as Error).message;
    }
  }
}

const line = (label: string, value: string) =>
  h("div", { class: "profile-line" }, h("span", { class: "hint", text: label }), h("span", { text: value }));
