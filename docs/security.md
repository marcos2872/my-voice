# Segurança

O my-voice é um app **de máquina única, sem usuários**. Não há login, sessão, token nem
permissão: quem alcança a porta, opera. Isso é uma escolha, não um esquecimento — e é o
motivo dos limites abaixo.

## Autenticação

| Esquema | Detalhes | Endpoints protegidos |
|---|---|---|
| Nenhum | A api só responde em `127.0.0.1:8787` no compose | — |

Não existe CORS porque tudo é **mesma origem**: o Vite faz proxy de `/api`, `/v1` e
`/health`; em produção o mesmo host serviria UI e api.

## Superfície exposta

| Porta | Alcance | Consequência |
|---|---|---|
| `web :5173` | `0.0.0.0` | Qualquer máquina da rede acessa a UI **e, pelo proxy, a api inteira** |
| `api :8787` | `127.0.0.1` | Só a própria máquina (o container publica em loopback) |
| motor `:8080` / `:8000` | loopback / `0.0.0.0` (SGLang) | Verifique se o SGLang precisa mesmo estar exposto |

Se a rede local não for confiável, publique o web só em loopback
(`- "127.0.0.1:5173:5173"`) ou pare o stack.

## Dados

| O quê | Onde | Sensibilidade |
|---|---|---|
| Amostras de voz (referência) | `data/voices/<id>.<ext>` | **Biometria** — trate como dado pessoal |
| Áudios gerados | `data/audios/<audioId>/<versionId>.wav` | Conteúdo criado |
| Metadados (textos, vozes, projetos) | `data/studio.db` | Indexa todo o acervo |
| Cache de MP3 | `data/audios/<id>/` (junto do WAV) | Derivado do WAV; sai com o áudio |

- O texto e o áudio **não saem da máquina**: o único destino é o motor local.
- `data/` fica no `.gitignore`. Backup é copiar a pasta inteira (com a api parada, ou
  copiando também `studio.db-wal`/`-shm`).
- Excluir uma voz apaga a amostra do disco, mas **mantém o nome** nos áudios já gerados
  (`meta.voiceName`), como a UI avisa.
- Excluir um projeto **não** apaga áudios: só desliga o vínculo.

## Consentimento de voz

O clone exige uma amostra autorizada. A UI pede confirmação explícita (“tenho autorização
para clonar esta voz”) e manda `consent: true`; a api só carimba `voices.consent_at` com
esse `true` — omitir o campo grava `null`. A gravação pelo
microfone usa `getUserMedia` só sob demanda: nada é capturado antes do clique em Gravar,
e as tracks são encerradas ao parar.

> Clonar a voz de terceiros sem autorização é ilícito em várias jurisdições. O campo de
> consentimento é registro de intenção, não uma verificação.

## Licença do modelo

Higgs TTS 3 é **research / non-commercial**. Criadores de conteúdo podem usar e
monetizar com atribuição obrigatória:

> “Este áudio foi criado com o Higgs Audio da Boson AI — https://www.boson.ai/higgs-audio”

Servir o modelo como API/produto exige licença comercial da Boson AI. O crédito aparece
na sidebar, no Início, nas Preferências, no `README` e no `creditos.txt` de todo ZIP.
Não remova essas menções.

## Proteções existentes

| Proteção | Descrição |
|---|---|
| Limite de corpo | 32 MiB por request (`413` acima disso) |
| Limite de amostra | 8 MiB por voz |
| Validação de entrada | Nome obrigatório, listas não vazias, marcadores `[sN]`, 1.200 chars por fala |
| XML/HTML no texto | O front cria nós com `textContent`; nada de `innerHTML` com entrada do usuário |
| Path traversal | Arquivos vivem sob `data/` e são nomeados por ids gerados, não por entrada do usuário |
| Cota de disco | `historyLimit` poda o acervo e apaga os arquivos |

## O que não existe

- Rate limiting, CSRF, 2FA, auditoria, criptografia em repouso.
- Multiusuário: qualquer pessoa com acesso à porta altera o acervo inteiro.
- Separação por projeto como permissão: é organização, não controle de acesso.
