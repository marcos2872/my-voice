# Arquitetura

O my-voice tem três peças: o **web** (UI + player), a **api** (acervo em SQLite + arquivos
e fila de produção) e o **motor** (Higgs TTS 3 servido por audio.cpp ou SGLang-Omni).
Nada sai da máquina: não há conta, nuvem ou upload externo.

## Serviços

| Serviço | Responsabilidade | Tecnologia | Porta | Depende de |
|---|---|---|---|---|
| `web` | UI, rotas, player, montagem do texto com control tokens, geração avulsa | Vite 7 + TypeScript puro (sem framework) | `5173` | `api`, motor |
| `api` | Vozes, áudios/versões, lotes, roteiros, projetos, prefs; fila de lote/multi; ZIP e MP3 | Node 24 · `node:http` · `node:sqlite` | `8787` | motor, `./data` |
| `weights` | Baixa os pesos GGUF uma vez, com retomada (one-shot) | `node:24-alpine` + `fetch-model.mjs` | — | Hugging Face |
| `tts-vulkan` / `tts-cpu` / `tts-cuda` | Motor GGUF (audio.cpp) em CPU, AMD (Vulkan) ou NVIDIA | `ghcr.io/0xshug0/audio.cpp` | `8080` | `weights`, pesos em `models/` |
| `tts-sglang` | Motor oficial da Boson (CUDA) | SGLang-Omni | `8000` | pesos HF, `HF_TOKEN` |
| `mock` | Motor falso (WAV/PCM/SSE) para desenvolver sem GPU | Node | `8080` | — |

Perfis do compose: `cpu`, `cuda`, `vulkan`, `sglang`, `mock` — sobe **um** motor por vez.
`web` e `api` sobem sempre; `weights` sobe nos perfis GGUF.

### Download dos pesos

| Perfil | Quem baixa | Quando | Retomada |
|---|---|---|---|
| `cpu` / `cuda` / `vulkan` | serviço `weights` (`engines/audiocpp/fetch-model.mjs`) | antes do motor, a cada `up` (sai em 1 s se o arquivo já existe) | sim, via `<arquivo>.part` + `Range` |
| `sglang` | `engines/sglang/entrypoint.sh` (`hf download`) | no boot do container | sim, cache do `HF_HOME` |
| `mock` | ninguém | — | — |

O motor não depende de `depends_on` com condição: ele espera em loop até existir algum
`/models/*/*.gguf` e só então chama o dispatcher da imagem
(`/app/entrypoint.sh server --config /cfg/server.json --backend …`). O carregamento do
modelo é preguiçoso (`lazy_load: true`), então o primeiro áudio é mais lento.

## Diagrama

```mermaid
flowchart LR
  B["navegador<br/>UI + player global"] -- "/api (proxy Vite)" --> A["api :8787"]
  A -- "data/audios, data/voices" --> D[("SQLite<br/>studio.db")]
  B -- "/v1/audio/speech, /health<br/>(proxy Vite)" --> T["motor TTS<br/>:8080 | :8000"]
  A -- "fila: lote e multi" --> T
```

Em desenvolvimento o Vite faz proxy de `/api` (`API_URL`), `/v1` e `/health` (`TTS_URL`),
então tudo é mesma origem e não há CORS. Em produção o mesmo host serviria os dois.

## Geração avulsa (no navegador)

1. A tela **Gerar** monta o texto final: `prefixo de control tokens` + texto digitado.
   O prefixo vem de `web/src/delivery.ts` (estilo → tom → velocidade).
2. `web/src/split.ts` divide em trechos de até 600 caracteres (fim de frase > espaço).
3. Para cada trecho, `POST /v1/audio/speech` com `response_format: wav` e `stream: false`,
   já com a referência da voz em base64 (`voice_ref`/`references`, conforme o motor).
4. `web/src/wav.ts` lê o PCM de cada trecho, insere o silêncio configurado entre eles
   e empacota **um** WAV 16-bit mono.
5. `POST /api/audios` envia o WAV (data URL) + metadados; a api grava
   `data/audios/<audioId>/<versionId>.wav` e as linhas em `audios`/`audio_versions`.
6. O player toca `GET /api/audios/<id>/wav` — **só depois de pronto**.

Não há playback em tempo real: o WAV é montado inteiro antes de tocar.

## Lote e multi-falante (na fila da api)

Esses dois fluxos precisam sobreviver a fechar a aba, então a geração roda no servidor:

1. A UI pede `POST /api/batches/{id}/generate` (ou `/api/scripts/{id}/generate`).
2. `server/src/queue.ts` processa **um job por vez**, na ordem
   `multi > line (regenerar fala) > batch`.
3. Cada fala chama o motor com `stream: false`, salva um WAV e cria um `audios` próprio
   (no lote) ou concatena tudo num WAV só (no multi, com as pausas).
4. A UI descobre o andamento por **polling** (`GET /api/batches/{id}` a cada 2 s) — ver
   [Eventos e fila](events.md).

## Onde ficam os dados

| Caminho | Conteúdo |
|---|---|
| `data/studio.db` (+ `-wal`, `-shm`) | Metadados: vozes, áudios, versões, lotes, roteiros, projetos, prefs |
| `data/audios/<audioId>/<versionId>.wav` | Um WAV por versão |
| `data/voices/<voiceId>.<ext>` | Amostra de referência de cada voz |
| `data/audios/<audioId>/<versionId>.mp3` | Cache de MP3 gerado sob demanda (sai junto com o áudio) |

`data/` está no `.gitignore`.

## Decisões estruturais

- **API própria** em vez de IndexedDB: o acervo precisa sobreviver ao navegador e a fila
  precisa viver fora da aba — ver [ADR 0001](adr/0001-api-propria-com-sqlite-e-arquivos.md).
- **Geração avulsa no cliente, lote/multi no servidor** — [ADR 0002](adr/0002-geracao-avulsa-no-cliente-e-fila-no-servidor.md).
- **Tom/estilo/velocidade são control tokens**, não parâmetros novos do motor — [ADR 0003](adr/0003-control-tokens-para-estilo-tom-e-velocidade.md).
- **Front sem framework** (rotas por regex, DOM direto) — [ADR 0004](adr/0004-front-sem-framework.md).

## Limites conhecidos

| Limite | Efeito | Mitigação atual |
|---|---|---|
| Fila única (1 worker) | Um lote grande segura a geração de lote; a avulsa continua no navegador | Prioridade `multi > line > batch` |
| Sem autenticação | Qualquer processo na máquina acessa a API | Porta presa em `127.0.0.1` no compose |
| Retenção | Acervo cresce até o limite de `prefs.historyLimit` (padrão 300) | Poda em toda gravação (avulsa ou da fila), apagando WAV e MP3 |
| Sample rate | Concatenação exige o mesmo rate em todos os trechos | Erro explícito se o motor devolver rates diferentes |
| SEO/hosting estático | Rotas são paths reais (`/gerar`), exigem fallback para `index.html` | Vite dev já faz; produção precisa do mesmo fallback |
