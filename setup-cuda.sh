#!/usr/bin/env bash
# setup-cuda.sh — habilita a GPU NVIDIA no Docker e sobe o my-voice com o motor CUDA.
#
# O que faz:
#   1. instala o NVIDIA Container Toolkit (nvidia-ctk) pelo repositório oficial;
#   2. gera o spec CDI em /etc/cdi/nvidia.yaml (é o que o Docker 29 usa para achar a GPU);
#   3. testa a GPU com `docker run --gpus all ... nvidia-smi`;
#   4. sobe o stack com o perfil `cuda` (api + web + tts-cuda + download dos pesos).
#
# Uso:
#   ./setup-cuda.sh                  # instala, testa e sobe o perfil cuda
#   ./setup-cuda.sh --setup-only     # instala e testa, sem subir o stack
#   ./setup-cuda.sh --restart-docker # se o teste falhar, reinicia o Docker
#                                    # (ATENÇÃO: derruba os outros containers do host)
#   ./setup-cuda.sh --help
#
# Requisitos: driver NVIDIA já instalado no host (nvidia-smi funcionando) e Docker.
# Aviso: a T1000 tem 4 GB de VRAM; o Higgs q8_0 chega a ~6 GB (curto) / ~9 GB
# (longo) em CUDA, então a geração pode falhar por falta de memória mesmo com
# tudo configurado.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

SETUP_ONLY=0
RESTART_DOCKER=0
CUDA_TEST_IMAGE="nvidia/cuda:12.4.0-base-ubuntu22.04"

info() { printf '\033[1;34m[setup-cuda]\033[0m %s\n' "$*"; }
ok()   { printf '\033[1;32m[ok]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[aviso]\033[0m %s\n' "$*"; }
die()  { printf '\033[1;31m[erro]\033[0m %s\n' "$*" >&2; exit 1; }

usage() {
  sed -n '2,/^$/p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
  exit 0
}

for arg in "$@"; do
  case "$arg" in
    --setup-only)     SETUP_ONLY=1 ;;
    --restart-docker) RESTART_DOCKER=1 ;;
    -h|--help)        usage ;;
    *) die "argumento desconhecido: $arg (use --help)" ;;
  esac
done

# ---------------------------------------------------------------- pré-checagens
info "verificando driver NVIDIA no host"
command -v nvidia-smi >/dev/null 2>&1 \
  || die "nvidia-smi não encontrado: instale o driver NVIDIA antes de rodar este script."
nvidia-smi >/dev/null 2>&1 \
  || die "nvidia-smi falhou: o driver NVIDIA não está carregado/funcionando."

if [ "$(id -u)" -eq 0 ]; then
  SUDO=""
  info "rodando como root"
else
  command -v sudo >/dev/null 2>&1 \
    || die "precisa de root ou sudo para instalar o toolkit. Rode como root."
  SUDO="sudo"
  info "vou usar sudo (pode pedir sua senha)"
fi

command -v docker >/dev/null 2>&1 || die "docker não encontrado."
DOCKER="docker"
if ! docker info >/dev/null 2>&1; then
  if $SUDO docker info >/dev/null 2>&1; then
    DOCKER="$SUDO docker"
    warn "seu usuário não fala com o Docker sem sudo; usando '$DOCKER'."
  else
    die "o daemon do Docker não respondeu. Verifique 'systemctl status docker'."
  fi
fi
$DOCKER compose version >/dev/null 2>&1 || die "'docker compose' não disponível."

# ------------------------------------------------- instalando o container toolkit
if command -v nvidia-ctk >/dev/null 2>&1; then
  ok "nvidia-ctk já instalado ($(nvidia-ctk --version 2>/dev/null | head -1))"
