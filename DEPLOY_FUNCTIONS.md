# 🔧 Deploy da Cloud Function - PortaFácil

## Problema

**Não é possível entrar como porteiro** porque:
- ❌ Cloud Function `entrarComoPorteiro` não está deployada
- ❌ O login do porteiro depende desta função para gerar o Custom Token
- ❌ Sem a função, o fetch falha e o login é bloqueado

## Solução

**1. Instalar Firebase CLI**
```bash
npm install -g firebase-tools
```

**2. Fazer Login**
```bash
firebase login
```
- Abrirá o navegador
- Faça login com sua conta Google
- Autorize o acesso

**3. Verificar Projeto**
```bash
firebase projects:list
```
- Confirme que o projeto `portafacill` aparece

**4. Deploy da Função**
```bash
firebase deploy --only functions
```

**5. Verificar**
```bash
firebase functions:list --project portafacill
```
- Deve mostrar `entrarComoPorteiro`

## Teste

Depois do deploy:

1. **Recarregue a página** do app
2. **Entre como Síndico**
3. **Cadastrados porteiros** (se ainda não fez)
4. **Copie o código de liberação**
5. **Volte e entre como Porteiro**
   - Selecione o condomínio
   - Informe o código
   - Selecione seu nome
   - Clique em "Entrar"

## Erros Comuns

### "firebase: command not found"
**Solução:**
```bash
# Windows
npm install -g firebase-tools
# Adicionar ao PATH ou reabrir terminal
```

### "No project found"
**Solução:**
```bash
firebase use portafacill
firebase deploy --only functions
```

### "Permission denied"
**Solução:**
```bash
firebase login
firebase deploy --only functions
```

### "Timeout" ou "Function not found"
**Solução:**
```bash
# Aguarde 1-2 minutos (primeiro deploy é lento)
firebase functions:list --project portafacill
```

### Erro de Compilação
**Solução:**
```bash
cd functions
npm install
cd ..
firebase deploy --only functions
```

## Verificação Rápida

Para testar se a função está funcionando:

```bash
# Testar com curl
curl -X POST \
  "https://us-central1-portafacill.cloudfunctions.net/entrarComoPorteiro" \
  -H "Content-Type: application/json" \
  -d '{"data": {"nome": "Teste", "condominio": "MeuCondominio", "codigo": "123456"}}'
```

**Sucesso:**
```json
{
  "result": {
    "token": "eyJhbGciOi..."
  }
}
```

**Falha:**
```json
{
  "error": {
    "code": 403,
    "message": "Código de liberação inválido..."
  }
}
```

## Checklist

- [ ] Firebase CLI instalado?
- [ ] Login feito?
- [ ] Projeto selecionado?
- [ ] Função deployada?
- [ ] Teste com curl ok?
- [ ] App atualizado?

## Suporte

Se o deploy falhar:
1. **Cole a mensagem de erro**
2. **Indique em qual passo** travou
3. **Vou te ajudar!**

## Arquivos Envolvidos

- `functions/index.js` - Código da função
- `functions/package.json` - Dependências
- `firebase.json` - Configuração (se existir)
- `.firebaserc` - Projeto ativo
