#!/bin/sh
set -eu

# baixa os pesos para o cache montado em /models/hf (idempotente)
if command -v hf >/dev/null 2>&1; then
  hf download "$MODEL_PATH" || true
fi

exec sgl-omni serve \
  --model-path "$MODEL_PATH" \
  --host 0.0.0.0 \
  --port "${PORT:-8000}"