else
  info "instalando dependências do repositório"
  $SUDO apt-get update
  $SUDO apt-get install -y --no-install-recommends ca-certificates curl gnupg

  info "adicionando a chave e o repositório da NVIDIA"
  KEYRING="/usr/share/keyrings/nvidia-container-toolkit-keyring.gpg"
  if [ ! -s "$KEYRING" ]; then
    curl -fsSL https://nvidia.github.io/libnvidia-container/gpgkey \
      | $SUDO gpg --batch --yes --dearmor -o "$KEYRING"
  fi

  ARCH="$(dpkg --print-architecture)"
  printf 'deb [signed-by=%s] https://nvidia.github.io/libnvidia-container/stable/deb/%s /\n' \
    "$KEYRING" "$ARCH" \
    | $SUDO tee /etc/apt/sources.list.d/nvidia-container-toolkit.list >/dev/null

  $SUDO apt-get update
  info "instalando nvidia-container-toolkit"
  $SUDO apt-get install -y nvidia-container-toolkit
  ok "toolkit instalado ($(nvidia-ctk --version 2>/dev/null | head -1))"
fi

# ------------------------------------------------------------- spec CDI do Docker
info "gerando o spec CDI em /etc/cdi/nvidia.yaml"
$SUDO mkdir -p /etc/cdi
$SUDO nvidia-ctk cdi generate --output=/etc/cdi/nvidia.yaml
$SUDO test -s /etc/cdi/nvidia.yaml || die "o spec CDI não foi gerado."
ok "spec CDI pronto"

# ------------------------------------------------------------------- teste da GPU
test_gpu() {
  $DOCKER run --rm --gpus all "$CUDA_TEST_IMAGE" nvidia-smi
}

info "testando a GPU dentro do Docker (pode baixar a imagem de teste)"
if test_gpu; then
  ok "o Docker enxerga a GPU"
elif [ "$RESTART_DOCKER" -eq 1 ]; then
  warn "a GPU ainda não apareceu; configurando o runtime nvidia e reiniciando o Docker"
  $SUDO nvidia-ctk runtime configure --runtime=docker
  $SUDO systemctl restart docker
  info "aguardando o daemon do Docker voltar"
  for _ in $(seq 1 60); do
    $DOCKER info >/dev/null 2>&1 && break
    sleep 1
  done
  $DOCKER info >/dev/null 2>&1 || die "o Docker não voltou depois do restart."
  test_gpu || die "a GPU continua invisível ao Docker; veja 'nvidia-ctk cdi generate' e o driver."
  ok "o Docker enxerga a GPU depois do restart"
else
  die "o Docker não enxergou a GPU. Rode de novo com --restart-docker (derruba os outros containers) ou reinicie o Docker manualmente."
fi

# --------------------------------------------------------------- stack do projeto
if [ "$SETUP_ONLY" -eq 1 ]; then
  ok "setup concluído (--setup-only: stack não foi iniciado)"
  printf '\nPara subir: docker compose up -d --build (com COMPOSE_PROFILES=cuda no .env)\n'
  exit 0
fi

if [ -f .env ]; then
  # deixa o .env apontando para o cuda: o compose lê COMPOSE_PROFILES, sem --profile
  sed -i 's/^#\?COMPOSE_PROFILES=.*/COMPOSE_PROFILES=cuda/' .env
  sed -i 's|^#\?TTS_URL=.*|TTS_URL=http://tts-cuda:8080|' .env
  grep -q '^COMPOSE_PROFILES=' .env || printf 'COMPOSE_PROFILES=cuda\n' >> .env
  grep -q '^TTS_URL=' .env || printf 'TTS_URL=http://tts-cuda:8080\n' >> .env
  grep -q '^VITE_TTS_ENGINE=audiocpp' .env \
    || warn ".env não tem VITE_TTS_ENGINE=audiocpp (o payload do front ficaria errado)."
fi

info "subindo o stack com o perfil cuda (api + web + tts-cuda)"
info "o primeiro boot baixa ~5,1 GB de pesos no serviço 'weights'"
$DOCKER compose up -d --build

info "estado dos containers"
$DOCKER compose ps

printf '\n'
ok "stack iniciado"
printf '  UI   → http://localhost:5173\n'
printf '  api  → http://127.0.0.1:8787/api/health\n'
printf '\nAcompanhar o motor:\n'
printf '  docker compose logs -f weights\n'
printf '  docker compose logs -f tts-cuda\n'
printf '\nLembrete: 4 GB de VRAM podem não bastar para o Higgs q8_0 em CUDA (OOM).\n'
