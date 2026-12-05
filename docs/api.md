# API

Servidor próprio em `server/`, montado em cima de `node:http` (41 handlers cobrindo 42
caminhos — `wav` e `mp3` compartilham o mesmo handler). Só atende `/api/*`
(qualquer outro caminho devolve `404`), fala JSON e não tem autenticação — é uma API
local. O `web` chega nela pelo proxy do Vite (`API_URL`, padrão `http://api:8787`).

- Corpo de requisição: JSON, limite de **32 MiB** (o WAV e a amostra de voz viajam em data URL).
- Respostas: JSON; `204` sem corpo para remoções.
- Erros: `{ "error": "mensagem" }` — ver [Erros](errors.md).
- IDs são strings opacas (`c…`), datas são epoch em milissegundos.

## Saúde e números

| Método | Caminho | Corpo / Query | Resposta | Erros |
|---|---|---|---|---|
| `GET` | `/api/health` | — | `{ ok, engine: { ok, detail, id, model, url }, queue: { busy, pending }, counts: { audios, voices } }` | `200` mesmo com motor offline (`engine.ok: false`) |
| `GET` | `/api/stats` | — | `{ audios, durMs, voices, projects, batches, scripts }` | — |

## Vozes

| Método | Caminho | Corpo / Query | Resposta | Erros |
|---|---|---|---|---|
| `GET` | `/api/voices` | `q`, `sort` (`updated`\|`created`\|`name`), `favorites=1`, `archived=1` | lista de vozes (padrão: não arquivadas) | — |
| `GET` | `/api/voices/{id}` | — | voz | `404` |
| `GET` | `/api/voices/{id}/ref` | — | **binário** da amostra (`audio/wav` etc.) | `404` |
| `POST` | `/api/voices` | `{ name, description?, lang?, ref, text?, consent? }` | voz criada | `400` nome vazio, `400` sem `ref`, `400` amostra > 8 MiB |
| `PATCH` | `/api/voices/{id}` | `{ name?, description?, lang?, refText?, seed?, favorite?, archived?, ref? }` | voz atualizada | `404`, `400` amostra grande |
| `POST` | `/api/voices/{id}/duplicate` | — | cópia `"… (cópia)"` com a mesma amostra | `404` |
| `DELETE` | `/api/voices/{id}` | — | `204`; apaga a amostra do disco, mantém o nome nos áudios já gerados | `404` |

`ref` é a amostra em data URL (`data:audio/wav;base64,…`). Só `consent: true` carimba
`consentAt`; omitido ou `false` grava `consentAt: null` (a UI manda a confirmação do
checkbox).

## Áudios e versões

| Método | Caminho | Corpo / Query | Resposta | Erros |
|---|---|---|---|---|
| `GET` | `/api/audios` | `kind`, `projectId` (ou `none`), `voiceId`, `q`, `limit` (60) | lista com a versão atual | — |
| `GET` | `/api/audios/{id}` | — | áudio + `versions[]` + `project` + `voice` | `404` |
| `POST` | `/api/audios` | `{ wav, text, kind?, title?, projectId?, voiceId?, meta?, params?, seed? }` | `{ id, versionId, durMs }` | `400` sem `wav` |
| `POST` | `/api/audios/{id}/versions` | `{ wav, kind: "geracao"\|"ajuste", params?, seed? }` | `{ id, durMs }` (vira a versão atual) | `404`, `400` sem `wav` |
| `PATCH` | `/api/audios/{id}` | `{ title?, projectId? }` | áudio atualizado | `404` |
| `DELETE` | `/api/audios/{id}` | — | `204`; apaga linhas e a pasta do áudio | `404` |
| `POST` | `/api/audios/{id}/versions/{vid}/current` | — | áudio atualizado | `404` |
| `GET` | `/api/audios/{id}/wav` | `version` (opcional) | **binário** `audio/wav` | `404` |
| `GET` | `/api/audios/{id}/mp3` | `version` (opcional) | **binário** `audio/mpeg` (cache em `data/audios/<id>/`) | `404` |

`meta` guarda o que a UI precisa sem nova coluna: `style`, `tone`, `speed`, `lang`,
`gapMs`, `chunks`, `voiceName`, e no multi `slots`/`pauseMs`. `params` fica por versão
(temperatura, top_p, top_k, max tokens, seed).

## Lotes

