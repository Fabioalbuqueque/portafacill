# 📱 Guia de Teste em Dispositivo Android

## Pré-requisitos

1. **Android Studio** instalado
2. **Emulador Android** configurado ou **dispositivo físico** com:
   - USB Debugging ativado (para dispositivo físico)
   - Android 8.0+ (API 26+)
3. **JDK 17** (requisito do Android)
4. **Projeto já configurado** (feito acima)

## Passo a Passo

### 1. Abrir Projeto no Android Studio

```bash
# Terminal
npx cap open android
```

Isto abrirá a pasta `android` no Android Studio.

### 2. Aguardar Sincronização Gradle

- O Android Studio vai sincronizar automaticamente
- Aguarde a barra de progresso concluir
- Se aparecer erro, tente:
  - **File → Invalidate Caches / Restart**
  - **File → Sync Project with Gradle Files**

### 3. Verificar Permissões (Importante!)

Abra `android/app/src/main/AndroidManifest.xml` e adicione:

```xml
<uses-permission android:name="android.permission.READ_CONTACTS" />
```

Isso é necessário para acessar a agenda de contatos.

### 4. Compilar e Instalar

**Opção A: Dispositivo Físico**
1. Conecte o celular via USB
2. Habilite **Modo Desenvolvedor**:
   - Configurações → Sobre o telefone → Toque 7 vezes em "Número da versão"
3. Ative **Depuração USB**:
   - Configurações → Opções do desenvolvedor → Depuração USB
4. No Android Studio:
   - Selecione o dispositivo (barra superior)
   - Clique em **Run ▶** (ou **Shift+F10**)

**Opção B: Emulador**
1. Crie um emulador:
   - Android Studio → Tools → Device Manager → Create Device
2. Selecione o emulador na barra superior
3. Clique em **Run ▶**

### 5. Testar a Funcionalidade

#### Preparação
1. Adicione um contato na agenda do Android:
   - App de Contatos → Novo Contato
   - Nome: `Teste PortaFácil`
   - Telefone: `81999990000`

#### Fluxo de Teste

**Tela de Portaria:**
1. Faça login como porteiro
2. Vá para a aba "Entregas"
3. Preencha:
   - Bloco: `A`
   - Apartamento: `101`
   - Clique no botão **📇** ao lado do campo WhatsApp
4. A agenda deve abrir
5. Selecione o contato "Teste PortaFácil"
6. O número `81999990000` deve ser preenchido
7. Preencha a descrição: `Caixa de teste`
8. Clique em **Registrar e enviar WhatsApp**
9. O WhatsApp deve abrir com a mensagem pré-preenchida

**Tela de Login (Cadastro de Síndico):**
1. Clique em "Cadastrar novo síndico/condomínio"
2. Preencha os campos de email, nome, senha
3. Clique no botão **📇** ao lado de "WhatsApp do síndico"
4. Selecione um contato
5. O número deve ser preenchido automaticamente

## Solução de Problemas

### Erro: "Permissão negada" ao acessar agenda
- Verifique se **READ_CONTACTS** está no AndroidManifest.xml
- Dê permissão quando o app solicitar

### Erro: "Agenda vazia"
- Adicione contatos manualmente no app de Contatos
- Verifique se os contatos têm números salvos

### Botão 📇 não funciona
- Verifique se está em **app nativo** (não browser)
- Verifique permissões no app
- Reinstale o app (aplique **Reinstall**)

### App não abre
- Verifique se o build foi concluído
- Verifique o logcat no Android Studio
- Limpe cache: `npx cap sync` e reinstale

### Erro de Compilação
- Execute: `npx cap sync`
- Execute: `npx cap copy`
- Reinicie o Android Studio

## Checklist de Verificação

- [ ] Projeto abre no Android Studio
- [ ] Sincronização Gradle concluída
- [ ] Permissão READ_CONTACTS adicionada
- [ ] App compila sem erros
- [ ] App instala no dispositivo
- [ ] Tela de portaria abre
- [ ] Botão 📇 está visível
- [ ] Agenda abre ao clicar
- [ ] Contato selecionado
- [ ] Número preenchido automaticamente
- [ ] WhatsApp abre com mensagem
- [ ] Cadastro de síndico funciona
- [ ] Botão 📇 funciona no login

## Dica

Para testes rápidos, use o emulador com a agenda pré-carregada:
1. Emulador → Drawer de apps (swipe de baixo)
2. Contatos → Adicione 2-3 contatos com números
3. Abra o PortaFácil

## Suporte

Se precisar de ajuda:
- Log no Android Studio: **View → Tool Windows → Logcat**
- Erros no navegador: **DevTools → Console**
- Build fail: Verifique `android/app/build.gradle`
