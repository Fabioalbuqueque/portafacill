# Auditoria Técnica — PortaFácil

**Data:** 2026-11-28  
**Escopo:** código-fonte Angular 20 + Firebase (Auth, Firestore, Storage pretendido), organização, segurança, desempenho, erros e testes  
**Modo:** somente leitura — nenhum código foi alterado  
**Status do artefato:** arquivo criado porque `AUDITORIA_TECNICA.md` ainda não existia  

---

## 1. Resumo executivo

O PortaFácil é um SPA Angular standalone (bootstrap em `main.ts`) com estado centralizado em `PortafacilService` (~1.670 linhas), navegação por signal (`tela`) em vez de rotas, e sincronização parcial com Firestore.

Há núcleo funcional de cadastro inicial de síndico, login de porteiro por código de liberação, registro/retirada de encomendas e histórico. Porém a superfície de segurança está **criticamente frágil**: senhas em texto claro no Firestore, ausência de regras de segurança versionadas, autenticação de porteiro só no cliente, Storage mal configurado, recuperação de senha simulada e inconsistências que invalidam relatórios de turno.

**Veredito:** não está pronto para produção multi-condomínio com dados reais de moradores. Corrigir bloqueadores de segurança e integridade antes de evoluir features.

| Área | Avaliação |
|------|-----------|
| Arquitetura / organização | Frágil — god-service, AppModule morto, rotas vazias |
| Auth (síndico / porteiro) | Crítico — senha em claro; porteiro sem Firebase Auth |
| Firestore / regras | Crítico — regras ausentes no repositório |
| Storage / PDF de turno | Crítico — Storage não provisionado; `ref` incorreto |
| Controle de acesso | Alto — só UI; sessão restaurável sem revalidação |
| Encomendas / condomínios | Médio — funciona parcialmente; sync incompleto |
| Proteção de dados (LGPD) | Crítico — WhatsApp/senha expostos |
| Desempenho | Médio — listeners amplos; god-service |
| Erros | Médio — toasts + console; falhas engolidas |
| Testes | Crítico — quase inexistentes |

---

## 2. Mapa da arquitetura atual

```
main.ts (bootstrap standalone + Firebase Auth/Firestore + SW)
  └─ AppComponent (tela: login | lock | app)
       ├─ LoginComponent
       ├─ LockComponent (almoço — UI ativa, botão de entrada comentado)
       └─ PortariaComponent
            ├─ ModalRetiradaComponent
            └─ PainelSindicoComponent

PortafacilService  ← estado + Auth + Firestore + (Storage quebrado)
RelatorioPdfService ← jsPDF
auth.ts             ← stub vazio (não usado pelo fluxo real)
AppModule / AppRoutingModule ← mortos / rotas []
```

**Coleções Firestore observadas no código:**

| Coleção / path | Uso |
|----------------|-----|
| `condominios/{id}` | Cadastro de condomínios |
| `condominios/{id}/encomendas/{chave}` | Encomendas pendentes |
| `condominios/{id}/historico/{id}` | Histórico (limit 500) |
| `condominios/{id}/relatorios/{id}` | Shift reports (gravação sem listener) |
| `porteiros/{id}` | Nomes de porteiros |
| `sindicos/{id}` | Perfil + **senha em texto claro** |

**Ausente no repositório:** `firebase.json`, `firestore.rules`, `storage.rules`, `.firebaserc`, `environment.prod.ts`.

---

## 3. Achados (por gravidade)

Legenda: **Crítica** · **Alta** · **Média** · **Baixa**

---

### A. Segurança e proteção de dados

#### A1. Senha do síndico persistida em texto claro no Firestore
- **Arquivo:** `src/app/services/portafacil.service.ts`
- **Linhas:** 712–717, 643–646, 531–532, 1077–1079
- **Evidência:** `cadastrarInicial` monta `{ nome, senha, whats, condominio }` e `salvarSindicoFirestore` grava o objeto inteiro; `logarSindico` recoloca `sindico.senha` no state; `codigoLiberacao` usa `sindico.senha` para derivar o código.
- **Gravidade:** Crítica
- **Solução:** Nunca persistir senha no Firestore. Usar apenas Firebase Authentication; código de liberação deve ser token aleatório rotativo (ou Custom Claims / doc dedicado), não hash da senha.

