# my-voice

> Estúdio de voz local sobre o **Higgs TTS 3** (4B, Boson AI): texto → fala com clonagem
> por referência, lotes, multi-falante e acervo com versões — tudo na sua máquina, sem
> conta, nuvem ou upload.

![Tela inicial do my-voice: navegação lateral, atalhos de criação e os últimos áudios](docs/img/inicio.png)

## O que ele faz

- **Gerar** áudio a partir do texto, com tags inline de emoção, estilo, prosódia e efeitos
  sonoros (`<|emotion:…|>`, `<|prosody:pause|>`, sfx).
- **Clonar voz** a partir de uma amostra de 5–15 s — arquivo ou **gravação pelo microfone** —
  com transcrição, consentimento e prévia antes de usar.
- **Lotes**: cole uma lista ou importe TXT/CSV/XLSX, revise fala por fala e gere em
  sequência (a fila continua com a aba fechada). Download individual ou ZIP com créditos.
- **Multi-falante**: roteiro com `[s1]`/`[s2]`, uma voz por personagem, pausas por fala e
  um único WAV no fim.
- **Acervo**: versões por áudio (regenerar, ajustar, reutilizar como base), histórico,
  projetos e downloads WAV/MP3 — em SQLite + arquivos, não no navegador.
- **Qualquer GPU ou CPU**: `audio.cpp` (GGUF) em CPU, AMD (Vulkan) ou NVIDIA (CUDA), ou
  SGLang-Omni no método oficial da Boson.

## Como rodar

Requisitos: Docker (ou podman + compose) e ~6 GB de disco para o modelo.

Na pasta do projeto:

```bash
cp .env.example .env
```

**Sem GPU** (UI + api + motor falso, ótimo para mexer na interface):

```bash
docker compose --profile mock up --build
# http://localhost:5173
```

**Com o modelo de verdade** (escolha um perfil):

```bash
# AMD (Vulkan) — ajuste os GIDs do /dev/dri se precisar
RENDER_GID=$(getent group render | cut -d: -f3) \
VIDEO_GID=$(getent group video | cut -d: -f3) \
TTS_URL=http://tts-vulkan:8080 docker compose --profile vulkan up --build

# NVIDIA (CUDA, GGUF)
TTS_URL=http://tts-cuda:8080 docker compose --profile cuda up --build

# CPU (mais lento)
TTS_URL=http://tts-cpu:8080 docker compose --profile cpu up --build

# NVIDIA com o método oficial
TTS_URL=http://tts-sglang:8000 docker compose --profile sglang up --build
```

Os pesos (**5,1 GB**, q8_0) são baixados **automaticamente** na primeira subida pelo
serviço `weights`, com retomada se o download cair. O primeiro áudio demora mais
(carregamento do modelo); os seguintes saem em segundos.

Fora do container: `cd server && npm install && npm run dev` (api em `:8787`) e
`cd web && npm install && npm run dev` (`:5173`, proxies para a api e o motor).

## Documentação

| Documento | Conteúdo |
|---|---|
| [docs/index.md](docs/index.md) | Índice do catálogo |
| [Arquitetura](docs/architecture.md) | Peças, fluxo de geração, fila, limites |
| [API](docs/api.md) | Todas as rotas `/api/*` |
| [Models](docs/models.md) | Tabelas SQLite e tipos |
| [Rotas](docs/routes.md) · [Componentes](docs/components.md) | Telas e módulos |
| [Configuração](docs/config.md) | Variáveis, portas, scripts, perfis |
| [Uso](docs/usage.md) | Guia por tela |
| [Segurança](docs/security.md) · [Erros](docs/errors.md) | Superfície local, licença, mensagens |
| [ADRs](docs/adr/) | Decisões 0001–0006 |

## Licença

O **código** deste projeto é [MIT](LICENSE) — use, modifique e distribua.

O **modelo** tem licença própria: o Higgs TTS 3 é *research / non-commercial*. Criadores
de conteúdo podem usar e monetizar com atribuição:

> “Este áudio foi criado com o Higgs Audio da Boson AI — https://www.boson.ai/higgs-audio”

Servir o modelo como API/produto exige licença comercial da Boson AI. As imagens do
`audio.cpp` e do SGLang-Omni seguem as licenças dos respectivos projetos. Detalhes em
[Segurança · Licença do modelo](docs/security.md#licença-do-modelo).
