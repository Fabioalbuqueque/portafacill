# 📱 Teste Rápido - Botão da Agenda

## ✅ O Que Foi Melhorado

- Botão **sempre visível** (não fica cinza)
- Dica **"Somente no app"** aparece quando em browser
- Feedback claro em cada situação
- CSS otimizado para mobile

## 🔄 Como Atualizar o App

### Opção 1: Android Studio (Recomendado)

```bash
# 1. Abra o projeto
npx cap open android

# 2. No Android Studio:
# - Selecione seu dispositivo
# - Clique em ▶ Run (Shift+F10)
```

### Opção 2: Comando Rápido

```bash
# 1. Build já atualizado ✅
# 2. Sincronizar
npx cap sync

# 3. Abrir no Android Studio
npx cap open android

# 4. No Android Studio: Run ▶
```

## 🧪 Teste Passo a Passo

### 1. Verificar Botão

**O que deve ver:**
```
WhatsApp do morador
[___________________] [📇]
           ↑ campo        ↑ botão
```

**Se estiver em browser:**
```
[___________________] [📇]
                Somente no app
```

### 2. Clicar no Botão 📇

**Cenário A: Em App Nativo (Android/iOS)**
1. Clique no botão
2. **Agenda abre** (poderá pedir permissão)
3. Selecione um contato
4. Número preenchido automaticamente
5. Toast: `✅ Número selecionado da agenda`

**Cenário B: Em Browser**
1. Clique no botão
2. Toast: `⚠️ Funcionalidade disponível apenas no app mobile`
3. Campo continua vazio

### 3. Verificar Se Funcionou

**Se funcionou:**
- [x] Número apareceu no campo
- [x] Formato: `81999990000` ou `(81) 99999-0000`
- [x] Toast de sucesso mostrou
- [x] Prévia da mensagem atualizou

**Se não funcionou:**
- [ ] Log no console mostrou erro?
- [ ] Agenda não abriu?
- [ ] Não tem contatos?

## 🔍 Diagnóstico

### Abrir Console

**No Android Studio:**
1. Conecte o celular
2. Abra **Chrome** no PC
3. Vá em `chrome://inspect`
4. Selecione "PortaFácil"
5. Clique em **Inspect**

**No Emulador:**
- Use DevTools do Android Studio
- Ou: `adb shell am start -a android.intent.action.VIEW`

### Procurar Logs

**Sucesso:**
```
📇 Abrindo agenda de contatos...
✅ Telefone selecionado: 81999990000
```

**Falha em Browser:**
```
⚠️ App está rodando em browser, agenda não disponível
```

**Erro de Permissão:**
```
❌ Erro ao acessar agenda: OS-PLUG-CONT-XXXX
```

## 🚀 Checklist Final

### Antes de Testar

- [ ] Build é atualizado? (`npm run build`)
- [ ] Copiado para Android? (`npx cap copy`)
- [ ] Sincronizado? (`npx cap sync`)
- [ ] Android Studio aberto?
- [ ] Dispositivo selecionado?
- [ ] App reinstalado? (Uninstall → Run)

### Durante o Teste

- [ ] Tela de portaria aberta?
- [ ] Botão 📇 visível?
- [ ] Clicou no botão?
- [ ] Agenda abriu?
- [ ] Contato selecionado?
- [ ] Número preenchido?

### Depois do Teste

- [ ] Número correto?
- [ ] Formatação ok?
- [ ] Mensagem prévia atualizada?
- [ ] Conseguiu registrar encomenda?

## 📋 Comandos Rápidos

```bash
# Build atualizado
npm run build

# Copiar para Android
npx cap copy

# Sincronizar
npx cap sync

# Abrir Android Studio
npx cap open android

# Verificar versão
npm list @capacitor/contacts
```

## ❓ Problemas Comuns

### "Não vejo o botão"
**Solução:**
- Verifique se está na aba "Entregas"
- Confirme que está logado como porteiro
- Recarregue: Uninstall → Run

### "Botão cinza/desabilitado"
**Solução:**
- Isso NÃO DEVE ACONTECER mais
- Se aconteceu, atualize o app:
  ```bash
  npm run build
  npx cap copy
  npx cap sync
  npx cap open android
  # No Android Studio: Run
  ```

### "Cliquei mas nada aconteceu"
**Solução:**
- Verifique console (veja acima)
- Confirme se está em app nativo
- Diga permissão se solicitado
- Adicione contatos na agenda

### "Agenda abre mas não tem contatos"
**Solução:**
- Abra app de Contatos do Android
- Adicione: `Teste` → `81999990000`
- Volte ao app e teste de novo

## 📞 Suporte

Se ainda não funcionar:

1. **Abra o console** (veja acima)
2. **Copie os logs**
3. **Me informe:**
   - Estava em browser ou app?
   - O botão apareceu?
   - O que aconteceu ao clicar?
   - Logs do console
4. **Vou te ajudar!** 🤝
