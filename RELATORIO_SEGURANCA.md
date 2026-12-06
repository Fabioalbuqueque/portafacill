# Relatório de Segurança — PortaFácil

**Data:** 2026-12-06
**Branch:** `2026-11-28-37ol`
**Escopo:** Angular 20 SPA + Firebase (Auth, Firestore, Storage) + Cloud Functions
**Arquivos-chave analisados:** `firestore.rules`, `storage.rules`, `functions/index.js`, `src/app/services/portafacil.service.ts`, `src/app/components/login/login.component.ts`, `src/app/components/painel-sindico/painel-sindico.component.ts`, `package.json`, `functions/package.json`, `src/environments/*.ts`, `AUDITORIA_TECNICA.md`

---

## 1. Resumo executivo

O núcleo de segurança do projeto foi **melhorado de forma expressiva** na revisão recente (commit `241036b` "P0 segurança"). O item mais crítico — o código de liberação do condomínio ser lido pelo cliente e validado no front-end — **foi corrigido**: agora a validação acontece no servidor (Cloud Function `entrarComoPorteiro`) e o Firestore bloqueia a leitura da coleção `condominios` por porteiros/anônimos.

**Pendências críticas que continuam abertas:**

1. **Cloud Function ainda não foi deployada** (`AUDITORIA_TECNICA.md` seção 3). Sem `firebase deploy --only functions`, o login do porteiro falha silenciosamente e **nenhum token é emitido** — ou pior, se alguém editar a URL para apontar a uma function de teste, o app roda com o código validado localmente (que ainda existe: `verificarCodigoLiberacao` em `portafacil.service.ts:1434-1454` lê o `codigoLiberacao` do Firestore direto, o que era seguro só quando a leitura era pública). **Essa função morta é uma bomba-relógio**: se alguém a chamar, o cliente vaza o código.
2. **`portafacil.service.ts:1383-1429` (`codigoLiberacao`)** ainda faz fallback que **lê `condominios/{id}.codigoLiberacao` no Firestore** e grava um novo código no mesmo doc — comportamento que só é legítimo para síndico autenticado, mas o código **não verifica isso antes de ler**, e a função pública `verificarCodigoLiberacao` pode ser chamada a partir de qualquer ponto do app (hoje só o login a chamava).
3. **Coleção `porteiros` é pública** (`firestore.rules:84`) — o sigilo "real" é o código, mas os **nomes de porteiros de todos os condomínios são enumeráveis** e a lista de condomínios **também vaza** (o listener em `portafacil.service.ts:353-382` usa `porteiros.condominio` como chave).
4. **Vulnerabilidades em dependências**: 38 (5 critical, 18 high, 15 moderate) no `package.json` raiz e 9 (1 high) em `functions/`.

---

## 2. Inventário de vulnerabilidades

### 2.1 — Dependências com advisory ativo

`npm audit --omit=dev` (raiz, 38 itens):

| Pacote | Gravidade | Descrição (resumo) |
|---|---|---|
| `websocket-driver` (transitivo) | high | 11 CVEs: DoS por compressão, exaustão de memória, crash em chunk de TCP |
| `@angular/core` / `@angular/forms` / `@angular/platform-browser` | moderate | transítivos puxam `@trapezedev/project`, `mergexml`, `rimraf`, `replace`, `xcode`, `sharp` (libvips) |
| `sharp` (transitivo via `@trapezedev/project`) | high | `libvips` com CVE-2026-33327/33328/35590/35591 |
| `picomatch` (transitivo via `@angular-devkit/core`) | high | ReDoS via extglob quantifier |
| `mergexml` | moderate | ReDoS |
| `rimraf`, `del`, `replace` | moderate | path-traversal / glob |

`npm audit` (functions/, 9 itens): o maior risco é **`websocket-driver`** (transitivo do `firebase-functions`/`firebase-admin` via gRPC) — 1 high. É o mesmo pacote da raiz.

