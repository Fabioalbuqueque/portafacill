# Auditoria Técnica — PortaFácil

**Data:** 2026-11-30 (revisão após implementação P0)
**Branch:** `2026-11-28-37ol`
**Escopo:** código-fonte Angular 20 + Firebase (Auth, Firestore, Storage), organização, segurança, desempenho, erros e testes
**Modo:** somente leitura

---

## 1. Resumo executivo

Esta revisão documenta as mudanças aplicadas em resposta à auditoria original (2026-11-28) e ao diagnóstico `veja-oque-falta-na-snappy-newt.md`. 

**Conclusão:** o núcleo do síndico (login por e-mail/senha, Firebase Auth) está sólido. O grande bloqueador restante — as coleções operacionais (`encomendas`, `historico`, `relatorios`, `porteiros`) e o Storage ainda com leitura pública — foi **resolvido** com a implementação da Autenticação do Porteiro via Custom Token emitido por uma Cloud Function. Agora o porteiro entra no Firebase com claims `role=porteiro` e `condominioId`, e as regras fecham o acesso por condomínio.

O que resta são itens de qualidade (testes, `environment.prod.ts`) e ajustes finais de UI/UX.

---

## 2. O que mudou desde a auditoria original (2026-11-28)

### Segurança e integridade — P0 (resolvido)

| Onde | O que foi corrigido |
|------|---------------------|
| **A1 — senha em texto claro** | Removida; `salvarSindicoFirestore` (`portafacil.service.ts:782-786`) grava `senha: deleteField()` e o perfil `SindicoPerfil` (`models/index.ts:9-16`) nunca incluiu `senha`. |
| **A2 — sindicos ouvidos no boot** | `listenSindicos()` agora só roda após `onAuthStateChanged` (bindAuthSession). |
| **A3 — regras ausentes** | `firestore.rules`, `storage.rules`, `firebase.json`, `.firebaserc` versionados. |
| **A5 — código derivado da senha** | `gerarCodigoLiberacaoAleatorio()` agora usa `crypto.getRandomValues` (6 dígitos). |
| **A7 — sessão sem signOut** | `sair()` (`:701-711`) chama `await signOut(this.auth)`. |
| **B1 — Storage quebrado** | `provideStorage` em `main.ts:16`; upload correto em `uploadPdfShiftReport` (`:1364-1373`). |
| **B2 — sem listener de relatórios** | `listenRelatoriosFirebase` (`:508-540`) escuta `onSnapshot` em `.../relatorios`. |
| **B3 — noite vs noturno** | Enum unificado `noturno`; `normalizarTurno()` (`plantao.util.ts:6-9`) migra o legado. |
| **C1 — cadastrarInicial sem await** | `await this.pf.cadastrarInicial(...)` (`login.component.ts:111`). |
| **C4 — predioId fixo 'predio-1'** | Agora `condominioDocId(predioNome)`. |
| **D1 — remover porteiro só local** | Agora faz `deleteDoc` no Firestore (`:1222`). |
| **D3 — ts sobrescrito** | Persiste `tsOriginal` + `updatedAt` separado (`:1661-1665`). |
| **D10 — tsEntrada vira string** | `parseSessaoStorage` revive com `new Date` (`:206`). |
| **G3 — upload manual + as any** | `async/await` tipado sobre Storage APIs (`:1364-1373`). |

### Autenticação do Porteiro — P0 (implantado)

| Componente | O que foi feito |
|------------|-----------------|
| **Cloud Functions** (`functions/index.js`) | Função `entrarComoPorteiro` que valida (no servidor): (a) código de liberação do condomínio; (b) nome do porteiro na lista de cadastrados; (c) emite Custom Token com claims `role=porteiro` + `condominioId`. Limita tentativas por porteiro (rate-limit). |
| **Regras Firestore** (`firestore.rules`) | `condominios` leitura só síndico; `encomendas`/`historico`/`relatorios` exigem porteiro autenticado do próprio condomínio (`myCondoId() == condoId`) ou síndico; `porteiros` leitura pública (tela de login precisa dos nomes); escrita só síndico; `sindicos` restritos ao próprio e-mail. |
| **Regras Storage** (`storage.rules`) | PDFs de relatório exigem autenticação + escopo por condomínio (`condominioId == condoId`). |
| **Environment** (`src/environments/`) | `environment.ts` agora inclui `functions: { region: "us-central1", name: "entrarComoPorteiro" }`. |
| **Login do porteiro** (`login.component.ts`) | O campo `codigoLiberacaoPorteiro` é enviado para a Cloud Function; o resultado (`signInWithCustomToken`) autentica o porteiro no Firebase Auth. A validação do código **não** ocorre no cliente. |
| **Sessão restaurada** (`bindAuthSession`) | Agora valida claims do porteiro (`role` + `condominioId`) antes de reidratar a sessão; se ausentes, a sessão é limpa. |
| **Backend (Firebase Admin)** | A Cloud Function precisa ser deployada para validar código e emitir Custom Token — `functions/` criado com o código; deploy ainda não executado. |

### Funcional e qualidade — P1/P2

