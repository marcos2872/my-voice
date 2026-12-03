# 0002 — Geração avulsa no cliente, lote e multi na fila do servidor

## Status

aceito

## Contexto

O motor expõe um endpoint síncrono (`POST /v1/audio/speech`). Um áudio avulso dura poucos
segundos; um lote de 10 falas ou um diálogo de 20 linhas leva minutos. Se tudo rodasse no
navegador, fechar a aba perderia o trabalho. Se tudo rodasse no servidor, um áudio avulso
perderia o feedback imediato de progresso e a UI dependeria de polling para o caso trivial.

## Decisão

- **Áudio avulso**: o navegador chama o motor direto (pelo proxy do Vite), junta os trechos
  e só então manda o WAV para a api salvar. Sem playback ao vivo: toca quando fica pronto.
- **Lote e multi-falante**: a api enfileira o job (`server/src/queue.ts`), gera com
  `stream: false` e grava cada áudio/versão. A UI acompanha por polling de 2 s.

O payload do motor é montado por **um** arquivo compartilhado (`web/src/engine-body.ts`),
importado pelos dois lados, para as duas rotas não divergirem no formato do request.

## Consequências

- (+) Aba fechada não perde lote/multi; áudio avulso não espera fila.
- (+) O cliente consegue gerar vários trechos em paralelo? Não — hoje é sequencial, mas a
  fila do servidor garante um por vez para não estourar VRAM.
- (-) Duas rotas de geração no código (cliente e servidor). Mitigado pelo builder comum;
  o dia em que a api passar a aceitar stream, a rota do cliente pode ser removida.
- (-) O lote depende de polling em vez de push (SSE ficou fora para não criar outro
  protocolo).
