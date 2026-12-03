# Uso

Guia das telas. Tudo é local: o texto e o áudio não saem da máquina.

## Início (`/`)

Atalhos para as quatro criações (áudio, lote, multi-falante, voz), os últimos áudios com
play/download e os números do acervo (áudios, vozes, projetos, minutos). O rodapé traz o
crédito/licença do modelo.

## Gerar (`/gerar`)

1. Escreva a fala. Use os chips em **Biblioteca de tags** (emoção, estilo, prosódia, sfx)
   ou um **Preset** para começar. As tags de entrega vão no início; pausas/efeitos, no
   meio, junto da onomatopeia.
2. À direita, escolha **Voz** (ou nenhuma), **Idioma** (metadata), **Projeto**,
   **Tom**, **Estilo** e **Velocidade** — esses três viram control tokens no texto.
3. Opcional: **Pausa entre trechos** (só vale a partir de 600 caracteres, quando o texto é
   dividido) e **Parâmetros do modelo** (temperatura, top_p, top_k, max tokens, seed).
4. **Gerar áudio**. O status mostra `trecho 2/3…` quando há divisão; ao terminar, o WAV
   toca no player e o card oferece abrir detalhe, WAV e MP3.

Limites: 4.000 caracteres na caixa (acima de 600 o texto é dividido em trechos e emendado
sem cortar palavras).

## Áudio gerado (`/gerar/item/:id`)

- **Versões**: cada regeneração/ajuste vira uma versão; a atual vem marcada. Dá para
  ouvir, baixar e eleger outra como atual.
- **Ações**: `Regenerar (nova versão)` (novo take), `Reutilizar como base` (leva texto +
  ajustes para `/gerar`), `Ajustes simples` (troca a velocidade e gera versão de ajuste),
  `Renomear`, `Excluir`.
- **Sobre**: projeto, formato, vozes por slot (no multi). O nome da voz fica congelado no
  metadado mesmo se a voz for excluída.

## Vozes (`/vozes`)

- Busca por nome/descrição, ordenação (atualizadas, criadas, nome), filtros ★ favoritas e
  arquivadas.
- **+ Criar voz**: grave pelo microfone (**● Gravar** → **■ Parar**, contador em segundos)
  ou escolha um arquivo; informe nome, descrição, idioma, transcrição exata da amostra e
  confirme a autorização. Amostra ideal: 5–15 s, sem música.

## Voz (`/vozes/:id`)

- **Prévia**: frase fixa de ~5 s; mude a **seed** para outra leitura (a voz não muda).
- **Amostras**: player da referência + transcrição editável (corrigir melhora o clone).
- **Perfil**: tipo, idioma, amostras, consentimento, duração, usos, última utilização.
- Ações: favoritar, editar, duplicar, arquivar, excluir (o histórico mantém o nome).

## Lotes (`/lotes`)

1. **Colar lista**: uma fala por linha (linhas em branco são ignoradas), nome do lote,
   voz padrão (`Escolher por fala` ou fixa) e projeto.
2. Ou **Importar arquivo** (TXT, CSV, XLSX): escolha a coluna das falas na prévia.
3. `Criar lote para revisão` → abre o lote em rascunho.

## Lote (`/lotes/:id`)

- Barra de progresso (`3 de 3 concluídos`), pendentes/ falhas, voz padrão e projeto.
- Por fala: ouvir, baixar, editar (texto/voz/velocidade), regenerar só ela, subir/descer,
  excluir. `+ Adicionar fala` no fim.
- `Gerar lote` enfileira no servidor (pode fechar a aba), `Baixar ZIP` traz os concluídos
  + `creditos.txt` + `lote.json`.

## Multi-falante (`/multi`)

1. Escreva o roteiro com `[s1]`, `[s2]` por fala — linha sem marcador continua a anterior.
   Pausa padrão em ms.
2. `Criar e revisar`.

No roteiro (`/multi/:id`): tabela **linha / slot / fala / pausa / prévia** (a prévia ouve
só aquela fala), painel **Falantes** com voz e nome de exibição por slot, e `Gerar áudio`,
que junta tudo (com as pausas) em **um** WAV.

## Histórico (`/historico`)

Lista de todo o acervo com busca no título/texto, filtro por tipo (gerados, multi, lote) e
por projeto. Cada linha: play, download e excluir.

## Projetos (`/projetos`)

CRUD com contadores de áudios, lotes e roteiros. Excluir um projeto **não apaga** nada:
só deixa os itens sem projeto. `ver acervo` abre o histórico filtrado.

## Preferências (`/preferencias`)

Formato padrão dos downloads (WAV/MP3), retenção do acervo (áudios; os mais antigos saem
com seus arquivos), estado da api/motor (modelo, endereço, fila, contagens) e a licença.

## Atalhos e detalhes

| Ação | Como |
|---|---|
| Criar algo novo de qualquer tela | **+ Nova criação** na sidebar |
| Trocar de tela | sidebar ou links internos (sem recarregar) |
| Player global | barra fixa embaixo: faixa atual, play/pause, seek, volume, anterior/próximo |
| Ver a versão do motor | badge no topo; clique no status para testar a conexão |
| Reusar um áudio | abra o áudio → `Reutilizar como base` |