| Método | Caminho | Corpo / Query | Resposta | Erros |
|---|---|---|---|---|
| `GET` | `/api/batches` | `q`, `status` | lista com `total/done/failed/working/pending` e `status` derivado | — |
| `POST` | `/api/batches` | `{ name, projectId?, defaultVoiceId?, lines: (string \| { text, voiceId?, speed? })[] }` | lote (rascunho) | `400` sem nome, `400` sem falas |
| `GET` | `/api/batches/{id}` | — | lote + `lines[]` | `404` |
| `PATCH` | `/api/batches/{id}` | `{ name?, projectId?, defaultVoiceId?, applyDefaultVoice? }` | lote | `404` |
| `DELETE` | `/api/batches/{id}` | — | `204`; apaga falas e os áudios delas | `404` |
| `POST` | `/api/batches/{id}/lines` | `{ text, voiceId?, speed? }` | lista de falas | `404`, `400` fala vazia |
| `PATCH` | `/api/batches/{id}/lines/{lineId}` | `{ text?, voiceId?, speed? }` | lista de falas | `404` |
| `DELETE` | `/api/batches/{id}/lines/{lineId}` | — | lista de falas | `404` |
| `POST` | `/api/batches/{id}/lines/reorder` | `{ ids: string[] }` | lista de falas | `400` lista inválida |
| `POST` | `/api/batches/{id}/lines/{lineId}/regenerate` | — | lista de falas (fala na fila) | `404` |
| `POST` | `/api/batches/{id}/generate` | — | lote | `404`, `400` lote sem falas |
| `GET` | `/api/batches/{id}/zip` | — | **binário** `application/zip` (streaming) | `404` |

Editar texto/voz/velocidade de uma fala **descarta o áudio antigo** e volta a fala para
`pendente`. O `status` do lote é calculado, não armazenado:

| Condição | `status` |
|---|---|
| algum `gerando` | `gerando` |
| todas `concluido` | `concluido` |
| `done > 0` e nada pendente | `parcial` |
| `done = 0`, há `falha`, nada pendente | `falha` |
| resto | `rascunho` |

## Multi-falante

| Método | Caminho | Corpo / Query | Resposta | Erros |
|---|---|---|---|---|
| `GET` | `/api/scripts` | — | lista com `lineCount`, `slotCount`, `pendings`, `status` | — |
| `POST` | `/api/scripts` | `{ name, projectId?, defaultPauseMs?, slots?, text }` | roteiro detalhado | `400` sem nome, `400` marcador inválido, `400` fala vazia, `400` > 1.200 chars |
| `GET` | `/api/scripts/{id}` | — | `{ …roteiro, slots, lines[], pendings[], lastError, audioId, voices }` | `404` |
| `PATCH` | `/api/scripts/{id}` | `{ name?, projectId?, defaultPauseMs?, slots?, text?, pauses? }` | roteiro detalhado | `404`, `400` marcador inválido |
| `DELETE` | `/api/scripts/{id}` | — | `204` (o áudio gerado continua no acervo) | `404` |
| `POST` | `/api/scripts/{id}/generate` | — | `{ queued: true }` | `404`, `400` sem falas, `400` `faltam vozes: fala N` |

`slots` é um mapa `{ "s1": { "voiceId": "…", "displayName": "Bento" } }`.
`pauses` é um mapa `{ "<lineId>": 200 }` para sobrescrever a pausa padrão por fala.
Pausa é presa a `0…5000` ms. `POST` valida o texto antes de gravar: roteiro inválido não
devolve id nenhum.
O texto usa `[s1]`/`[s2]`; linha sem marcador continua a fala anterior.

## Projetos e preferências

| Método | Caminho | Corpo / Query | Resposta | Erros |
|---|---|---|---|---|
| `GET` | `/api/projects` | — | lista com `audios`, `batches`, `scripts` por projeto | — |
| `POST` | `/api/projects` | `{ name, description? }` | projeto | `400` sem nome |
| `PATCH` | `/api/projects/{id}` | `{ name?, description? }` | projeto | `404` |
| `DELETE` | `/api/projects/{id}` | — | `204`; áudios/lotes/roteiros **ficam sem projeto** | `404` |
| `GET` | `/api/prefs` | — | `{ historyLimit }` | — |
| `PUT` | `/api/prefs` | `{ historyLimit? }` | preferências | — |

`historyLimit` é preso ao intervalo `10…5000` e a poda roda a cada gravação de áudio
(avulsa ou da fila), apagando WAV e MP3 do áudio mais antigo.

## Contrato do motor (não é `/api`)

O motor fala a API OpenAI de áudio e é chamado direto pelo navegador (via proxy) e pela
fila da api. `web/src/engine-body.ts` monta o payload para os dois motores:

| Motor | Campos específicos |
|---|---|
| `audiocpp` | `options: { temperature, top_p, top_k, max_tokens, seed }`, `voice_ref: { type: "base64", data }`, `reference_text`, `stream_format: "audio"` |
| `sglang` | `temperature`, `top_p`, `top_k`, `max_new_tokens`, `seed`, `references: [{ audio_path, text }]` |

Comum: `input`, `response_format` (`wav` no nosso fluxo), `stream: false`, `model`.
