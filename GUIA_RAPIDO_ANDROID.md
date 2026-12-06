# ⚡ Guia Rápido - PortaFácil Android

## O Que Está Pronto

✅ **Configuração Capacitor** - Android configurado  
✅ **Permissão READ_CONTACTS** - Adicionada  
✅ **Build Android** - Projeto criado em `android/`  
✅ **Assets Web** - Build copiada para `android/app/src/main/assets/public`  
✅ **Funcionalidade da Agenda** - Implementada  
✅ **Documentação** - 4 guias criados  

## Como Testar (Em 3 Passos)

### 1. Abrir no Android Studio

```bash
npx cap open android
```

### 2. Aguardar Gradle Sincronizar

- Aguarde a barra de progresso concluir
- Pode levar 1-2 minutos

### 3. Compilar e Instalar

**Opção A: Celular**
```
1. Conecte via USB
2. Ative Depuração USB no celular
3. No Android Studio:
   - Selecione seu dispositivo (barra superior)
   - Clique em ▶ Run
```

**Opção B: Emulador**
```
1. No Android Studio:
   - Tools → Device Manager → Crie um emulador
2. Selecione o emulador
3. Clique em ▶ Run
```

## Testar a Funcionalidade

### Na Tela de Portaria

1. Faça login como porteiro
2. Vá para a aba "Entregas"
3. Preencha os campos (Bloco, Apto, Qtd)
4. **Clique no botão 📇** ao lado de "WhatsApp do morador"
5. A agenda deve abrir
6. Selecione um contato
7. O número deve ser preenchido automaticamente
8. Preencha a descrição
9. Clique em "Registrar e enviar WhatsApp"
10. O WhatsApp deve abrir com a mensagem

### No Cadastro de Síndico

1. Na tela de login, clique em "Cadastrar novo síndico/condomínio"
2. Preencha os campos
3. **Clique no botão 📇** ao lado de "WhatsApp do síndico"
4. Selecione um contato
5. O número deve ser preenchido

## Se Algo Dar Erro

| Problema | Solução |
|----------|---------|
| Gradle Sync Fail | File → Invalidate Caches / Restart |
| App não abre | Verifique Logcat + `npx cap sync` |
| Botão 📇 não funciona | Confirme permissão + Adicione contatos |
| Build Fail | `npx cap sync` + Reinicie Android Studio |

## Arquivos Importantes

| Arquivo | Descrição |
|---------|-----------|
| `SETUP_ANDROID.md` | Setup completo |
| `GUIA_TESTE_ANDROID.md` | Guia de teste detalhado |
| `INTEGRACAO_AGENDA.md` | Documentação da funcionalidade |
| `STATUS_PROJETO.md` | Status geral do projeto |
| `capacitor.config.json` | Configuração do Capacitor |
| `android/app/src/main/AndroidManifest.xml` | Permissões |

## Comandos Rápidos

```bash
# Abrir projeto Android
npx cap open android

# Sincronizar após mudar código
npx cap sync

# Copiar assets (após build)
npm run build && npx cap copy
```

## Checklist Rápido

- [ ] Android Studio aberto
- [ ] Gradle sincronizado
- [ ] Dispositivo/emulador selecionado
- [ ] App compila
- [ ] Agenda tem contatos
- [ ] Botão 📇 funciona

---

**Pronto para testar!** 🚀
