# Erros

Tudo devolve JSON `{ "error": "mensagem" }` (menos os endpoints binários). A UI mostra a
mensagem em toast ou no bloco de status da tela; o servidor loga uma linha por request.

## Códigos HTTP da api

| Status | Significado | Quando ocorre |
|---|---|---|
| `400` | Bad Request | Validação: nome vazio, lista vazia, WAV ausente, marcador inválido, fala > 1.200 chars |
| `404` | Not Found | Recurso inexistente, rota desconhecida, ou caminho fora de `/api/*` |
| `405` | Method Not Allowed | Caminho existe, método não |
| `413` | Payload Too Large | Corpo acima de 32 MiB (WAV/amostra em base64) |
| `500` | Internal Server Error | Falha inesperada (SQLite, disco). A mensagem vai no JSON e o stack no log |

## Mensagens de validação da api

| Mensagem | Causa | Resolução |
|---|---|---|
| `nome da voz é obrigatório` | `POST /api/voices` sem `name` | preencha o nome |
| `envie uma amostra de voz (data URL)` | `POST /api/voices` sem `ref` | grave pelo microfone ou escolha um arquivo |
| `amostra grande demais (máx. 8 MiB)` | WAV/MP3 acima do limite | corte a amostra (5–15 s bastam) |
| `voz sem amostra` | `GET /api/voices/{id}/ref` numa voz sem arquivo | recrie a voz |
| `envie o wav gerado (data URL)` | `POST /api/audios` sem `wav` | a UI sempre envia |
| `envie o wav da nova versão` | `POST /api/audios/{id}/versions` sem `wav` | idem |
| `dê um nome ao lote` | `POST /api/batches` sem `name` | preencha o nome |
| `cole ao menos uma fala` | lote sem `lines` válidas | cole ao menos uma linha |
| `lote sem falas` | `POST .../generate` num lote vazio | adicione falas |
| `fala vazia` | `POST .../lines` com texto em branco | escreva a fala |
| `lista de reordenação inválida` | `ids` não cobre exatamente as falas do lote | recarregue a tela |
| `dê um nome ao roteiro` | `POST /api/scripts` sem `name` | preencha o nome |
| `marcador inválido: "…" (use [s1], [s2]…)` | linha começa com `[` e não é `[sN]` | corrija ou remova o colchete |
| `há uma fala vazia no roteiro` | marcador sem texto | escreva a fala |
| `máximo de 1.200 caracteres por fala` | fala longa demais | divida em duas falas |
| `roteiro sem falas` | `POST .../generate` num roteiro vazio | escreva o roteiro |
| `faltam vozes: fala 2, fala 5` | slots sem voz | escolha a voz de cada slot |
| `dê um nome ao projeto` | `POST /api/projects` sem `name` | preencha o nome |
| `… não encontrado` | id inexistente (`áudio`, `voz`, `lote`, `roteiro`, `projeto`, `fala`, `versão`) | a UI normalmente já recarrega a lista |

## Erros do motor (propagados)

| Mensagem | Origem | Resolução |
|---|---|---|
| `motor 500 — <detalhe>` | resposta não-2xx de `/v1/audio/speech` | veja o log do container `tts-*`; muitas vezes é OOM de VRAM |
| `input is MP3, not WAV` | amostra de voz salva antes da conversão automática | reenvie a amostra (a api converte mp3/webm/ogg para WAV com ffmpeg) ou edite a voz trocando a referência |
| `o motor não devolveu áudio` | resposta vazia ou sem WAV | confira se `TTS_URL` aponta para o motor do perfil ativo |
| `WAV …/…bits não suportado (pcm 16)` | motor devolveu float/24 bits | use `response_format: wav` e motor GGUF/sglang compatível |
| `WAV com N canais não suportado (mono)` | áudio estéreo | o Higgs gera mono; confira o motor |
| `trechos com sample rates diferentes` | dois trechos com rate distinto | fixe `VITE_TTS_SAMPLE_RATE`/`TTS_SAMPLE_RATE` |
| `fala 3: slot s2 sem voz` | multi com slot sem voz no momento do job | escolha a voz do slot e gere de novo |
| `AbortError` / `cancelado` | botão **Parar** | — |
| timeout de 300 s | geração da fila travada | reinicie o container do motor |

## Erros no navegador

| Mensagem | Causa | Resolução |
|---|---|---|
| `backend offline · Failed to fetch` | api fora do ar ou `API_URL` errado | `docker compose logs api` |
| `backend ok · motor offline (sem conexão)` | api up, motor down | suba o perfil do motor |
| `microfone exige https ou localhost` | `getUserMedia` indisponível | acesse por `localhost` ou use TLS |
| `não consegui abrir o microfone: …` | permissão negada / sem dispositivo | libere a permissão no navegador |
| `não consegui usar a gravação: …` | `decodeAudioData` falhou no blob | grave novamente (Chrome grava webm/opus) |
| `gravação curta demais (grave 5 a 15 s)` | menos de ~0,4 s | grave mais tempo |
| `escreva a fala antes de gerar` | texto vazio | escreva o texto |
| `escolha uma voz para ouvir` | “♪” sem voz selecionada | escolha uma voz |
| `essa coluna está vazia` | import de CSV/XLSX numa coluna em branco | escolha outra coluna |
| `arquivo sem linhas` | import de arquivo vazio | confira o arquivo |
| `não consegui carregar a base` | `?reuse=` de áudio excluído | abra outro áudio |
| `Página não encontrada` | path sem rota | volte pelo menu |

## Onde investigar

| Sinal | Onde olhar |
|---|---|
| Request falhou | `docker compose logs api` — uma linha por request com status e ms |
| Erro do modelo | `docker compose logs tts-vulkan` (ou o perfil ativo) |
| Fila parada | `GET /api/health` → `queue.busy/pending` |
| Motor preso em “aguardando os pesos” | `docker compose logs weights` (download em curso) e `docker compose ps -a \| grep weights` |
| Estado do acervo | `GET /api/stats`, `data/studio.db` |
| Regressão de fluxo | `cd server && npm run smoke` (roda tudo num diretório temporário) |
