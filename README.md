# my-voice

Texto → fala com o **Higgs TTS 3 (4B, Boson AI)**: emoção, estilo, prosódia, pausas,
efeitos sonoros e clonagem de voz por referência, tudo pelas tags inline documentadas
pelo modelo.

- **Front**: Vite + TypeScript puro (sem framework), HMR dentro do container.
- **Motores**: o mesmo front fala com dois servidores que expõem `/v1/audio/speech`:
  - **SGLang-Omni** — método oficial da Boson AI, só **NVIDIA/CUDA**.
  - **audio.cpp** (GGUF) — roda em **CPU**, **AMD (Vulkan)** e **NVIDIA (CUDA)**.

```
navegador :5173  ──/api──▶  api :8787  ──▶  data/ (SQLite + WAVs)
      (UI + player)   │        (fila de lotes/multi, vozes, versões)
                      └──/v1, /health──▶ tts-* :8080 | :8000  (motor do modelo)
```

O navegador gera o áudio avulso direto no motor (pelo proxy do Vite) e manda o WAV
para a API salvar; lote e multi-falante rodam na fila da API, então continuam mesmo
com a aba fechada.

## Documentação

O catálogo técnico completo está em [`docs/index.md`](docs/index.md): arquitetura, API,
models, rotas, componentes, estado, fila, configuração, segurança, erros, guia de uso e
os ADRs (0001–0006).

## Licença do modelo (leia)

Higgs TTS 3 é research / non-commercial. Criadores de conteúdo podem usar e monetizar
com **atribuição**: “Este áudio foi criado com o Higgs Audio da Boson AI —
https://www.boson.ai/higgs-audio”. Rodar como API/produto exige licença comercial.
O rodapé da UI já traz o crédito; mantenha-o.

## Requisitos

- Docker (ou podman + docker compose)
- Um dos: CPU com ~8 GB de RAM livre, GPU AMD com Vulkan, ou GPU NVIDIA com CUDA
- O modelo oficial precisa de GPU NVIDIA (o cookbook usa 1×H100; 16–24 GB rodam os 4B com folga)

## Rodar

O estúdio tem quatro peças: `web` (UI), `api` (SQLite + arquivos em `./data`), o motor e
o `weights`, que baixa os pesos uma vez.

```bash
# sem GPU: UI + API + motor falso
docker compose --profile mock up --build
# http://localhost:5173  ·  API em http://127.0.0.1:8787
```

Fora do container (o motor roda onde você preferir):

```bash
cd server && npm install && npm run dev     # :8787
cd web && npm install && npm run dev        # :5173 (proxy /api → :8787, /v1 → :8080)
```

## Testes

```bash
cd web && npm run check && npm test         # wav + divisão de texto
cd server && npm run check && npm run smoke  # voz, áudio, lote+ZIP, multi, MP3
```

O smoke sobe o motor falso e a API num diretório temporário: não toca no seu `data/`.

## Começar (motor de verdade)

```bash
cp .env.example .env        # ajuste TTS_URL e VITE_TTS_ENGINE ao motor escolhido
TTS_URL=http://mock:8080 docker compose --profile mock up   # http://localhost:5173, sem GPU
```

O perfil `mock` sobe o Vite com hot reload e um sintetizador de teste que fala a mesma
API — serve para trabalhar na UI sem baixar 5 GB de pesos.

### CPU / AMD / NVIDIA com GGUF (audio.cpp)

Os pesos (5,1 GB) são baixados **automaticamente** na primeira subida: o serviço
`weights` roda antes do motor, e o motor espera o arquivo aparecer em `models/`.
Se o download cair, a próxima subida retoma de onde parou (`.part`).

```bash
# escolher outro arquivo/repo (ex.: bf16) ou forçar o re-download
TTS_MODEL_FILE=Higgs-Audio-v3-TTS-4B-GGUF/higgs-audio-v3-tts-4b-bf16.gguf docker compose --profile vulkan up
TTS_FORCE_DOWNLOAD=1 docker compose --profile vulkan up
```

Rodando fora do Docker, baixe à mão (ou use o mesmo script):

```bash
node engines/audiocpp/fetch-model.mjs                      # MODELS_DIR=./models por padrão
# equivalente: hf download audio-cpp/audio.cpp-gguf --include "Higgs-Audio-v3-TTS-4B-GGUF/*" --local-dir models
```

```bash
# CPU
TTS_URL=http://tts-cpu:8080 docker compose --profile cpu up

# AMD (Vulkan, usa /dev/dri do host)
RENDER_GID=$(getent group render | cut -d: -f3) \
VIDEO_GID=$(getent group video | cut -d: -f3) \
TTS_URL=http://tts-vulkan:8080 docker compose --profile vulkan up

# NVIDIA (GGUF)
TTS_URL=http://tts-cuda:8080 docker compose --profile cuda up
```

