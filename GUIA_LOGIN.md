# 🔐 Guia de Login - PortaFácil

## Problema Identificado

Não era possível entrar no aplicativo pela web porque:
- ❌ Firebase Auth não estava sendo inicializado
- ❌ Firestore estava parcialmente configurado
- ❌ Storage não estava habilitado

## Solução Implementada

✅ Adicionado `provideAuth()` no `app.module.ts`
✅ Adicionado `provideStorage()` no `app.module.ts`
✅ Configuração completa do Firebase

## Como Testar

### 1. Recarregar a Página

```bash
# Se estiver rodando em desenvolvimento:
npm start
# Abrir http://localhost:4200

# Se estiver usando a build:
npm run build
npx serve dist/portafacil/browser
```

### 2. Verificar Tela de Login

**O que deve aparecer:**
```
┌─────────────────────────────────┐
│         PortaFácil              │
│                                 │
│ [Porteiro] [Síndico]           │
│                                 │
│ (Formulário de login)           │
│                                 │
│ [Entrar]                        │
└─────────────────────────────────┘
```

### 3. Testar Login como Síndico

**Passos:**
1. Clique na aba **"Síndico"**
2. Preencha:
   - **Email:** `seuemail@exemplo.com`
   - **Senha:** `1234` (ou sua senha)
3. Clique em **"Entrar"**

**Se for o primeiro acesso:**
1. Clique em **"Cadastrar novo síndico/condomínio"**
2. Preencha todos os campos
3. Clique em **"Concluir cadastro inicial"**

### 4. Testar Login como Porteiro

**Passos:**
1. Clique na aba **"Porteiro"**
2. Preencha:
   - **Condomínio:** Selecione da lista
   - **Código de liberação:** Peça ao síndico
   - **Seu nome:** Selecione da lista
   - **Cargo:** Escolha (Porteiro/Gerente/Zelador)
   - **Turno:** Escolha (Diurno/Noturno)
3. Clique em **"Entrar"**

**Nota:** O porteiro precisa:
- Estar cadastrado pelo síndico
- Ter o código de liberação correto
- Ter o cadastro inicial concluído

## Se Não Conseguir Entrar

### Cenário 1: "Acesso de porteiro ainda bloqueado"
**Causa:**
- Síndico ainda não concluiu o cadastro inicial
- Ou porteiros não foram cadastrados

**Solução:**
1. Entre como **síndico** primeiro
2. Clique em **"Cadastrar novo síndico/condomínio"**
3. Conclua o cadastro
4. Vá para a aba **"Síndico"** e cadastre os porteiros
5. Volte e entre como porteiro

### Cenário 2: "Código de liberação inválido"
**Causa:**
- Código errado
- Código não gerado ainda

**Solução:**
1. Entre como **síndico**
2. Vá para a aba **"Síndico"**
3. Copie o código de liberação
4. Use esse código para entrar como porteiro

### Cenário 3: "Email ou senha inválidos"
**Causa:**
- Email não cadastrado
- Senha errada

**Solução:**
1. Clique em **"Esqueci minha senha"**
2. Informe o email
3. Verifique a caixa de entrada
4. Siga o link para redefinir

### Cenário 4: Tela de "Sincronizando dados..."
**Causa:**
- Firebase ainda carregando

**Solução:**
- Aguarde 10-30 segundos
- Se não sumir, abra o Console (F12)
- Verifique erros de rede

## Verificação no Console

Pressione **F12** para abrir DevTools:

### Console deve mostrar:
```
✅ Firebase inicializado
✅ Firestore conectado
✅ Auth pronto
```

### Erros comuns:
```
❌ Firebase: Erro ao conectar
❌ Auth: Falha na inicialização
❌ Firestore: Permissão negada
```

## Checklist de Verificação

### Antes de Testar
- [ ] Build é atualizado? (`npm run build`)
- [ ] Firebase está configurado? (ver `environment.ts`)
- [ ] Conexão com internet ok?
- [ ] Navegador atualizado?

### Durante o Teste
- [ ] Tela de login aparece?
- [ ] Abas "Porteiro" e "Síndico" funcionam?
- [ ] Botão "Entrar" é clicável?
- [ ] Erros aparecem no console?

### Se Deu Erro
- [ ] Qual erro apareceu?
- [ ] O que está no console?
- [ ] Estava em qual tela?
- [ ] Que dados preencheu?

## Dica Rápida

**Para testar rapidamente:**

```
1. Abra http://localhost:4200 (ou seu domínio)
2. Aguarde 5 segundos (carregamento)
3. Clique em "Síndico"
4. Cadastre um novo síndico (se for primeiro acesso)
5. Cadastre porteiros na aba Síndico
6. Volte e entre como porteiro
```

## Se Ainda Não Funcionar

**Cole aqui:**
1. **Print** da tela que está aparecendo
2. **Mensagem de erro** (se houver)
3. **Logs do Console** (F12 → Console)
4. **O que você fez** (passo a passo)

**Vou te ajudar a resolver!** 🤝

## Suporte

- **Documentação:** `INTEGRACAO_AGENDA.md`, `STATUS_PROJETO.md`
- **Relatório:** `RELATORIO_BUILD.md`
- **Segurança:** `RELATORIO_SEGURANCA.md`