#### A2. Coleção `sindicos` escutada por qualquer cliente na abertura do app
- **Arquivo:** `src/app/services/portafacil.service.ts`
- **Linhas:** 205–210, 268–280
- **Evidência:** `initializeFirebaseSync` chama `listenSindicos()` sem exigir login; snapshot carrega todos os docs (incluindo senha) para o state local.
- **Gravidade:** Crítica
- **Solução:** Remover senha do documento; restringir leitura por regras; carregar perfil só após Auth e apenas do próprio síndico.

#### A3. Regras de segurança Firestore/Storage ausentes no projeto
- **Arquivo:** — (não existem `firestore.rules` / `storage.rules` / `firebase.json`)
- **Linhas:** N/A
- **Evidência:** busca no repositório retornou apenas `auth.spec.ts` como artefato de teste; nenhum arquivo de regras Firebase.
- **Gravidade:** Crítica
- **Solução:** Versionar regras com least privilege: síndico autenticado no próprio condomínio; porteiro com Auth ou Custom Token; negar leitura pública de `sindicos` e WhatsApps.

#### A4. Login de porteiro sem Firebase Authentication
- **Arquivo:** `src/app/services/portafacil.service.ts`, `src/app/components/login/login.component.ts`
- **Linhas:** serviço 470–508; login 68–76
- **Evidência:** `logarPorteiro` só valida nome na lista local + código de liberação e seta `sessao`/`tela`; não chama Auth.
- **Gravidade:** Crítica
- **Solução:** Criar usuários porteiro (Auth + claims `role`/`condominioId`) ou Custom Tokens emitidos por backend; regras Firestore devem exigir `request.auth`.

#### A5. Código de liberação determinístico e derivado da senha
- **Arquivo:** `src/app/services/portafacil.service.ts`
- **Linhas:** 605–610, 1048–1084, 1090–1120
- **Evidência:** `generateReleaseCode` é hash polinomial previsível de `` `${condominio}:${senha}` ``; logs de debug imprimem esperado/fornecido (1110–1114).
- **Gravidade:** Crítica
- **Solução:** Gerar código OTP/aleatório com validade; armazenar hash; não logar códigos; rate-limit tentativas.

#### A6. Recuperação de senha é simulada (não altera Auth/Firestore)
- **Arquivo:** `src/app/components/login/login.component.ts`
- **Linhas:** 131–144
- **Evidência:** `solicitarCodigo` só muda `recStep` e toast; `redefinirSenha` toast “sucesso” sem `updatePassword` / `sendPasswordResetEmail`.
- **Gravidade:** Alta
- **Solução:** Usar `sendPasswordResetEmail` (e-mail) ou fluxo OTP real com Cloud Functions; invalidar sessões.

#### A7. Sessão restaurada do `localStorage` sem revalidar Auth
- **Arquivo:** `src/app/services/portafacil.service.ts`
- **Linhas:** 180–202, 560–565
- **Evidência:** `restoreSessionFromStorage` faz parse e `tela.set('app')`; `sair()` não chama `signOut`.
- **Gravidade:** Alta
- **Solução:** Restaurar só após `authStateReady` / `onAuthStateChanged`; limpar storage no logout com `signOut`; tipar datas ao reidratar.

#### A8. Credenciais Firebase e senha padrão no cliente
- **Arquivos:** `src/environments/environment.ts` (L6–13); serviço L44; `README.md` (senha `1234`)
- **Evidência:** config completa no source; `SENHA_PADRAO_SINDICO = '1234'`; README documenta senha demo.
- **Gravidade:** Média (apiKey Firebase é esperada no client; senha padrão + falta de `environment.prod` eleva risco)
- **Solução:** `environment.prod.ts`; remover senha padrão; restringir Auth Domains; App Check.

#### A9. WhatsApp de moradores em histórico e UI sem mascaramento
- **Arquivos:** `portaria.component.html` L175; `painel-sindico.component.html` L102; models `wpp`
- **Evidência:** histórico exibe `h.wpp` completo; dados vão ao Firestore.
- **Gravidade:** Alta (LGPD)
- **Solução:** Minimizar retenção; mascarar na UI; bases legais/consentimento; regras por condomínio; criptografia em repouso via desenho de acesso.

---

### B. Firebase Storage / relatórios de turno

#### B1. `provideStorage` ausente; upload usa Firestore como Storage
- **Arquivos:** `src/main.ts` (providers sem Storage); `portafacil.service.ts` L4, L1214–1222
- **Evidência:** importa `Storage, ref, uploadBytes, getDownloadURL` mas injeta só `Firestore`; `ref(this.firestore as any, storagePath)`.
- **Gravidade:** Crítica (feature quebrada)
- **Solução:** `provideStorage(() => getStorage())`; injetar `Storage`; `ref(storage, path)`.