**Recomendações:**
- Rodar `npm audit fix` em `functions/` (só dependências de runtime, sem impacto no deploy).
- Na raiz, a maioria é transitiva de tooling do Angular CLI/Capacitor — **não vaza para o bundle** porque é `devDependency` ou de build. Priorizar `npm audit fix --force` só se o build reprojetar; na prática, `@angular/*` em versão 20.3.19 (fix) já cobre.
- **Ação imediata:** remover `@anthropic-ai/claude-code` de `package.json:21` (dependência de dev-tooling de LLM em uma app de porteiro não pertence ao runtime — auditoria anterior já apontou; `AUDITORIA_TECNICA.md:98`).

### 2.2 — Firestore rules

**Boas práticas que estão aplicadas (reconhecer):**
- `isSindico()` exige `request.auth != null` + role != `porteiro` + e-mail case-insensitive (linhas 11-13, 34-36).
- Subcoleções `encomendas`/`historico`/`relatorios` são fechadas para porteiros de **outro condomínio** via `myCondoId() == condoId` (linhas 67, 71, 75).
- `codigoLiberacao` **não pode ser reescrito por ninguém** exceto o dono do doc (`noCodigoEscreve`, linhas 25-30) — regra correta para o sigilo P0.
- `tentativasLoginPorteiro` (linhas 89-92): `read: false` / `write: false` — **o cliente nunca lê** a lista de bloqueio, o que impede enumerar quem já foi bloqueado. Correto.
- `porteiros` (linha 84-85): leitura pública, escrita só síndico.

**Vulnerabilidades / fraquezas:**

| # | Onde | Descrição |
|---|---|---|
| F1 | `porteiros` (linha 84) | **Leitura pública** expõe o nome de cada porteiro de cada condomínio, permitindo mapear quem trabalha em qual prédio (enumeração + social-engineering / furto de identidade no login). Mitigação: exigir auth na leitura e mover a lista de login para um `porteirosPublicos` com `nome` + `condominio` (mesmos campos) mas com política de retenção — ou exigir auth no mínimo. |
| F2 | `sindicos` (linha 34-48) | A leitura é por `request.auth.token.email.lower() == resource.data.nome.lower()` — **a coleção inteira é iterável** por qualquer síndico, e o campo `nome` (que é o e-mail) vaza para **outros síndicos** (a condição compara `token.email` contra `resource.data.nome`, mas `allow read: if isSindico() && ...` ainda permite `list` da coleção — cada doc só passa o `resource.data.nome` check, então síndico A lê síndico B que não seja ele, e o `codigoLiberacao` de B vem junto **em memória**, mesmo que o app não o use). |
| F3 | `condominios` (linha 56) | `allow read: if isSindico()` — qualquer síndico lê **todos os condomínios** (incluindo `codigoLiberacao` de terceiros). As regras não escopam por `request.auth.token.email` ou `nome`. |
| F4 | `encomendas/historico/relatorios` (linhas 67, 71, 75) | `allow read, write: if isPorteiro() && myCondoId() == condoId \|\| isSindico()` — o `\|\|` faz **qualquer síndico poder escrever em qualquer condomínio**, o que é a exceção mais permissiva das regras. Se um token de síndico vazar, um atacante com claims de síndico pode gravar/apagar encomendas de todos os condomínios. |
| F5 | `codigoLiberacao` em `sindicos` (linha 42) | O síndico pode **gravar** `codigoLiberacao` (novo) no doc do seu e-mail (`allow create`). Não há restrição que impeça um síndico de criar um doc com `codigoLiberacao` de **outro** condomínio (o `create` compara `token.email` com o `nome` do doc, não do condomínio). O `codigoLiberacao` de A pode ser gravado no doc de A mesmo que `condominio` de A seja B. |

### 2.3 — Storage rules

**Bom:** PDFs exigem auth + escopo por condomínio + tipo `application/pdf` + 10MB.

