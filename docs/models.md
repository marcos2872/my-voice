# Models

Persistência em **SQLite** (`node:sqlite`, sem dependência nativa) + arquivos de áudio.
Schema criado em `server/src/db.ts`; timestamps são epoch em milissegundos.

## Diagrama E/R

```mermaid
erDiagram
    projects ||--o{ audios : agrupa
    projects ||--o{ batches : agrupa
    projects ||--o{ scripts : agrupa
    voices ||--o{ audios : referencia
    audios ||--o{ audio_versions : versoes
    batches ||--o{ batch_lines : falas
    batch_lines ||--o| audios : gera
    scripts ||--o{ script_lines : falas
    scripts ||--o| audios : "último gerado"
```

Vozes, lotes e roteiros são ligados a áudios por **id solto** (sem FK), porque excluir a
voz não pode apagar o áudio: o nome dela fica congelado em `audios.meta.voiceName`.

## Model: `projects`

`server/src/db.ts` · agrupamento opcional de áudios, lotes e roteiros.

| Campo | Tipo | Obrigatório | Descrição |
|---|---|---|---|
| `id` | `string` | Sim (PK) | id gerado (`uid()`) |
| `name` | `string` | Sim | nome exibido |
| `description` | `string` | Não | texto livre (padrão `""`) |
| `created_at` | `number` | Sim | epoch ms |

## Model: `voices`

`server/src/db.ts` · voz **clonada** de uma amostra autorizada. Não existem vozes
"semente" nem "inéditas" (ver [ADR 0001](adr/0001-api-propria-com-sqlite-e-arquivos.md)).

| Campo | Tipo | Obrigatório | Descrição |
|---|---|---|---|
| `id` | `string` | Sim (PK) | id gerado |
| `name` | `string` | Sim | nome da voz |
| `description` | `string` | Não | descrição curta |
| `type` | `string` | Sim | sempre `clonada` |
| `lang` | `string` | Sim | metadata de organização (`pt-BR`…) |
| `favorite` | `0 \| 1` | Sim | favorita |
| `archived` | `0 \| 1` | Sim | fora da lista principal |
| `ref_path` | `string` | Não | arquivo em `data/voices/` |
| `ref_text` | `string` | Não | transcrição exata da amostra |
| `ref_ms` | `number` | Sim | duração da amostra (0 quando o formato não é WAV) |
| `consent_at` | `number \| null` | Não | data do consentimento |
| `seed` | `number \| null` | Não | seed usada na prévia |
| `uses` | `number` | Sim | quantos áudios foram gerados com ela |
| `last_used_at` | `number \| null` | Não | atualizado a cada geração |
| `created_at` | `number` | Sim | epoch ms |

## Model: `audios`

`server/src/db.ts` · um áudio do acervo (gerado avulso, por lote ou multi-falante).

| Campo | Tipo | Obrigatório | Descrição |
|---|---|---|---|
| `id` | `string` | Sim (PK) | id gerado |
| `kind` | `"simples" \| "multi" \| "lote"` | Sim | origem da geração |
| `title` | `string` | Sim | título (padrão: começo do texto) |
| `text` | `string` | Sim | texto limpo, sem o prefixo de tokens |
| `project_id` | `string \| null` | Não | projeto |
| `voice_id` | `string \| null` | Não | voz usada (multi/lote: `null` quando não há) |
| `meta` | `string` (JSON) | Sim | `style`, `tone`, `speed`, `lang`, `gapMs`, `chunks`, `voiceName`, `slots`, `pauseMs` |
| `created_at` | `number` | Sim | epoch ms |

O TypeScript correspondente está em `web/src/store.ts` (`AudioItem`), com `createdAt`,
`versionId`, `durMs` e `versions` (contagem) projetados pelo `SELECT`.

## Model: `audio_versions`

`server/src/db.ts` · cada regeneração/ajuste cria uma versão; só uma é `current`.

| Campo | Tipo | Obrigatório | Descrição |
|---|---|---|---|
| `id` | `string` | Sim (PK) | id gerado |
| `audio_id` | `string` | Sim | áudio dono |
| `kind` | `"geracao" \| "ajuste"` | Sim | geração nova ou ajuste simples |
| `path` | `string` | Sim | caminho relativo em `data/audios/` |
| `dur_ms` | `number` | Sim | duração calculada do PCM |
| `params` | `string` (JSON) | Sim | `temperature`, `topP`, `topK`, `maxTokens`, `style`, `tone`, `speed` |
| `seed` | `number \| null` | Não | seed usada |
| `current` | `0 \| 1` | Sim | versão aberta por padrão |
| `created_at` | `number` | Sim | epoch ms |

