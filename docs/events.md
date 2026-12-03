# Eventos e fila

Não há pub/sub, webhook ou broker. O que existe é uma **fila em memória** dentro da api,
com um único worker, e o front acompanhando por **polling**. A fila é o que permite
fechar a aba sem perder lote ou multi-falante.

## Fila

`server/src/queue.ts` · `enqueue(kind, id)` empilha; `pump()` processa um job por vez.

| Job | Origem (publisher) | O que faz | Prioridade |
|---|---|---|---|
| `multi` | `POST /api/scripts/{id}/generate` | Gera cada fala com a voz do slot, insere as pausas e grava **um** WAV (kind `multi`) | 1 (maior) |
| `line` | `POST /api/batches/{id}/lines/{lineId}/regenerate` | Regera só uma fala do lote | 2 |
| `batch` | `POST /api/batches/{id}/generate` | Percorre as falas `pendente`/`falha`, uma por vez | 3 |

Regras:

- Um job por `kind + id` de cada vez (duplicata é ignorada).
- O lote é sequencial **de propósito**: evita encher a VRAM com requests concorrentes.
- `multi` e `line` furam a fila do lote para o usuário não esperar minutos por uma prévia.
- Falha numa fala **não aborta o lote**: a fala vira `falha` com `error`, as outras seguem.
- No multi, qualquer falha aborta o job inteiro e grava `scripts.last_error`.
- A geração avulsa **não passa pela fila** (roda no navegador) — ver [Arquitetura](architecture.md).

## Ciclo de uma fala de lote

```mermaid
stateDiagram-v2
    [*] --> pendente
    pendente --> gerando: worker pega a fala
    gerando --> concluido: WAV salvo + audio_id
    gerando --> falha: erro do motor
    falha --> pendente: "Gerar lote" / regenerar
    concluido --> pendente: editar texto/voz/velocidade
    concluido --> [*]: ZIP / download
```

## Polling (contrato com o front)

| Tela | Endpoint | Intervalo | Para quando |
|---|---|---|---|
| Lote | `GET /api/batches/{id}` | 2 s | `working = 0` e nada pendente/com falha depois de “Gerar lote” |
| Roteiro | `GET /api/scripts/{id}` | 2 s | `audioId` muda ou `lastError` aparece |

O timer é registrado como função de limpeza da rota (`router.ts` chama ao sair da tela),
então não existe polling órfão ao trocar de página.

## Recuperação

| Situação | Comportamento |
|---|---|
| Processo da api reinicia no meio de uma geração | No boot: `UPDATE batch_lines SET status='pendente' WHERE status='gerando'`. Nada fica preso em “gerando”. |
| Aba fechada durante o lote | A api continua; ao reabrir, a tela mostra o progresso real |
| api reinicia com job na fila | A fila é em memória: o job se perde; a UI mostra as falas como `pendente` e basta “Gerar lote” de novo |
| ZIP pedido no meio do lote | Inclui só as falas `concluido` + `creditos.txt` + `lote.json` |

## Eventos de UI (sem fila)

| Evento | Efeito |
|---|---|
| `ended` no `<audio>` do player | Avança para a próxima faixa da fila, se houver |
| `POST /api/audios` concluído (tela Gerar) | Player toca a versão recém-criada |
| `toast` | Mensagem transitória (3,2 s) ou de erro (6 s) |
