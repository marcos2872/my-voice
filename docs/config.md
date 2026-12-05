# Configuração

Três conjuntos de variáveis: as do **web** (Vite, em build/dev) e as da **api** (processo
Node), ambas lidas do `.env` pelo compose, mais as do **motor**.

## web (Vite)

| Variável | Descrição | Tipo | Padrão | Obrigatória | Onde se usa |
|---|---|---|---|---|---|
| `VITE_TTS_ENGINE` | Motor: `audiocpp` ou `sglang` | `string` | `audiocpp` | Não | `web/src/api.ts` (monta o payload) |
| `VITE_TTS_MODEL` | Id do modelo no `server.json` do audio.cpp | `string` | `higgs-tts` | Não | `web/src/api.ts` |
| `VITE_SGLANG_MODEL` | Modelo servido pelo SGLang | `string` | `bosonai/higgs-tts-3-4b` | Não | `web/src/api.ts` |
| `VITE_TTS_SAMPLE_RATE` | Taxa nativa do Higgs | `number` | `24000` | Não | `web/src/api.ts` (fallback de duração) |
| `VITE_USE_POLLING` | `1` liga watcher por polling | `0 \| 1` | `0` | Não | `web/vite.config.ts` (bind mount sem inotify) |
| `TTS_URL` | Destino do proxy `/v1` e `/health` | `url` | `http://127.0.0.1:8080` | Não | `web/vite.config.ts` |
| `API_URL` | Destino do proxy `/api` | `url` | `http://127.0.0.1:8787` | Não | `web/vite.config.ts` |

## api

| Variável | Descrição | Tipo | Padrão | Obrigatória | Onde se usa |
|---|---|---|---|---|---|
| `PORT` | Porta HTTP | `number` | `8787` | Não | `server/src/main.ts` |
| `DATA_DIR` | Raiz do acervo (SQLite + WAVs) | `path` | `./data` | Não | `server/src/db.ts` |
| `TTS_URL` | Base do motor | `url` | `http://127.0.0.1:8080` | Não | `server/src/engine.ts` |
| `TTS_ENGINE` | `audiocpp` ou `sglang` | `string` | `VITE_TTS_ENGINE` → `audiocpp` | Não | `server/src/engine.ts` |
| `TTS_MODEL` | Id do modelo | `string` | `higgs-tts` (ou o do SGLang) | Não | `server/src/engine.ts` |
| `TTS_SAMPLE_RATE` | Taxa usada ao empacotar PCM cru | `number` | `24000` | Não | `server/src/engine.ts` |
| `NODE_ENV` | `production` na imagem | `string` | — | Não | Dockerfile |

## Motor e compose

| Variável | Descrição | Padrão | Perfil |
|---|---|---|---|
| `HF_TOKEN` | Token do Hugging Face (repo gated) | — | `sglang`, `weights` |
| `TTS_REPO` | Repositório dos pesos GGUF | `audio-cpp/audio.cpp-gguf` | `weights` |
| `TTS_MODEL_FILE` | Arquivo GGUF a baixar | `Higgs-Audio-v3-TTS-4B-GGUF/higgs-audio-v3-tts-4b-q8_0.gguf` | `weights` |
| `TTS_FORCE_DOWNLOAD` | `1` apaga e baixa de novo | `0` | `weights` |
| `SGLANG_MODEL` | Repositório do modelo | `bosonai/higgs-tts-3-4b` | `sglang` |
| `RENDER_GID` / `VIDEO_GID` | Grupos do `/dev/dri` do host | `105` / `39` | `vulkan` |

Perfis: `mock`, `cpu`, `vulkan`, `cuda`, `sglang` — o `web` e a `api` sobem sempre,
o motor é escolhido por `COMPOSE_PROFILES` no `.env` (`docker compose up` sem `--profile`).
`TTS_URL` precisa apontar para o serviço do perfil escolhido
(`http://tts-vulkan:8080`, `http://mock:8080`…).

