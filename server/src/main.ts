// API do Speech Studio: HTTP puro (node:http) + rotas por regex.
// Sem CORS: em dev o Vite faz proxy de /api; em produção o mesmo host serve a UI.

import { createServer, type IncomingMessage } from "node:http";
import { HttpError, isBinary, type Ctx, type Route } from "./http.ts";
import { audioRoutes } from "./routes/audios.ts";
import { batchRoutes } from "./routes/batches.ts";
import { miscRoutes } from "./routes/misc.ts";
import { scriptRoutes } from "./routes/scripts.ts";
import { voiceRoutes } from "./routes/voices.ts";

const routes: Route[] = [
  ...miscRoutes,
  ...voiceRoutes,
  ...audioRoutes,
  ...batchRoutes,
  ...scriptRoutes,
];

const PORT = Number(process.env.PORT || 8787);
const MAX_BODY = 32 * 1024 * 1024; // referência de voz e WAV chegam em base64

function readBody(req: IncomingMessage, res: Ctx["res"]) {
  return new Promise<unknown>((resolve, reject) => {
    req.on("error", (e) => reject(e));

    // content-length declarado: recusa antes de ler/guardar os 32 MiB
    const declared = Number(req.headers["content-length"] || 0);
    if (declared > MAX_BODY) {
      req.resume();
      reject(new HttpError(413, "corpo grande demais"));
      return;
    }

    let size = 0;
    let tooLarge = false;
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => {
      if (tooLarge) return;
      size += chunk.length;
      if (size > MAX_BODY) {
        tooLarge = true;
        chunks.length = 0;
        // não destrói o socket: o handler precisa enviar o 413 antes de fechar
        reject(new HttpError(413, "corpo grande demais"));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (tooLarge) return;
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw) return resolve(null);
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new HttpError(400, "json inválido"));
      }
    });
    void res;
  });
}

const send = (res: Ctx["res"], status: number, payload: unknown) => {
  const text = JSON.stringify(payload ?? {});
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "content-length": Buffer.byteLength(text) });
  res.end(text);
};

const server = createServer(async (req, res) => {
  const started = Date.now();
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

  try {
    // uma página de outro site não pode disparar escrita na api local (o corpo é JSON
    // em requisição simples, então o navegador manda sem preflight)
    if (req.method !== "GET" && req.headers["sec-fetch-site"] === "cross-site") {
      throw new HttpError(403, "origem não permitida");
    }

    if (!url.pathname.startsWith("/api/")) throw new HttpError(404, "só /api/* neste servidor");

    const method = req.method || "GET";
    let matched: { route: Route; params: Record<string, string> } | null = null;
    let allowed = false;
    for (const route of routes) {
      const m = route.path.exec(url.pathname);
      if (!m) continue;
      if (route.method !== method) {
        allowed = true;
        continue;
      }
      matched = { route, params: m.groups ?? {} };
      break;
    }
    if (!matched) throw new HttpError(allowed ? 405 : 404, allowed ? "método não permitido" : "rota não existe");

    const body = ["POST", "PATCH", "PUT"].includes(method) ? await readBody(req, res) : null;
    const out = await matched.route.run({ req, res, url, body, params: matched.params });

    if (isBinary(out)) {
      res.writeHead(200, {
        "content-type": out.mime,
        "content-length": out.bytes.length,
        ...(out.name ? { "content-disposition": `inline; filename="${out.name}"` } : {}),
      });
      res.end(out.bytes);
    } else if (out === undefined) {
      // rota que já respondeu por conta própria (download em streaming)
      if (!res.headersSent) {
        res.writeHead(204);
        res.end();
      }
    } else {
      send(res, res.statusCode === 200 ? 200 : res.statusCode, out);
    }
    console.log(`${method} ${url.pathname} ${res.statusCode} ${Date.now() - started}ms`);
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    const message = e instanceof Error ? e.message : String(e);
    if (status >= 500) console.error(`${req.method} ${url.pathname} —`, e);
    else console.log(`${req.method} ${url.pathname} ${status} ${message}`);
    if (!res.headersSent) send(res, status, { error: message });
    else res.end();
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`[api] Speech Studio em http://0.0.0.0:${PORT} (motor: ${process.env.TTS_URL || "http://127.0.0.1:8080"})`);
});

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    server.close(() => process.exit(0));
  });
}