**Fraqueza:**
| # | Onde | Descrição |
|---|---|---|
| S1 | `storage.rules:6` | O wildcard `{fileName}` não restringe o formato do nome. O upload em `portafacil.service.ts:1550` usa `relatorios/{condoId}/{reportId}.pdf` e `reportId` é `${Date.now()}_${Math.random().toString(36).slice(2,9)}` — **sem validação de formato no cliente** (`Math.random` não é PRNG). Se um síndico de outro condomínio tentar gravar em `relatorios/CONDOMINIO_OUTRO/...`, as regras bloqueiam por `condominioId`. Porém, **um porteiro** que esteja logado mas cujo `condominioId` seja `x` não consegue sobrescrever o PDF de outro condomínio — mas pode **apagar/gravar quantos quiser no seu**. |
| S2 | `storage.rules:14` | Sem restrição de **quantidade** de uploads por dia (DoS de storage — 10MB × N). Considerar cota por condomínio. |

### 2.4 — Cloud Function `entrarComoPorteiro`

| # | Onde | Descrição |
|---|---|---|
| C1 | `functions/index.js:35-50` | O rate-limit **só incrementa** `tentativas`; **não reseta** ao falhar. O reset acontece só se a `JANELA_MS` (10 min) passar. Um atacante com 8 tentativas/10 min por porteiro pode **forçar bloqueio** de um porteiro legítimo (DoS social). Aceitável, mas documentar. |
| C2 | `functions/index.js:66-69` | `Promise.all` lê `condominios/{slug}` **e** `porteiros/{slug}` em paralelo — se `condominios` não existir, a `condoSnap.exists` é false, a função retorna `permission-denied` com a mesma mensagem (linha 78) — **boa prática anti-oracle** já aplicada. |
| C3 | `functions/index.js:71` | `codigoEsperado !== codigo` — comparação **não em constante-time**. `codigo` é 6 dígitos; um timing attack prático em Cloud Functions é muito improvável, mas é uma vulnerabilidade teórica. Recomendar `crypto.timingSafeEqual` para comparar bytes. |
| C4 | `functions/index.js:26-28` | `slugPorteiro(nome, condominio)` — um porteiro com nome `joão silva` no condomínio `condo` vira `condo__joao_silva`. **Sem normalização Unicode** (`ç`, `ã`, `é` viram `_` via `toLowerCase().replace(/\s+/g,'_')` — acento vira literal). Se dois porteiros têm nomes `João` e `João` (um acentuado e outro não), **colidem**. |
| C5 | `functions/index.js:82-85` | `createCustomToken(porteiroId, { role, condominioId })` — o `uid` é o slug, **não um UID determinístico**. Se o porteiro for removido pelo síndico e recriado, o mesmo slug reemite um token válido. **Não há revogação de token.** Para revogar, precisa `deleteUser(uid)` no `firebase-admin/auth`. |
| C6 | `functions/package.json` | Sem `npm audit fix` aplicado; `websocket-driver` high. |

### 2.5 — Front-end (Angular)