Nos perfis GGUF (`cpu`, `cuda`, `vulkan`) o serviço `weights` roda antes do motor e baixa
`TTS_MODEL_FILE` para `./models`; o motor espera o arquivo aparecer. `TTS_FORCE_DOWNLOAD=1`
apaga e baixa de novo.

## Portas

| Porta | Serviço | Exposição |
|---|---|---|
| `5173` | web (Vite) | `0.0.0.0` (rede local) |
| `8787` | api | `127.0.0.1` |
| `8080` (ou `TTS_HOST_PORT`, padrão `18080`) | motor audio.cpp / mock | `127.0.0.1` — o valor antes de `:` é o host; dentro da rede compose o motor sempre escuta em `8080` |
| `8000` | motor SGLang | `0.0.0.0` |

## Scripts

| Onde | Script | O que faz |
|---|---|---|
| `web` | `npm run dev` | Vite em `:5173` com HMR |
| `web` | `npm run build` | `tsc --noEmit` + bundle em `dist/` |
| `web` | `npm run check` | Só a checagem de tipos |
| `web` | `npm test` | `check-wav.mjs` + `check-split.mjs` (Node com type stripping) |
| `web` | `npm run mock` | Sobe só o motor falso na `:8080` |
| `server` | `npm run dev` | `node --watch src/main.ts` |
| `server` | `npm start` | `node src/main.ts` |
| `server` | `npm run check` | `tsc --noEmit` |
| `server` | `npm run smoke` | Sobe mock + api em diretório temporário e exercita os fluxos |

## Arquivos de configuração

| Arquivo | Papel |
|---|---|
| `.env` / `.env.example` | Variáveis do compose (motor, proxies, perfil) |
| `compose.yaml` | Serviços, perfis, portas, volumes |
| `web/vite.config.ts` | Proxies `/api`, `/v1`, `/health`; polling opcional |
| `server/Dockerfile` | Imagem da api (espelha o layout do repo para importar `web/src/*`) |
| `engines/audiocpp/fetch-model.mjs` | Download dos pesos GGUF com retomada (usado pelo serviço `weights`) |
| `engines/audiocpp/server.json` | Modelo GGUF, device, threads, `lazy_load` |
| `engines/sglang/*` | Imagem e entrypoint do SGLang |
| `web/tsconfig.json` / `server/tsconfig.json` | `strict`, `noEmit`, `allowImportingTsExtensions` (server) |

## Motores e hardware

| Motor | Requisito | Observação |
|---|---|---|
| `audio.cpp` CPU | ~8 GB de RAM livre | o mais lento; serve para testar o fluxo |
| `audio.cpp` Vulkan | GPU AMD (RADV/Vulkan) | usa `/dev/dri` e os GIDs `render`/`video` do host |
| `audio.cpp` CUDA | GPU NVIDIA + CUDA 12 | o q8_0 roda em 8–12 GB de VRAM |
| `sglang` | GPU NVIDIA (CUDA) | método oficial da Boson; o cookbook usa 1×H100, 16–24 GB rodam o 4B com folga. `HF_TOKEN` se o repo exigir |
| `mock` | nada | sintetizador de teste, sem GPU e sem pesos |

Espaço em disco: q8_0 ≈ 5,1 GB, bf16 ≈ 8,5 GB. O primeiro áudio após subir o motor é mais
lento (carregamento do modelo, `lazy_load: true`); os seguintes saem em segundos.

## Constantes fixas no código

| Constante | Valor | Onde |
|---|---|---|
| Limite de corpo HTTP | 32 MiB | `server/src/main.ts` |
| Amostra de voz | até 8 MiB | `server/src/routes/voices.ts` |
| Trecho de geração avulsa | 600 caracteres | `web/src/gen.ts` |
| Fala de roteiro | até 1.200 caracteres | `server/src/routes/scripts.ts` |
| Retenção do acervo | 10…5000, padrão 300 | `server/src/db.ts` |
| Timeout do motor | 300 s (fila) / 3 s (health) | `server/src/engine.ts` |
