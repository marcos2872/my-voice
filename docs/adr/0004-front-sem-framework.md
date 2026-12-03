# 0004 — Front sem framework

## Status

aceito

## Contexto

O app é uma ferramenta local de um usuário, com 12 telas simples (formulários, listas,
player). As opções eram adotar React/Svelte (mais dependências, build extra, mais
conceitos) ou continuar no TypeScript puro que já existia, com Vite.

## Decisão

Seguir sem framework: roteamento por regex sobre `location.pathname` (`router.ts`), DOM
criado por um helper de ~40 linhas (`ui.ts`, função `h`) e cada tela exportando
`render(view, params, query)` que devolve opcionalmente uma função de limpeza.

## Consequências

- (+) Menos dependências, build em ~1 s, bundle de ~64 KB (o `xlsx` fica de fora, em chunk
  próprio).
- (+) A limpeza explícita por rota resolve o que costuma vazar: timers de polling, players.
- (-) Sem reatividade: cada ação relevante chama `go(path, true)` ou repinta o pedaço afetado
  à mão. Tela grande exigiria mais disciplina.
- (-) Sem componentes reutilizáveis de verdade: o reuso é por funções (`shared.ts`), não por
  props/estado.
- Se o app crescer para vários usuários ou telas muito interativas, este ADR é o primeiro a
  revisar.