| # | Onde | Descrição |
|---|---|---|
| V1 | `portafacil.service.ts:1373-1429` (`codigoLiberacao`) | **Fallback que lê `condominios/{id}.codigoLiberacao` no Firestore** (linha 1390). Com as novas regras, um **porteiro** tentando chamar isso recebe `permission-denied` (a leitura da coleção `condominios` só é de síndico) — ok. Porém, o código **grava** um novo código no doc `condominios/{id}` (linha 1405) se o campo não existir — essa escrita **só é permitida para síndico dono** (`noCodigoEscreve`). Um síndico de outro condomínio **não** consegue gravar (`noCodigoEscreve` compara `resource.data.get('codigoLiberacao')` contra o `request.resource.data`). Mas a função **não verifica o role antes de tentar** — o comportamento é assíncrono e falha silencioso (`.catch(console.error)`). |
| V2 | `portafacil.service.ts:1434-1454` (`verificarCodigoLiberacao`) | Função **morta** que ainda lê o código do Firestore e compara no cliente. **Deve ser removida** — se for chamada de qualquer ponto (hoje só o `login.component.ts` não a chama mais), ela **vaza o código** para a memória do cliente. |
| V3 | `portafacil.service.ts:327-338` (`initializeFirebaseSync`) | Chama `listenPorteiros()` no boot **antes** de qualquer auth — correto dado que `porteiros` é pública, mas **revela a lista de condomínios** (`porteiros.condominio` → `state.condominios`). Um atacante que abre o app sem login vê todos os condomínios cadastrados. |
| V4 | `login.component.ts:66-89` (`entrar`) | O código de liberação **digita no input** é enviado à Cloud Function. Se o app rodar sobre **HTTP** (não HTTPS), o código vai no clear text. Confirmar que o build de produção é servido em HTTPS e que o `fetch` em `portafacil.service.ts:763` vai para `https://...cloudfunctions.net` (já é o caso em `environment.ts`). **Sem HSTS header** no index.html (verificar no `public/index.html`). |
| V5 | `login.component.ts:139-151` (`solicitarCodigo`) | `setTimeout` de 2500ms — se o usuário trocar de tela, `this.tela.set('login')` pode sobrescrever o estado. **Bom** usar um `AsyncSubject`/timer cancelável. |
| V6 | `portafacil.service.ts:220-224` (`gerarCodigoLiberacaoAleatorio`) | `crypto.getRandomValues(new Uint32Array(1))` + `% 900000` — **mod bias** (distribuição não uniforme em 6 dígitos). 32 bits % 900000 ≈ 4.29 bilhões / 900 mil ≈ 4.78 — **viés ~0.0005%**, desprezível. Aceitável, mas usar `randomUUID()` ou `randomInt` do `crypto` para clareza. |
| V7 | `portafacil.service.ts:650-652` (`novoHistoricoId`) | `Math.random().toString(36)` para ID — **não é PRNG**; colisão improvável mas previsível. Aceitável para ID, não para token. |
| V8 | `login.component.ts:92-124` (`concluirCadastroInicial`) | **Cria conta de Firebase Auth com senha de no mínimo 4 caracteres** (`MIN_SENHA = 4` em `portafacil.service.ts:43`). **Frágil** — NIST 800-63B pede no mínimo 8 com verificação em lista (HIBP). Recomendar 8+ com verificação de password-strength. |
| V9 | `app-routing.module.ts` | Rotas vazias; o roteamento é feito por signal `tela` no componente. **Sem guard por role** — um usuário logado como porteiro **pode navegar** para `painel-sindico` (o component existe, mas os dados não vêm por rules — o app mostra tela vazia, não error). **Melhor UX + melhor segurança:** `canActivate` com `auth.role == 'sindico'` para `/painel-sindico`. |
| V10 | `portafacil.service.ts:236-248` (`saveSessionToStorage`) | Sessão (incluindo `predioNome` e `tsEntrada`) em `localStorage` — **qualquer script XSS** no domínio lê a sessão. Verificar `Content-Security-Policy` em `public/index.html` (não existe CSP header). |
| V11 | `portafacil.service.ts:1338-1348` (`abrirWhatsApp`) | `window.open(url, '_blank')` com `url` construído de `numero` (do `moradores` map, que vem do Firestore) e `mensagem` (que contém dados de encomenda). Se `enc.wpp` for controlado por um atacante (via `encomendas.wpp`), o `?text=` pode injetar. A mensagem é `encodeURIComponent`'d, **mas o número não é validado** (aceita `55` + dígitos — ok). **Melhor:** validar `numero` com regex `^\+?\d{10,13}$` antes do `window.open`. |
| V12 | `login.component.ts:45` | `constructor(public pf: PortafacilService)` — **exposição do serviço** no template; o template chama `pf.toast`, `pf.listarCondominios()`, etc. Não é vulnerabilidade por si só, mas **aumenta a superfície de XSS** se algum template usar `innerHTML`. **Confirmar** que nenhum template usa `[innerHTML]` — busquei: **nenhum** uso de `innerHTML` no `src/`. |
| V13 | `functions/index.js` + `portafacil.service.ts:763` | O cliente chama a Cloud Function **sem header de auth** (URL pública). A function lê `request.data` — **sem verificação de quem chama**. Qualquer um pode chamar `entrarComoPorteiro` com `nome`, `condominio`, `codigo` — o rate-limit é por slug, então 8 tentativas × 10 min **por porteiro × por IP** (na verdade por slug, sem IP). Um atacante **não precisa de 8 IPs** para tentar: ele é limitado a 8/10min **globalmente por porteiro** — **o bloqueio é global**, não por caller. Se um porteiro legítimo usa 7 tentativas e falha, o atacante só precisa de 1 para **exaurir** o limite. |

