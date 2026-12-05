# Documentação — my-voice

Estúdio de voz local sobre o **Higgs TTS 3** (4B, Boson AI): texto → fala com clonagem por
referência, controle de estilo/tom/velocidade, lotes, multi-falante e acervo em SQLite.

| Documento | Descrição |
|---|---|
| [Arquitetura](architecture.md) | Peças (web, api, motor), fluxo de geração, fila, limites |
| [API](api.md) | Todos os 42 caminhos `/api/*`: corpo, resposta e erros |
| [Models](models.md) | 9 tabelas SQLite, tipos TypeScript e diagrama E/R |
| [Rotas do front](routes.md) | As 12 telas e o roteamento por regex |
| [Componentes](components.md) | Módulos do `web/` e do `server/`, com dependências |
| [Estado](state.md) | Estado vivo no cliente, preferências e parâmetros de URL |
| [Eventos e fila](events.md) | Fila `multi > line > batch`, polling, recuperação |
| [Configuração](config.md) | Variáveis de ambiente, portas, scripts, perfis do compose |
| [Segurança](security.md) | Local-only, consentimento de voz, dados e licença |
| [Erros](errors.md) | HTTP da API, validações e falhas do motor |
| [Uso](usage.md) | Guia por tela (Gerar, Vozes, Lotes, Multi, Acervo) |
| [ADRs](adr/) | Decisões de arquitetura (0001–0006) |

## Atalhos

- Subir tudo: `docker compose up --build` (motor escolhido em `COMPOSE_PROFILES` no `.env`) → <http://localhost:5173>
- Testes: `cd web && npm test` · `cd server && npm run smoke`
- Contrato do motor (OpenAI-compatible): `POST /v1/audio/speech`, `GET /health`