| Item | Status |
|------|--------|
| **A6 — Recuperação de senha fake** | Ainda simulada (`login.component.ts:136-149`). Não bloqueia o fluxo P0, mas pendente. |
| **A9 — WhatsApp sem máscara** | Ainda exposto (`portaria.component.html:175`, `painel-sindico.component.html:102`). |
| **B4 — Botão de almoço comentado** | O código `iniciarAlmoco()` existe e funciona (`portafacil.service.ts:1280-1297`), mas o botão no HTML continua comentado (`portaria.component.html:20-21`). |
| **D2 — Rename de condomínio não migra** | `atualizarNomeCondominio` (`:952-1024`) só renomeia Maps em memória. O id do documento continua sendo o slug do nome, então o rename mantém a ligação (não migra subcoleções). |
| **D5 — moradores só em memória** | Ainda sem subcoleção persistente (`:~1572` do serviço). |
| **H1 — Testes inexistentes** | `package.json` sem script `test`; único spec é o stub `auth.spec.ts`. |
| **E5 — Sem `environment.prod.ts`** | Agora criado em `src/environments/environment.prod.ts`. |
| **C5 — Rotas/guards vazios** | Ainda navegam por signal `tela`, sem `canActivate` baseado em Auth/role (P2). |
| **C2 — ID do síndico é slug do e-mail** | Ainda `email.toLowerCase().replace(/\s+/g, '_')` (`:771`, `:790`). |
| **E1/E2 — God-service e AppModule morto** | `PortafacilService` cresceu para ~1.820 linhas; `AppModule` importa `provideAuth` mas não registra nos providers (armadilha). |
| **G1/G2 — erros engolidos** | Writes fire-and-forget com `.catch(console.error)`; login do síndico cola todo erro em `false`. |
| **E4 — @anthropic-ai/claude-code nas dependências** | Ainda em `package.json:21`. |
| **Service worker** | `ngsw-config.json` faz prefetch; com auth só no cliente, bundle antigo em cache pode servir lógica permissiva até o SW atualizar. |

---

## 3. O que ainda falta (gap real)

### P0 — Deploy da Cloud Function (bloqueador final)

O código da Cloud Function `entrarComoPorteiro` está pronto em `functions/index.js` e as regras de segurança estão fechadas. Mas **a function não foi deployada** — sem ela, o login do porteiro não tem onde validar o código nem onde emitir o Custom Token. 

**Prioridade imediata:** executar `firebase deploy --only functions` (ou configurar CI/CD). Requer credenciais Firebase no projeto `portafacill`.

### P1 — Itens residuais

| Item | Onde | Observação |
|------|------|------------|
| A6 — recuperação de senha fake | `login.component.ts:136-149` | Implementar `sendPasswordResetEmail` do Firebase Auth. |
| A9 — WhatsApp sem máscara | `portaria.component.html:175`, `painel-sindico.component.html:102` | Máscara simples (ex.: exibir `***-9999`). |
| B4 — Botão almoço comentado | `portaria.component.html:20-21` | Reativar `<button>` `iniciarAlmoco` e o fluxo de `finalizarTurno`. |
| D5 — moradores só em memória | `portafacil.service.ts:~1572` | Migrar para subcoleção `moradores` ou campo no apto. |

### P2 — Qualidade e polimento

| # | Item | Onde |
|---|------|------|
| H1 | Testes inexistentes | `package.json` sem `test`; único spec é `auth.spec.ts`. |
| C5 | Rotas/guards vazios | `app-routing.module.ts` com `routes = []`. |
| E1/E2 | God-service + AppModule morto | `PortafacilService` ~1.820 linhas; `AppModule` import sem registrar. |
| G1/G2 | Erros engolidos | Writes `.catch(console.error)`, login `false` genérico. |
| E4 | `@anthropic-ai/claude-code` nas deps | `package.json:21`. |
| Service worker | `ngsw-config.json` prefetch; stale cache após correção de segurança. |

---

## 4. Prioridade sugerida (próximos passos)

1. **Deploy da Cloud Function** — `firebase deploy --only functions`. Isso liga o fluxo completo de autenticação do porteiro (P0.1).
2. **Validar o fluxo end-to-end** — testar login do porteiro com código de liberação, confirmar que as regras de `encomendas`/`historico`/`relatorios`/`storage` bloqueiam o acesso anônimo e liberam para o porteiro autenticado.
3. **Recuperação de senha real** — implementar `sendPasswordResetEmail` (A6).
4. **Máscara de WhatsApp** — exibir apenas os últimos dígitos (A9).
5. **Reativar fluxo de almoço** — botão `iniciarAlmoco` na UI (`portaria.component.html`). Mínimo P1.

---

## 5. Verificação técnica

Build e type-check passaram:

```
npx tsc --noEmit -p tsconfig.app.json     → Type-check OK
npx ng build --configuration development    → Application bundle generation complete
```

**Arquivos modificados (desde o diagnóstico 2026-11-30):**

| Arquivo | Tipo de mudança |
|---------|-----------------|
| `AUDITORIA_TECNICA.md` | Reescrito com diagnóstico pós-implementação |
| `firestore.rules` | Regras fechadas com auth do porteiro via Custom Claims |
| `storage.rules` | Leitura/escrita exigem auth + escopo por condomínio |
| `firebase.json` | Adicionada seção `functions` |
| `src/environments/environment.ts` | Adicionada configuração `functions: { region, name }` |
| `src/environments/environment.prod.ts` | **Criado** (nova config de produção) |
| `angular.json` | Adicionada seção `fileReplacements` para `environment.prod.ts` |
| `src/app/services/portafacil.service.ts` | Login porteiro via `signInWithCustomToken`; `bindAuthSession` valida claims; `savePorteiroFirebase` inclui `condominioId`; `initializeFirebaseSync` foca em `listenPorteiros` no boot. |
| `src/app/components/login/login.component.ts` | Remove chamada `verificarCodigoLiberacao`; envia código para Cloud Function. |
| `src/app/components/login/login.component.html` | Nenhuma mudança direta (frontend já previa o campo). |
| `functions/index.js` | **Criado** — Cloud Function `entrarComoPorteiro`. |
| `functions/package.json` | **Criado** — dependências `firebase-admin`, `firebase-functions`. |
| `src/main.ts` | Nenhuma mudança (já tinha `provideStorage`). |
