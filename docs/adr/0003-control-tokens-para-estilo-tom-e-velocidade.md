# 0003 — Estilo, tom e velocidade como control tokens

## Status

aceito

## Contexto

A UI precisava de seletores simples (“Dramático”, “Grave”, “0.85×”) como no estúdio que
serviu de referência. O motor do Higgs não tem parâmetros `style`/`tone`/`speed`: ele
entende **control tokens inline** (`<|emotion:…|>`, `<|style:…|>`, `<|prosody:…|>`),
documentados no PROMPTING do modelo.

## Decisão

Os seletores são atalhos que **inserem control tokens** no começo do texto, via
`web/src/delivery.ts` (`prefixFor`). O texto salvo em `audios.text` fica **limpo** (sem o
prefixo); o prefixo é aplicado na hora de gerar. O mesmo mapa é usado pelo servidor no
lote (`prefixForSpeed`), importado do mesmo arquivo.

## Consequências

- (+) Nenhum parâmetro novo no motor, nenhum fork do áudio.cpp.
- (+) Quem quiser controle fino continua digitando tokens na Biblioteca de tags.
- (+) “Ajuste simples” (trocar a velocidade) é só uma nova geração com outro token — vira
  versão, sem re-sample e sem perder o take anterior.
- (-) O catálogo do app é um subconjunto do que o modelo aceita (dramático/sério são
  combinações nossas, não tokens oficiais).
- (-) O texto enviado ao motor difere do texto exibido; quem depurar precisa lembrar do
  prefixo (está em `meta`/`params`).