#### B2. Relatórios gravados sem listener de leitura
- **Arquivo:** `src/app/services/portafacil.service.ts`
- **Linhas:** 111–117, 1245–1269, 1633–1641
- **Evidência:** `salvarShiftReportFirebase` grava; state `relatorios` só atualiza em memória no `finalizarTurno`; não há `onSnapshot` em `.../relatorios`.
- **Gravidade:** Alta
- **Solução:** Listener por condomínio (como histórico) ou `getDocs` ao abrir a aba.

#### B3. Inconsistência `Turno`: `'noite'` vs `'noturno'`
- **Arquivos:** `models/index.ts` L3 (`'diurno' | 'noite'`); `login.component.html` L71 (`value="noite"`); `plantao.util.ts` L3 (`'noturno'`); serviço L1157–1167
- **Evidência:** login grava `noite`; `classificarPlantao` retorna `noturno`; filtro `turnoEvento === turnoAtual` falha → histórico do turno vazio no PDF.
- **Gravidade:** Alta
- **Solução:** Unificar enum (`noturno` ou `noite`) em models, UI e util; migrar dados.

#### B4. Fluxo de almoço / finalização de turno inacessível na UI
- **Arquivo:** `portaria.component.html`
- **Linhas:** 20–22
- **Evidência:** botão `iniciarAlmoco` comentado; `LockComponent` e `finalizarTurno` existem mas não há caminho principal de saída de turno.
- **Gravidade:** Média (funcionalidade incompleta)
- **Solução:** Reativar fluxo ou botão “Encerrar turno”; garantir PDF + logout.

---

### C. Autenticação, cadastro e controle de acesso

#### C1. `cadastrarInicial` é `async` mas o login não faz `await`
- **Arquivo:** `src/app/components/login/login.component.ts`
- **Linhas:** 106–114
- **Evidência:** `const ok = this.pf.cadastrarInicial(...)` — `ok` é `Promise`; `if (!ok)` nunca trata rejeição/false corretamente.
- **Gravidade:** Alta
- **Solução:** `const ok = await this.pf.cadastrarInicial(...)`; método `async`.

#### C2. ID do documento síndico vs e-mail
- **Arquivo:** `src/app/services/portafacil.service.ts`
- **Linhas:** 639–657
- **Evidência:** ID = `nome/email.toLowerCase().replace(/\s+/g, '_')` — não sanitiza `@`/`.`; frágil para regras e lookups.
- **Gravidade:** Média
- **Solução:** Usar `uid` do Firebase Auth como ID do perfil.

#### C3. Autorização só na UI (síndico vs porteiro)
- **Arquivos:** `portaria.component.ts` L83–94; serviço `confirmarRetirada` L1548–1550
- **Evidência:** bloqueios client-side; sem Custom Claims / regras.
- **Gravidade:** Alta
- **Solução:** Regras Firestore por role; opcionalmente Cloud Functions para mutações sensíveis.

#### C4. `predioId` hardcoded `'predio-1'`
- **Arquivo:** `src/app/services/portafacil.service.ts`
- **Linhas:** 504, 542
- **Evidência:** sessão sempre com `predioId: 'predio-1'`; isolamento real usa só `predioNome`.
- **Gravidade:** Média
- **Solução:** ID estável do doc `condominios/{id}` na sessão e nas queries.

#### C5. `AppRoutingModule` com rotas vazias — sem guards
- **Arquivo:** `src/app/app-routing.module.ts`
- **Linhas:** 4–9
- **Evidência:** `const routes: Routes = []`; navegação por `tela` signal.
- **Gravidade:** Média
- **Solução:** Rotas `/login`, `/portaria`, `/sindico` + `canActivate` baseado em Auth/role.

#### C6. Stub `Auth` local conflita conceitualmente com `@angular/fire/auth`
- **Arquivos:** `src/app/services/auth.ts` (classe vazia); `auth.spec.ts`; serviço importa Auth do Angular Fire
- **Evidência:** serviço local `providedIn: 'root'` vazio; único teste do projeto cobre o stub.
- **Gravidade:** Baixa
- **Solução:** Remover stub ou renomear; testar `PortafacilService`/guards reais.

---

### D. Integridade de dados e inconsistências funcionais