### 2.6 — Boas práticas a manter (reconhecer)

- **Código de liberação validado no servidor** — a correção P0.3 está bem feita.
- **Mensagens de erro não revelam qual campo falhou** (line 77 de `functions/index.js`).
- **Regras Firestore versionadas e no repo** (`firestore.rules`, `storage.rules`).
- **Sessão do porteiro só é restaurada** com claims válidas no token (`portafacil.service.ts:304-311`).
- **Nenhum `senha` persistida no Firestore** (`salvarSindicoFirestore` usa `deleteField`).
- **Máscara de WhatsApp** no histórico (`mascararWpp` em `plantao.util.ts`, usado em `painel-sindico.component.html:108`).
- **Recuperação de senha via e-mail** (`sendPasswordResetEmail` em `portafacil.service.ts:873`) — **não mais fake**, contrariando a auditoria anterior.

---

## 3. Recomendações (por prioridade)

### P0 — Crítico (bloquear release)

| # | Ação |
|---|---|
| P0.1 | **Deploy da Cloud Function** — `firebase deploy --only functions`. Sem isso, o login de porteiro não funciona. |
| P0.2 | **Remover `verificarCodigoLiberacao`** (`portafacil.service.ts:1434-1454`) — código morto que lê o código no cliente. |
| P0.3 | **Restringir leitura da coleção `condominios`** às regras: adicionar `&& request.auth.token.email in [resource.data.nome]` (ou similar) para que um síndico **só leia o doc do seu condomínio**. Hoje, qualquer síndico lê todos (F3). |
| P0.4 | **Restringir leitura da coleção `sindicos`** ao próprio doc: exigir `request.auth.token.email == resource.data.nome` **e** `resource.data.nome == resource.data.nome` (já feito para `create/update`), mas **o `list` da coleção** ainda expõe o campo `codigoLiberacao` de outros síndicos. Adicionar uma coleção `sindicosPublicos` (só `nome`+`whats`+`condominio`, **sem** `codigoLiberacao`) para leitura em lista, e `sindicos` (com `codigoLiberacao`) para leitura **só do próprio doc**. |
| P0.5 | **Rate-limit da Cloud Function por IP** (ou por token do caller), não só por slug. Adicionar header `X-Forwarded-For` via `request.rawRequest.ip` e manter contador separado. |
| P0.6 | **Comparação em constante-time** do código: `crypto.timingSafeEqual(Buffer.from(codigo), Buffer.from(codigoEsperado))` em `functions/index.js:77`. |

### P1 — Alto

| # | Ação |
|---|---|
| P1.1 | `npm audit fix` em `functions/` (só `websocket-driver` high é transitivo; verificar se `firebase-functions@6` ainda puxa). |
| P1.2 | **Validar `wpp`** em `abrirWhatsApp` (regex `^\+?\d{10,13}$`) antes do `window.open`. |
| P1.3 | **Aumentar `MIN_SENHA` para 8** e validar complexidade (letra, número). |
| P1.4 | **CSP header** no `public/index.html`: `default-src 'self'; script-src 'self'; connect-src 'self' https://*.firebaseio.com https://*.firebasestorage.googleapis.com https://us-central1-portafacill.cloudfunctions.net; img-src 'self' data:; style-src 'self' 'unsafe-inline'` — Angular precisa de `unsafe-inline` em estilo para o AOT, mas **evitar** `unsafe-inline` em script. |
| P1.5 | **HSTS** — adicionar `Strict-Transport-Security: max-age=31536000; includeSubDomains` no hosting (Firebase Hosting: via `firebase.json` `headers`). |
| P1.6 | **Guard por role** no `app-routing.module.ts`: `canActivate: [authGuard, roleGuard('sindico')]` para `/painel-sindico`; `roleGuard('porteiro')` para `/portaria`. |
| P1.7 | **Revogar tokens** de porteiro removido: quando o síndico chama `removerPorteiro`, a função deve fazer `deleteUser(porteiroId)` no `firebase-admin/auth` (não só `deleteDoc` no Firestore). |
| P1.8 | **Remover `@anthropic-ai/claude-code`** de `package.json:21` (não é dependência de runtime). |