O `engines/audiocpp/server.json` registra o modelo como `higgs-tts` em modo
`streaming` — o mesmo id que `VITE_TTS_MODEL` usa. Para gerar arquivo sem streaming
troque `"mode"` para `"offline"` (o servidor cria sessões separadas por modo).

### NVIDIA com o método oficial (SGLang-Omni)

```bash
HF_TOKEN=hf_xxx TTS_URL=http://tts-sglang:8000 VITE_TTS_ENGINE=sglang \
  docker compose --profile sglang up
```

O container é `hongccc/sglang-omni:dev` + `sglang-omni==0.2.0` (passos do cookbook
oficial) e baixa os pesos para `models/hf` no primeiro start. A primeira subida
compila kernels e demora.

## O que a UI expõe

| Capacidade | Onde |
|---|---|
| 21 emoções | `<\|emotion:*\|>` no início da frase |
| 3 estilos (canto, grito, sussurro) | `<\|style:*\|>` |
| 10 prosódias (velocidade ×4, tom ×2, expressividade ×2, pausas ×2) | `<\|prosody:*\|>` |
| 9 efeitos sonoros | `<\|sfx:*\|>` + onomatopeia automática |
| tags empilháveis e no meio da fala | texto livre |
| clonagem zero-shot | áudio de referência + transcrição |
| 100+ idiomas | automático pelo texto |
| amostragem | temperatura, top_p, top_k, max tokens, seed |
| formatos | wav (sempre); mp3/flac/opus/aac no SGLang |
| streaming | PCM 16-bit 24 kHz tocado conforme chega |

Regras de escrita das tags (do `PROMPTING.md` do modelo): entrega no **começo** da frase,
pausas e `sfx` **exatamente onde acontecem**, e todo `sfx` colado à onomatopeia
(`<|sfx:laughter|>Haha`). Os presets da UI mostram o padrão.

## Como os dois motores diferem

| | SGLang-Omni | audio.cpp |
|---|---|---|
| parâmetros | no topo (`temperature`, `top_k`, `top_p`, `max_new_tokens`, `seed`) | dentro de `options` (`temperature`, `top_k`, `top_p`, `max_tokens`, `seed`) |
| referência | `references: [{audio_path, text}]` | `voice_ref: {type:"base64", data}` + `reference_text` |
| streaming | `stream:true` + `response_format:"pcm"` (PCM cru) | `stream:true` + `response_format:"pcm"` + `stream_format:"audio"` |
| id do modelo | `bosonai/higgs-tts-3-4b` (`VITE_SGLANG_MODEL`) | obrigatório, `higgs-tts` (`VITE_TTS_MODEL`) |

O cliente (`web/src/api.ts`) monta o corpo conforme `VITE_TTS_ENGINE` e aceita as três
formas de resposta em stream: PCM cru, SSE com base64 (PCM ou WAV) e WAV inteiro.

## Estrutura

```
compose.yaml                 web + um motor por perfil (cpu, vulkan, cuda, sglang, mock)
engines/sglang/Dockerfile    SGLang-Omni oficial
engines/audiocpp/server.json config do servidor audio.cpp (GGUF)
web/                         Vite + TS puro
  src/tokens.ts              43 tags + presets (pt-BR)
  src/api.ts                 corpo por motor + parser de stream
  src/audio.ts               player PCM via Web Audio
  src/db.ts                  IndexedDB (histórico, vozes)
  src/main.ts                UI
web/scripts/mock-tts.mjs     motor falso para desenvolvimento
web/scripts/check-wav.mjs    npm test: ida e volta do WAV, sem navegador
```

## Desempenho medido

Frases curtas (~2–4 s de áudio), GGUF q8_0, incluindo o primeiro carregamento quando indicado:

| Backend | Hardware | Geração | RTF aprox. |
|---|---|---|---|
| Vulkan | Radeon RX 580 (8 GB) | 14.8 s na 1ª, 7.7 s na 2ª (2.6 s de áudio) | ~3–4× mais lento que tempo real |
| CPU | 12 threads, sem GPU | 26 s na 1ª (3.3 s de áudio) | ~8× mais lento que tempo real |

Streaming entrega o primeiro trecho bem antes do fim: `max_tokens` menor = resposta mais rápida.
CUDA tende a ser várias vezes mais rápido que Vulkan; SGLang é o caminho de maior vazão.

## Limites conhecidos

- Referência inline no audio.cpp: até **5 MiB** e WAV é o formato garantido.
- `mode: "streaming"` no audio.cpp não serve requisição offline no mesmo id.
- O SGLang não tem backend ROCm/CPU para este modelo (roadmap do projeto).
- O `:dev` das imagens SGLang anda com a `main`; para reprodutibilidade fixe o digest.
- Sem GPU NVIDIA aqui: o caminho SGLang não foi executado, só o do audio.cpp/CPU.