#### D1. `removerPorteiro` não remove no Firestore
- **Arquivo:** `src/app/services/portafacil.service.ts`
- **Linhas:** 979–998 vs `savePorteiroFirebase` 169–175
- **Evidência:** atualiza só state local; listener `listenPorteiros` reinsere o porteiro.
- **Gravidade:** Alta
- **Solução:** `deleteDoc` no ID correspondente; confirmar UX.

#### D2. `atualizarNomeCondominio` não migra docs no Firebase
- **Arquivo:** `src/app/services/portafacil.service.ts`
- **Linhas:** 813–884
- **Evidência:** renomeia Maps locais; não move `condominios/{id}` nem subcoleções; listeners usam path pelo nome.
- **Gravidade:** Alta
- **Solução:** ID imutável; nome só como campo; ou job de migração atômica.

#### D3. `saveEncomendaFirebase` sobrescreve `ts` com “agora”
- **Arquivo:** `src/app/services/portafacil.service.ts`
- **Linhas:** 1526–1537
- **Evidência:** `ts: new Date().toISOString()` no save, não `enc.ts` — perde horário da primeira chegada ao atualizar itens.
- **Gravidade:** Média
- **Solução:** Persistir `enc.ts` original; `updatedAt` separado.

#### D4. Chave de encomenda com `::` e nome do condomínio
- **Arquivo:** `src/app/services/portafacil.service.ts`
- **Linhas:** 1380–1389
- **Evidência:** `` `${condominio}::${bloco}-${apto}` `` como ID de documento.
- **Gravidade:** Baixa/Média
- **Solução:** Preferir ID opaco ou `bloco_apto` sob path já scoped ao condomínio.

#### D5. `moradores` (WPP) só em memória
- **Arquivo:** `src/app/services/portafacil.service.ts`
- **Linhas:** 1395–1401, 1439–1443
- **Evidência:** Map local; após refresh depende de dados já nas encomendas.
- **Gravidade:** Média
- **Solução:** Subcoleção `moradores` ou campo no apto; política LGPD.

#### D6. `cadastroInicialFeito` / `temCadastroInicial` desalinhados da UI
- **Arquivo:** serviço L98–101, L627–628; login usa `temPorteiroCadastrado()`
- **Evidência:** flag local não sobrevive ao reload; UI usa porteiros/condomínios dos listeners.
- **Gravidade:** Baixa
- **Solução:** Remover flag morta ou derivar só de dados remotos.

#### D7. Tipagem fraca (`as any`) em síndicos
- **Arquivo:** `portafacil.service.ts` L273, L651, L1066
- **Evidência:** `doc.data() as any` sem interface `Sindico`.
- **Gravidade:** Média
- **Solução:** Interface sem campo senha; validação/zod ou type guards.

#### D8. Blocos fixos A/B
- **Arquivo:** `portaria.component.html` L80–82, L116–160
- **Evidência:** select e listagens só A/B.
- **Gravidade:** Baixa (limitação de produto)
- **Solução:** Blocos configuráveis por condomínio.

#### D9. `stats().retirados` conta todo o histórico de retiradas
- **Arquivo:** `portafacil.service.ts` L105–108
- **Evidência:** filter em `historico` completo do condomínio (até 500), não “hoje/turno”.
- **Gravidade:** Baixa
- **Solução:** Alinhar métrica ao período do plantão/dia.

#### D10. Sessão reidratada: `tsEntrada` vira string
- **Arquivo:** `portafacil.service.ts` L189–198
- **Evidência:** `JSON.parse` sem `new Date(sessao.tsEntrada)` — quebra `classificarPlantao` / relatórios.
- **Gravidade:** Média
- **Solução:** Reviver datas na restauração.

---

### E. Arquitetura e organização

#### E1. God-service `PortafacilService`
- **Arquivo:** `src/app/services/portafacil.service.ts` (~1669 linhas)
- **Evidência:** Auth, CRUD condomínio/porteiro/encomenda, WhatsApp, almoço, PDF/Storage, toasts, session.
- **Gravidade:** Alta (manutenibilidade)
- **Solução:** Fatiar em `AuthService`, `CondominioService`, `EncomendaService`, `RelatorioService`, `SessionService`.