## Model: `batches`

`server/src/db.ts` · lote de falas independentes. O status é **derivado** das falas
(não existe coluna `status`).

| Campo | Tipo | Obrigatório | Descrição |
|---|---|---|---|
| `id` | `string` | Sim (PK) | id gerado |
| `name` | `string` | Sim | nome do lote |
| `project_id` | `string \| null` | Não | projeto |
| `default_voice_id` | `string \| null` | Não | voz aplicada a quem não tem voz própria |
| `created_at` | `number` | Sim | epoch ms |

## Model: `batch_lines`

`server/src/db.ts` · uma fala do lote e o áudio que ela gerou.

| Campo | Tipo | Obrigatório | Descrição |
|---|---|---|---|
| `id` | `string` | Sim (PK) | id gerado |
| `batch_id` | `string` | Sim | lote dono |
| `line_no` | `number` | Sim | ordem (1-based) |
| `text` | `string` | Sim | fala |
| `voice_id` | `string \| null` | Não | sobrescreve a voz padrão |
| `speed` | `string` | Sim | id de `speeds` (`normal`, `devagar`…) |
| `status` | `"pendente" \| "gerando" \| "concluido" \| "falha"` | Sim | estado da fala |
| `error` | `string` | Sim | mensagem da última falha |
| `audio_id` | `string \| null` | Não | áudio gerado (kind `lote`) |
| `dur_ms` | `number` | Sim | duração do áudio |

## Model: `scripts`

`server/src/db.ts` · roteiro multi-falante.

| Campo | Tipo | Obrigatório | Descrição |
|---|---|---|---|
| `id` | `string` | Sim (PK) | id gerado |
| `name` | `string` | Sim | nome do roteiro |
| `project_id` | `string \| null` | Não | projeto |
| `default_pause_ms` | `number` | Sim | pausa entre falas (padrão 300) |
| `slots` | `string` (JSON) | Sim | `{ "s1": { "voiceId": "…", "displayName": "…" } }` |
| `last_error` | `string` | Sim | erro da última geração |
| `audio_id` | `string \| null` | Não | último áudio gerado |
| `created_at` | `number` | Sim | epoch ms |

## Model: `script_lines`

`server/src/db.ts` · falas do roteiro, na ordem do texto.

| Campo | Tipo | Obrigatório | Descrição |
|---|---|---|---|
| `id` | `string` | Sim (PK) | id gerado |
| `script_id` | `string` | Sim | roteiro dono |
| `line_no` | `number` | Sim | ordem (1-based) |
| `slot` | `string` | Sim | `s1`, `s2`… ou `""` (linha sem marcador no início) |
| `text` | `string` | Sim | conteúdo da fala |
| `pause_ms` | `number \| null` | Não | pausa depois desta fala; sobrescreve a padrão |

## Model: `prefs`

`server/src/db.ts` · chave/valor.

| Chave | Tipo | Padrão | Descrição |
|---|---|---|---|
| `defaultFormat` | `"wav" \| "mp3"` | `wav` | formato sugerido nos downloads |
| `historyLimit` | `number` | `300` | máximo de áudios no acervo (10…5000) |

## Índices

| Índice | Tabela | Colunas |
|---|---|---|
| `idx_audios_created` | `audios` | `created_at DESC` |
| `idx_versions_audio` | `audio_versions` | `audio_id, created_at DESC` |
| `idx_lines_batch` | `batch_lines` | `batch_id, line_no` |
| `idx_script_lines` | `script_lines` | `script_id, line_no` |

## Tipos do front

`web/src/store.ts` espelha as respostas da API (camelCase): `Voice`, `AudioItem`,
`AudioDetail`, `Version`, `Batch`, `BatchLine`, `Script`, `ScriptSummary`, `Project`,
`Prefs`, `Health`. `web/src/engine-body.ts` define `GenRequest` (contrato do motor) e
`web/src/delivery.ts` define `Option`/`Delivery`.
