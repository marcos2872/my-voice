# 0001 — API própria com SQLite e arquivos em vez de IndexedDB

## Status

aceito

## Contexto

A primeira versão guardava histórico (30 itens) e vozes no IndexedDB do navegador. Isso
não atendia três fluxos que o app precisava ter: lotes que continuam gerando com a aba
fechada, versões por áudio (regenerar/ajustar sem perder o take anterior) e um acervo que
sobrevive à troca/limpeza do navegador. Também não havia como o servidor gerar sozinho —
ele precisava dos blobs que só existiam no cliente.

## Decisão

Criar um serviço próprio (`server/`) em Node com `node:sqlite` (SQLite do próprio runtime,
sem dependência nativa) e os WAVs em `data/`, expondo `/api/*` para o front. O navegador
deixou de ser a fonte de verdade: envia o WAV gerado para a api salvar e lê o acervo dela.

## Consequências

- (+) O acervo sobrevive ao navegador; lote/multi rodam no servidor e continuam com a aba
  fechada; versões e metadados ficaram relacionais de verdade.
- (+) Zero dependência de banco: `node:sqlite` roda em Alpine sem compilar nada.
- (+) Backup = copiar `data/`.
- (-) Um processo a mais para subir; o app deixou de ser “só um site estático”.
- (-) `node:sqlite` ainda é experimental no Node; se incomodar, troca-se apenas `db.ts`
  por `better-sqlite3`.
- (-) O front ganhou uma etapa: persistir o WAV depois de gerar (`POST /api/audios`).
- Fora de escopo nesta decisão: vozes **semente** (amostras embutidas, exigiriam material
  licenciado) e **inéditas** (referência sintética). Ficou só a voz **clonada**.
