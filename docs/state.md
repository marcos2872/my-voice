# Estado

O app não tem store global: cada tela monta seu DOM e guarda o que precisa em variáveis
do módulo. O estado **durável** vive na api; o **vivo** morre ao recarregar.

## Estado vivo na tela Gerar

`web/src/routes/gerar.ts` — variáveis de módulo, mantidas entre navegações (útil para
repetir uma geração), zeradas no reload.

| Variável | Tipo | Inicial | Quem atualiza | Descrição |
|---|---|---|---|---|
| `voiceId` | `string` | `""` | select de voz / `?reuse=` | voz de referência (`""` = sem referência) |
| `projectId` | `string` | `""` | select de projeto / `?reuse=` | projeto do áudio |
| `style` | `string` | `neutro` | select de estilo | id de `delivery.styles` |
| `tone` | `string` | `normal` | select de tom | id de `delivery.tones` |
| `speed` | `string` | `normal` | select de velocidade | id de `delivery.speeds` |
| `gap` | `string` | `"0"` | select de pausa | ms de silêncio entre trechos |
| `lang` | `string` | `pt-BR` | select de idioma | metadata (`meta.lang`) |
| `seed` | `number \| null` | `null` | input ou 🎲 | semente do motor |
| `temperature` | `number` | `0.8` | slider | `params.temperature` |
| `topP` | `number` | `0.8` | slider | `params.topP` |
| `topK` | `number` | `30` | input | `params.topK` |
| `maxTokens` | `number` | `2048` | input | `params.maxTokens` |
| `abort` | `AbortController \| null` | `null` | botão Parar | cancela a geração em andamento |

O texto digitado **não** fica nesse estado: vive no `<textarea>` e só é lido no clique.

## Estado vivo nas outras telas

| Tela | Estado | Escopo |
|---|---|---|
| Vozes | `query`, `sort`, `favorites`, `archived` | filtros da lista; recarregam a grade a cada mudança |
| Lotes | `query`, `status` | filtros da lista de lotes |
| Lote | `batch`, `started` | cópia do lote + flag “já mandei gerar”, usadas pelo polling |
| Roteiro | `script`, `generating` | cópia do roteiro e flag de geração em andamento |
| Áudio | `audio`, `projects` | carregados uma vez; ações disparam `go(path, replace)` |
| Player | `queue`, `index`, `current` | fila de faixas do `<audio>` global |
| Vozes (modal) | `sample`, `recorder`, `chunks` | amostra escolhida/gravada e gravador ativo |

## Estado persistido no navegador

| Chave | Onde | Valor | Uso |
|---|---|---|---|
| `my-voice:migrated-v3` | `localStorage` | `"1"` | impede que a migração do IndexedDB rode duas vezes |

O IndexedDB antigo (`my-voice`, stores `history`/`clips`) só é **lido** pela migração
(`web/src/migrate.ts`) e nunca apagado. O banco novo é o SQLite da api.

## Estado durável (api)

| Recurso | Onde | Observação |
|---|---|---|
| Vozes | `data/voices` + tabela `voices` | `uses` e `lastUsedAt` sobem a cada geração |
| Áudios/versões | `data/audios` + `audios`/`audio_versions` | `current` decide qual versão toca/baixa |
| Lotes | `batches`/`batch_lines` | status derivado, `error` por fala |
| Roteiros | `scripts`/`script_lines` | `slots`, `lastError`, `audioId` |
| Projetos | `projects` | exclusão só desliga os vínculos |
| Preferências | `prefs` | `defaultFormat`, `historyLimit` (10…5000) |
| Fila | memória do processo | ver [Eventos](events.md) |

## Parâmetros de URL

| Query | Consumidor | Efeito |
|---|---|---|
| `?reuse=<audioId>` | `/gerar` | preenche `voiceId`, `projectId`, `style`, `tone`, `speed`, seed e params a partir da versão atual |
| `?project=<id>` | `/historico` | filtro inicial de projeto |
