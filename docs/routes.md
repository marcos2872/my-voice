# Rotas do front

Roteamento por regex sobre `location.pathname`, sem biblioteca (`web/src/router.ts`).
Cada rota devolve opcionalmente uma função de limpeza, chamada ao sair da tela — é o que
para o polling do lote/roteiro. Links internos usam `<a data-link>`: o clique é
interceptado e vira `pushState` + render (nada de recarregar a página).

| Caminho | Tela (módulo) | O que faz |
|---|---|---|
| `/` | Início (`routes/inicio.ts`) | Atalhos, últimos áudios, números do acervo, aviso local-only |
| `/gerar` | Gerar (`routes/gerar.ts`) | Texto + tags, voz, idioma, projeto, estilo/tom/velocidade, pausa, parâmetros do modelo |
| `/gerar/item/:id` | Áudio (`routes/audio.ts`) | Versões, regenerar, reutilizar como base, ajustes simples, renomear, excluir, WAV/MP3 |
| `/vozes` | Vozes (`routes/vozes.ts`) | Biblioteca: busca, ordenação, favoritas, arquivadas, criar voz (arquivo ou microfone) |
| `/vozes/:id` | Voz (`routes/voz.ts`) | Prévia com seed, perfil, amostra, transcrição, áudios com a voz |
| `/lotes` | Lotes (`routes/lotes.ts`) | Criar por lista colada ou import TXT/CSV/XLSX; lista de lotes |
| `/lotes/:id` | Lote (`routes/lote.ts`) | Progresso, falas (editar/reordenar/regenerar), gerar, ZIP |
| `/multi` | Multi-falante (`routes/multi.ts`) | Novo roteiro `[s1]/[s2]`, lista de diálogos |
| `/multi/:id` | Roteiro (`routes/script.ts`) | Editar roteiro, vozes por slot, pausas, prévia por fala, gerar |
| `/historico` | Histórico (`routes/historico.ts`) | Lista com busca, tipo e projeto |
| `/projetos` | Projetos (`routes/projetos.ts`) | CRUD de projetos com contadores |
| `/preferencias` | Preferências (`routes/preferencias.ts`) | Formato padrão, retenção, estado da api/motor, licença |

## Parâmetros de URL

| Query | Tela | Efeito |
|---|---|---|
| `?reuse=<audioId>` | `/gerar` | Carrega texto, voz e ajustes de um áudio do acervo ("reutilizar como base") |
| `?project=<id>` | `/historico` | Filtra pelo projeto (usado pelos links de `/projetos`) |

## Caminhos fora do catálogo

| Caminho | Comportamento |
|---|---|
| qualquer outro | Card “Página não encontrada” com o caminho |
| erro no render | Card “Não consegui abrir esta tela” + mensagem do erro |

## Shell

`web/src/layout.ts` monta uma vez: sidebar (Início, Estúdio, Acervo, Sistema),
botão **+ Nova criação** (modal com as quatro criações), cabeçalho com motor/conexão,
`<main id="view">`, player fixo e área de toast. `setActive(path)` marca o item atual e
define o título da aba (`<tela> · my-voice`).

## Fallback em produção

As URLs são caminhos reais (`/gerar`, `/lotes/…`). O dev server do Vite já devolve
`index.html` para qualquer path; em produção o host precisa do mesmo fallback SPA.
