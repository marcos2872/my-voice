// Bootstrap: casca + rotas.

import { mount, setActive } from "./layout";
import { setRoutes, start } from "./router";
import { migrateLegacy } from "./migrate";
import { render as inicio } from "./routes/inicio";
import { render as gerar } from "./routes/gerar";
import { render as audio } from "./routes/audio";
import { render as vozes } from "./routes/vozes";
import { render as voz } from "./routes/voz";
import { render as historico } from "./routes/historico";
import { render as projetos } from "./routes/projetos";
import { render as preferencias } from "./routes/preferencias";
import { render as lotes } from "./routes/lotes";
import { render as lote } from "./routes/lote";
import { render as multi } from "./routes/multi";
import { render as script } from "./routes/script";

mount();

const view = document.getElementById("view");
if (view) {
  setRoutes(
    [
      { path: /^\/$/, render: inicio },
      { path: /^\/gerar$/, render: gerar },
      { path: /^\/gerar\/item\/(?<id>[\w-]+)$/, render: audio },
      { path: /^\/vozes$/, render: vozes },
      { path: /^\/vozes\/(?<id>[\w-]+)$/, render: voz },
      { path: /^\/lotes$/, render: lotes },
      { path: /^\/lotes\/(?<id>[\w-]+)$/, render: lote },
      { path: /^\/multi$/, render: multi },
      { path: /^\/multi\/(?<id>[\w-]+)$/, render: script },
      { path: /^\/historico$/, render: historico },
      { path: /^\/projetos$/, render: projetos },
      { path: /^\/preferencias$/, render: preferencias },
    ],
    { view, onNavigate: setActive },
  );
  start();
  void migrateLegacy();
}