### P2 — Médio

| # | Ação |
|---|---|
| P2.1 | `randomUUID()` ou `crypto.getRandomValues` com módulo `BigInt` para `novoHistoricoId` (substituir `Math.random`). |
| P2.2 | **Cota de Storage** por condomínio (ex.: 500 PDFs/mês) — adicionar `request.resource.metadata` check. |
| P2.3 | **Auditoria de dependências** no CI: `npm audit --audit-level=high` em pipeline. |
| P2.4 | **Logs de auditoria**: Cloud Function deve logar (Firebase Logging) cada tentativa de login com IP + slug + resultado — hoje não loga nada. |
| P2.5 | **Service worker**: `ngsw-config.json` faz prefetch; com regras de segurança novas, um bundle antigo em cache pode servir lógica que lê `codigoLiberacao` do Firestore. Forçar `updateStrategy: 'updateOnLoad'` e invalidar cache no deploy de regras. |
| P2.6 | **Mascarar `wpp`** em **todos** os pontos de exibição, não só no histórico (auditoria anterior citava `portaria.component.html:175`). |

---

## 4. Boas práticas de segurança presentes no projeto

- **Validação no servidor** do código de liberação (não no cliente) — `functions/index.js`.
- **Mensagens de erro uniformes** para não vazar qual campo falhou (anti-oracle).
- **Regras Firestore com claims customizados** (`role`, `condominioId`) — escopo por condomínio.
- **Código de liberação em constante de 6 dígitos** com `crypto.getRandomValues` — aleatoriedade aceitável.
- **Sessão de porteiro só é restaurada** com claims válidas no token.
- **Nenhum `senha` em texto claro no Firestore** — `salvarSindicoFirestore` remove o campo.
- **Máscara de WhatsApp** no histórico (LGPD).
- **Regras versionadas no repo** — `firestore.rules`, `storage.rules` em git.
- **Código de liberação não é reescrito** por ninguém que não seja o dono do doc (`noCodigoEscreve`).
- **Rate-limit** por porteiro na Cloud Function.
- **Recuperação de senha via e-mail real** (Firebase `sendPasswordResetEmail`), não fake.
- **Leitura pública de `porteiros`** justificada pela tela de login — mas mitiga F1.

---

## 5. Risco residual

| Categoria | Nível | Justificativa |
|---|---|---|
| Autenticação de porteiro | **Médio** | Rate-limit global por slug (P0.5), slug não-Unicode (C4), sem revogação de token (P1.7) |
| Autorização entre síndicos | **Alto** | Coleções `condominios` e `sindicos` são lidas por **qualquer** síndico (F2, F3) — um síndico vidente pode ver o `codigoLiberacao` de todos |
| Dados pessoais (LGPD) | **Médio** | WhatsApp mascarado no histórico, mas **não** nos docs de encomenda (`encomendas.wpp`); `wpp` em `historico` vem com a mensagem, não o número |
| DoS / storage | **Baixo-Médio** | Sem cota por condomínio; DoS por rate-limit exaustão (C1) |
| Dependências | **Médio** | 38 vulns na raiz (maioria transitiva de tooling); 9 em functions (1 high) |

---

## 6. Próximos passos sugeridos

1. **Hoje:** `firebase deploy --only functions` (P0.1). Sem isso, todo o fluxo de porteiro está inoperante.
2. **Esta semana:** P0.2, P0.3, P0.4, P0.5, P0.6 (6 horas de trabalho).
3. **Próxima sprint:** P1.1–P1.8 (qualidade + LGPD).
4. **Backlog:** P2.1–P2.6.
5. **CI:** `npm audit --audit-level=high` + `tsc --noEmit` + `firebase emulators` para testar regras (registrar cenários: porteiro A tenta ler `condominios` → falha; síndico A tenta escrever `encomendas` do condo B → sucesso; porteiro A tenta escrever `encomendas` do condo B → falha).
