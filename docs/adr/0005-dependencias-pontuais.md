# 0005 — Dependências pontuais: fflate, lamejs e xlsx

## Status

aceito

## Contexto

Três recursos do estúdio não saem da biblioteca padrão: ZIP do lote, export MP3 e import
de planilha. Escrever ZIP sem compressão e parser de XLSX do zero seria mais código (e
mais risco) do que o problema justifica; MP3 exigiria um encoder completo.

## Decisão

Adotar exatamente três bibliotecas, cada uma no lugar onde é necessária:

| Lib | Onde roda | Uso | Peso |
|---|---|---|---|
| `fflate` | server | `zipSync` no `GET /api/batches/{id}/zip` | pequena |
| `@breezystack/lamejs` | server | `wavToMp3` no export MP3 (com cache em disco) | pequena |
| `xlsx` | web | import de CSV/XLSX no lote | ~429 KB de chunk |

O `xlsx` é carregado por **`import()` dinâmico** só quando o usuário escolhe um arquivo;
não entra no bundle principal. Nada de compressor de ZIP no cliente: o servidor já tem os
arquivos.

## Consequências

- (+) Todos os recursos do estúdio funcionam sem serviço externo.
- (+) O bundle inicial continua pequeno; o custo do XLSX é pago só por quem importa.
- (-) Três dependências a auditar/atualizar. `xlsx` é a maior e a mais parada no tempo —
  é a primeira candidata a sair se o import for pouco usado.
- (-) MP3 no servidor exige parse de WAV próprio (`server/src/wav.ts`) antes do encoder.
