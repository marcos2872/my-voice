# Componentes

## Front (`web/src/`)

| Módulo | Arquivo | Categoria | Responsabilidade |
|---|---|---|---|
| bootstrap | `main.ts` | entrada | Monta a casca, registra as 12 rotas, inicia o router e a migração |
| casca | `layout.ts` | módulo | Sidebar, cabeçalho, botão Nova criação, `setTitle`/`setActive`, ping da api |
| router | `router.ts` | módulo | Match por regex, `go()`, interceptação de `data-link`, limpeza de tela |
| UI | `ui.ts` | módulo | `h()` (elemento), `field`, `modal`, `toast`, `chip`, `statusChip`, formatadores |
| API client | `store.ts` | módulo | `api.*` tipado (vozes, áudios, lotes, roteiros, projetos, prefs), `voiceReference` |
| geração | `gen.ts` | módulo | Divide o texto, chama o motor, junta PCM e devolve **um** WAV |
| divisão | `split.ts` | módulo | `splitText()` — cortes ≤ 600 chars, fim de frase > espaço |
| entrega | `delivery.ts` | módulo | Estilos/tons/velocidades → control tokens; `prefixFor`, `prefixForSpeed`, `gaps` |
| catálogo de tags | `tokens.ts` | módulo | Emoções (21), estilos (3), sfx (9), prosódia e presets |
| contorno do motor | `engine-body.ts` | módulo | `engineBody()`: payload para `audiocpp` e `sglang` (importado também pelo server) |
| cliente HTTP do motor | `api.ts` | módulo | `generate()` (WAV via fetch), `health()`, `ENGINE`/`MODEL_ID` do env |
| WAV | `wav.ts` | módulo | `encodeWav`, `pcmFromWav`, `sampleRateOf`, `int16`, `isRiff` |
| player | `player.ts` | módulo | Um `<audio>`, fila de faixas, prev/next, `playUrl` (prévia em blob) |
| migração | `migrate.ts` | módulo | Importa uma vez o histórico antigo do IndexedDB, com flag em `localStorage` |
| telas | `routes/*.ts` | páginas | Uma por rota (ver [Rotas](routes.md)) |

### Telas (dependências relevantes)

| Tela | Usa |
|---|---|
| `gerar` | `gen`, `delivery`, `tokens`, `player`, `store`, `shared` |
| `voz` | `gen` (prévia), `player`, `shared` |
| `vozes` | `store`, `ui` (modal), `wav` (`encodeWav` da gravação) |
| `lote` | `delivery.speeds`, `player`, `store` (+ polling) |
| `script` | `gen.previewUrl`, `player`, `store` (+ polling) |
| `audio` | `gen` (regenerar/ajustes), `player`, `store` |

## Server (`server/src/`)

| Módulo | Arquivo | Categoria | Responsabilidade |
|---|---|---|---|
| entrada | `main.ts` | entrada | `node:http`, leitura de corpo (JSON, 32 MiB), dispatch por método+regex, erros |
| HTTP | `http.ts` | módulo | `Ctx`, `HttpError`, `binary`, `route`, helpers de validação |
| banco | `db.ts` | módulo | `node:sqlite`, schema, queries (`all`/`get`/`run`), `pruneAudios`, prefs |
| arquivos | `files.ts` | módulo | Grava/lê WAV por versão, amostra de voz, cache de MP3, data URL ↔ bytes |
| motor | `engine.ts` | módulo | `synth()` (WAV único) e `engineHealth()` sobre `/v1/audio/speech` |
| fila | `queue.ts` | módulo | 1 worker, prioridade `multi > line > batch`, grava áudio/versão, concatena multi |
| WAV | `wav.ts` | módulo | `parseWav`, `encodeWav`, `concat`, `silence`, `durationMs` |
| MP3 | `mp3.ts` | módulo | `wavToMp3` (lamejs) com cache em disco |
| roteiro | `script.ts` | módulo | `parseScript()` (`[s1]`, continuação de linha, marcador inválido) |
| rotas | `routes/*.ts` | endpoints | `misc`, `voices`, `audios`, `batches`, `scripts` — ver [API](api.md) |

## Contratos internos

| Função | Módulo | Assinatura resumida |
|---|---|---|
| `synthesize` | `web/src/gen.ts` | `(input: GenInput) => Promise<{ wav: Blob; ms: number; chunks: number }>` |
| `previewUrl` | `web/src/gen.ts` | `(input: GenInput) => Promise<string>` (blob URL) |
| `splitText` | `web/src/split.ts` | `(text: string, max = 600) => string[]` |
| `prefixFor` | `web/src/delivery.ts` | `(delivery: Partial<Delivery>) => string` (tokens colados) |
| `engineBody` | `web/src/engine-body.ts` | `(engine, modelId, req, stream) => Record<string, unknown>` |
| `play` / `playUrl` | `web/src/player.ts` | faixa do acervo / URL de prévia |
| `saveGenerated` | `server/src/queue.ts` | Cria áudio + versão + arquivo e devolve `{ audioId, versionId, durMs }` |
| `addVersion` | `server/src/queue.ts` | Nova versão e marca como atual |
| `enqueue` | `server/src/queue.ts` | `(kind: "multi" \| "line" \| "batch", id: string)` |
| `synth` | `server/src/engine.ts` | `(opts: SynthOpts) => Promise<Buffer>` (WAV) |
| `parseScript` | `server/src/script.ts` | `(text: string) => Plate[]`, lança em marcador inválido |

## Dependências externas

| Dependência | Onde | Por quê | Entra no bundle? |
|---|---|---|---|
| `vite` | `web` (dev) | dev server, HMR, build | não |
| `typescript` | `web`, `server` (dev) | checagem (`tsc --noEmit`) | não |
| `xlsx` | `web` | importar CSV/XLSX no lote | sim, **import dinâmico** (chunk de ~429 KB) |
| `fflate` | `server` | ZIP do lote (`zipSync`) | não |
| `@breezystack/lamejs` | `server` | WAV → MP3 | não |

Runtime do servidor: Node 24 com *type stripping* (roda `.ts` direto, sem build).
`node:sqlite` e `node:http` são nativos — não há dependência de banco.
