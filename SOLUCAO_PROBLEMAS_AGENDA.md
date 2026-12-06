# 🔧 Solução de Problemas - Botão da Agenda

## Problema: Botão não está funcionando

### Causas Possíveis

#### 1. **Rodando em Browser (Web)**

**Sintoma:**
- Botão aparece cinza/desabilitado
- Ao clicar, mostra: "Funcionalidade disponível apenas no app mobile"
- Log no console: "⚠️ App está rodando em browser, agenda não disponível"

**Solução:**
- A agenda de contatos SÓ funciona em app nativo (Android/iOS)
- Para testar:
  ```bash
  # Abra o projeto no Android Studio
  npx cap open android
  ```
- Ou instale no celular:
  ```bash
  npm run build
  npx cap copy
  npx cap open android
  # No Android Studio: Run ▶
  ```

---

#### 2. **Permissão Negada**

**Sintoma:**
- App abre a agenda mas retorna erro
- Log no Logcat: "Permission denied"
- Mensagem no app: "Erro ao acessar a agenda"

**Solução:**

**a) Verificar AndroidManifest.xml:**
```xml
<!-- O arquivo deve ter essa linha -->
<uses-permission android:name="android.permission.READ_CONTACTS" />
```

**b) Dizer permissão ao app:**
1. Vá em **Configurações** do Android
2. **Apps** → **PortaFácil**
3. **Permissões**
4. **Contatos** → Diga **Permitir**

**c) Reinstalar o app:**
```bash
npx cap sync
npx cap open android
# No Android Studio: Uninstall → Run
```

---

#### 3. **Contatos Vazios na Agenda**

**Sintoma:**
- Agenda abre mas não tem contatos
- Ou tem contatos mas sem números

**Solução:**
1. Abra o app de **Contatos** do Android
2. Adicione um contato:
   - Nome: `Teste`
   - Telefone: `81999990000`
3. Volte ao PortaFácil
4. Clique no botão 📇

---

#### 4. **App Não Compila**

**Sintoma:**
- Erro de Gradle no Android Studio
- "Sync failed"

**Solução:**
```bash
# Execute em ordem:
npx cap sync
npx cap copy

# No Android Studio:
File → Invalidate Caches / Restart
```

---

#### 5. **Botão Não Aparece**

**Sintoma:**
- Tela de portaria abre mas não tem botão 📇

**Solução:**
- Verifique se está na aba "Entregas"
- Verifique se está logado como **porteiro** (não síndico)
- Recarregue a página: F5 no browser ou Reinstall no app

---

#### 6. **Número Não Preenche**

**Sintoma:**
- Agenda abre, seleciona contato, mas número não aparece no campo

**Solução:**
- Verifique o Logcat:
  ```
  grep -i "portafacil" logcat.txt
  ```
- Procure por:
  - `✅ Telefone selecionado: 81999990000` (sucesso)
  - `❌ Erro ao acessar agenda:` (falha)

---

## Checklist de Verificação

### Antes de Testar

- [ ] **Estou em app nativo?** (não browser)
- [ ] **Build é atualizado?** (`npm run build && npx cap copy`)
- [ ] **Permissão READ_CONTACTS** está no AndroidManifest.xml?
- [ ] **Digo permissão** ao app no Android?
- [ ] **Agenda tem contatos** com números?

### Durante o Teste

- [ ] **Botão 📇 visível** ao lado do campo WhatsApp?
- [ ] **Botão clicável?** (não cinza)
- [ ] **Agenda abre** ao clicar?
- [ ] **Contato selecionado**?
- [ ] **Número preenchido** automaticamente?
- [ ] **Log mostra** `✅ Telefone selecionado:`?

### Depois do Teste

- [ ] **Número correto** preenchido?
- [ ] **Formatado** direito? (ex: `81999990000`)
- [ ] **Mensagem** prévia atualizada?
- [ ] **Registrar encomenda** funciona?

---

## Logs para Diagnóstico

### No App (Console Web)

Abra **DevTools** (F12 no browser, ou use Chrome remote debug no Android):

**Sucesso:**
```
📇 Abrindo agenda de contatos...
✅ Telefone selecionado: 81999990000
```

**Falha:**
```
⚠️ App está rodando em browser, agenda não disponível
❌ Erro ao acessar agenda: [object Object]
```

### No Logcat (Android)

No Android Studio:
1. **View → Tool Windows → Logcat**
2. Filtrar por: `portafacil`
3. Procurar por:
   - `✅ Telefone selecionado:` (sucesso)
   - `❌ Erro ao acessar agenda:` (falha)
   - `READ_CONTACTS` (permissão)

---

## Dica Rápida

**Para testar rapidamente:**

```bash
# 1. Build
npm run build

# 2. Copiar
npx cap copy

# 3. Sincronizar
npx cap sync

# 4. Abrir
npx cap open android

# 5. No Android Studio
# - Selecione dispositivo
# - Uninstall (se já instalou antes)
# - Run ▶
```

---

## Se Ainda Não Funcionar

### 1. Verificar Versão do Plugin

```bash
npm list @capacitor/contacts
# Deve ser 2.0.0+
```

### 2. Verificar Versão do Capacitor

```bash
npm list @capacitor/core @capacitor/cli
# Ambos devem ser 5.0+
```

### 3. Limpar Cache

```bash
# No Android Studio:
File → Invalidate Caches / Restart

# No terminal:
rm -rf android/app/build
rm -rf .angular
```

### 4. Reinstalar Dependências

```bash
npm clean-install
npm run build
npx cap sync
npx cap copy
```

---

## Suporte

Se o problema persistir:

1. **Cole os logs** do console/Logcat
2. **Descreva** exatamente o que está acontecendo
3. **Informe** se está em browser ou app nativo
4. **Liste** os passos que levou