#### E2. Bootstrap dual / `AppModule` morto
- **Arquivos:** `src/main.ts` (bootstrap real); `src/app/app.module.ts` (providers Firebase incompletos, sem `provideAuth`)
- **Evidência:** app sobe via `bootstrapApplication`; módulo não é o entry.
- **Gravidade:** Média
- **Solução:** Remover `AppModule` ou migrar 100% para NgModule de forma consciente — não manter os dois.

#### E3. Indentação / qualidade irregular no serviço
- **Arquivo:** `portafacil.service.ts` (ex.: L161–178, L205–215, L639+)
- **Evidência:** métodos aninhados visualmente sob o constructor; comentários “ADICIONE”; imports não usados (`addDoc`, `HistoricoArquivado`).
- **Gravidade:** Baixa
- **Solução:** Formatar; limpar imports; lint (`@angular-eslint`).

#### E4. Dependência fora do domínio no `package.json`
- **Arquivo:** `package.json` L21
- **Evidência:** `"@anthropic-ai/claude-code": "^2.1.312"` em `dependencies`.
- **Gravidade:** Baixa
- **Solução:** Remover da app (após autorização).

#### E5. Sem `environment.prod.ts` / fileReplacements
- **Arquivos:** só `environment.ts`; `angular.json` production sem replacement de env
- **Gravidade:** Média
- **Solução:** Separar configs e `production: true`.

#### E6. README desatualizado
- **Arquivo:** `README.md` L56–57
- **Evidência:** “Porteiro: Nome + Cargo + Turno” / síndico senha `1234` — fluxo real exige código de liberação + e-mail Firebase.
- **Gravidade:** Baixa
- **Solução:** Atualizar documentação de login.

---

### F. Desempenho

#### F1. Listeners globais desde o boot
- **Arquivo:** `portafacil.service.ts` L205–210, L226–280
- **Evidência:** `porteiros`, `condominios`, `sindicos` com `onSnapshot` sem auth.
- **Gravidade:** Média
- **Solução:** Inscrever após login e por escopo; paginar.

#### F2. Effect recria listeners de encomendas/histórico
- **Arquivo:** `portafacil.service.ts` L152–158, L303–394
- **Evidência:** a cada mudança de condomínio ativo; há unsubscribe, mas custo de re-subscribe + logs.
- **Gravidade:** Baixa
- **Solução:** Manter; evitar logs verbosos em produção.

#### F3. Histórico limitado a 500, merge em memória
- **Arquivo:** L138, L368–380
- **Evidência:** merge com “outros condomínios” no array único.
- **Gravidade:** Baixa/Média
- **Solução:** State por condomínio; queries por dia.

#### F4. Toasts duplicados
- **Arquivos:** `painel-sindico.component.ts` L50–58, L81–93; serviço também chama `toast`
- **Evidência:** sucesso/erro emitidos duas vezes.
- **Gravidade:** Baixa
- **Solução:** Toast só em uma camada.

---

### G. Tratamento de erros

#### G1. Falhas Firebase engolidas com `console` + toast genérico
- **Arquivo:** `portafacil.service.ts` (vários `.catch`)
- **Evidência:** save encomenda/histórico/porteiro só loga; UI mostra sucesso mesmo se write falhar (ex. L1506–1516).
- **Gravidade:** Alta
- **Solução:** `await` writes; rollback otimista ou estado `pending/error`; mapear `error.code`.

#### G2. `signInSindico` retorna `false` sem mensagem específica
- **Arquivo:** L569–578
- **Evidência:** ignora `auth/wrong-password`, `user-not-found`, `too-many-requests`.
- **Gravidade:** Média
- **Solução:** Mapear códigos para mensagens e rate-limit UX.

#### G3. Upload PDF: Promise manual + cast `as any`
- **Arquivo:** L1214–1238
- **Evidência:** `new Promise` em torno de APIs já thenable; erro rejeita mas `assumirPortaria` pode deixar UX inconsistente.
- **Gravidade:** Média
- **Solução:** async/await com Storage tipado; não avançar troca de plantão se upload falhar (ou gravar relatório sem URL com flag).

---

### H. Testes

#### H1. Cobertura praticamente nula
- **Arquivos:** único `src/app/services/auth.spec.ts`; `package.json` sem script `test`
- **Evidência:** teste só “should be created” do stub Auth; sem Karma/Jest config aparente nos scripts.
- **Gravidade:** Crítica (qualidade)
- **Solução:** Adicionar `ng test` ou Vitest; testes unitários para `plantao.util`, chave de encomenda, auth flows mockados, regras com emuladores.

---

## 4. Funcionalidades incompletas / inconsistentes

