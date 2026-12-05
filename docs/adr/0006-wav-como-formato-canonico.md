# 0006 — WAV 16-bit mono como formato canônico

## Status

aceito

## Contexto

O motor entrega WAV (ou PCM cru com `x-sample-rate`), o navegador precisa tocar o resultado,
o lote precisa concatenar falas com pausas e o usuário quer MP3 para arquivos menores. Cada
formato a mais vira um caminho de conversão a testar.

## Decisão

Internamente tudo é **WAV PCM 16-bit mono na taxa do motor (24 kHz)**:

- gerado no cliente (`encodeWav`) ou no servidor (`parseWav` + `encodeWav`);
- gravado em disco sempre como `.wav`;
- concatenação do multi e junção de trechos operam em `Int16Array`;
- **MP3 é derivado sob demanda** (`GET /api/audios/{id}/mp3`), em cache por versão;
- se o motor devolver outro formato (float/24 bits/estéreo), a api falha com mensagem
  explícita em vez de adivinhar.

## Consequências

- (+) Um único formato para ler, cortar, juntar e tocar — inclusive no `check-wav.mjs`.
- (+) O MP3 nunca é fonte de verdade: pode ser apagado a qualquer momento (fica na pasta do
  áudio, junto do WAV).
- (-) Acervo maior que o equivalente em MP3 (WAV de 1 min ≈ 2,8 MB a 24 kHz mono).
- (-) A gravação do microfone precisa ser convertida para esse formato no cliente
  (`MediaRecorder` → `AudioContext` a 24 kHz → `encodeWav`); navegador sem
  `decodeAudioData` para o contêiner gravado cai no erro “não consegui usar a gravação”.
