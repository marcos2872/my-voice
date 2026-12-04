#!/bin/sh
set -eu

# baixa os pesos para o cache montado em /models/hf (idempotente: reusa o que já existe)
if ! hf download "$MODEL_PATH"; then
  echo "[sglang] falha ao baixar $MODEL_PATH — se o repo for gated, defina HF_TOKEN no .env" >&2
  exit 1
fi

exec sgl-omni serve \
  --model-path "$MODEL_PATH" \
  --host 0.0.0.0 \
  --port "${PORT:-8000}" \
  --mem-fraction-static "${SGLANG_MEM_FRACTION:-0.6}"