| Item | Status | Onde |
|------|--------|------|
| Recuperação de senha | Fake | `login.component.ts` |
| Firebase Storage / PDF turno | Quebrado | `uploadPdfShiftReport` |
| Listagem remota de relatórios | Incompleta | sem listener |
| Almoço / troca de plantão | UI de entrada comentada | `portaria.component.html` |
| Remoção de porteiro persistente | Incompleta | só local |
| Rename de condomínio multi-tenant | Incompleto | só local |
| `HistoricoArquivado` | Modelo sem uso | `models/index.ts` |
| `Auth` service | Stub | `auth.ts` |
| Rotas / guards | Vazias | `app-routing.module.ts` |
| AppModule | Morto | `app.module.ts` |
| Cadastro inicial UX | Não faz login automático; Promise sem await | login + serviço |
| Turno noite/noturno | Inconsistente | models × plantao.util |
| README login demo | Desatualizado | `README.md` |
| Regras Firebase | Ausentes no repo | — |
| Testes automatizados | Ausentes | — |

---

## 5. Controles de acesso atuais (as-is)

| Papel | Como entra | O que a UI permite | O que o backend garante |
|-------|------------|--------------------|-------------------------|
| Síndico | Firebase e-mail/senha + doc `sindicos` | Painel, código, porteiros, PDF resumo, ver entregas | **Nada versionado no repo**; senha ainda no Firestore |
| Porteiro | Código + nome cadastrado (sem Auth) | Registrar/retirar encomendas, histórico | **Nada** se regras abertas; sem Auth não passa em regras restritas |
| Anônimo (app aberto) | Listeners no boot | — | Lê `sindicos`/`porteiros`/`condominios` se regras permissivas |

---

## 6. Priorização recomendada (sem implementar)

1. **P0 — Segurança:** regras Firestore/Storage; remover senha do Firestore; Auth para porteiros; App Check; não logar códigos.  
2. **P0 — Integridade:** corrigir Storage + turno `noite`/`noturno`; await no cadastro; delete porteiro no Firebase.  
3. **P1 — Sessão:** `signOut`, reidratar datas, guards/rotas.  
4. **P1 — LGPD:** mascarar WPP; escopo por condomínio; política de retenção do histórico.  
5. **P2 — Arquitetura:** fatiar `PortafacilService`; remover mortos; environments; testes + emuladores.  
6. **P2 — Produto:** recuperar senha real; encerrar turno na UI; blocos configuráveis; listener de relatórios.

---

## 7. Inventário rápido de arquivos auditados

| Path | Papel |
|------|--------|
| `src/main.ts` | Bootstrap + Firebase + SW |
| `src/environments/environment.ts` | Config Firebase (único env) |
| `src/app/app.module.ts` | Módulo legado não usado no boot |
| `src/app/app-routing.module.ts` | Rotas vazias |
| `src/app/app.component.*` | Shell por `tela` |
| `src/app/models/index.ts` | Tipos de domínio |
| `src/app/services/portafacil.service.ts` | Núcleo |
| `src/app/services/relatorio-pdf.service.ts` | PDF |
| `src/app/services/auth.ts` + `.spec.ts` | Stub |
| `src/app/utils/plantao.util.ts` | Plantões |
| `src/app/components/login/*` | Login/cadastro/recuperação |
| `src/app/components/portaria/*` | Operação portaria |
| `src/app/components/painel-sindico/*` | Painel síndico |
| `src/app/components/lock/*` | Tela almoço |
| `src/app/components/modal-retirada/*` | Retirada |
| `package.json` / `angular.json` / `ngsw-config.json` | Build/PWA |
| `README.md` | Docs |

**Não encontrado:** regras Firebase, testes de domínio, `environment.prod.ts`.

---

## 8. Conclusão

O PortaFácil demonstra um MVP coerente na UX de portaria (encomendas, WhatsApp, painel do síndico), mas a camada de confiança está invertida: **a maior parte do controle de acesso e da “segurança” vive no browser**, enquanto o Firestore carrega segredos (senha) e provavelmente permanece legível sem regras versionadas. Storage de relatórios está incorretamente implementado, e há bugs de modelo (`noite`/`noturno`, Promise sem `await`, delete de porteiro só local) que comprometem operações reais.

**Nenhuma correção foi aplicada.** Aguardo autorização explícita para implementar correções (sugestão: começar pelo P0 de segurança e pelos bugs de integridade listados na seção 6).
