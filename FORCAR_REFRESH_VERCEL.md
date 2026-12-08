# 🔄 Forçar Refresh - Vercel

## O Problema

O Vercel pode estar servindo a **versão cacheada** do app.

## Soluções

### 1. Hard Refresh no Browser

```
Ctrl + Shift + R (Windows)
Cmd + Shift + R (Mac)
```

### 2. Limpar Cache

**Chrome:**
1. F12 → DevTools
2. Clique com o botão direito no botão "Recarregar"
3. Selecione "Vazia cache e recarregue"

**Safari:**
1. Desenvolvimento → Vaziar Caches
2. Recarregar

### 3. Verificar se Vercel Deployou

**Console Vercel:**
1. Acesse: https://vercel.com/dashboard
2. Selecione o projeto `portafacill`
3. Vá para "Deployments"
4. Verifique se o último deploy tem o commit `73ac77a`
5. O status deve ser "Ready"

### 4. Forçar Rebuild no Vercel

Se ainda não atualizar:

```bash
# No terminal:
npx vercel pull
npx vercel deploy --prod
```

### 5. Verificar Código no Vercel

**Acesse:**
- https://portafacill.vercel.app
- Pressione F12 → Network
- Procure por `main-*.js`
- Abra o arquivo
- Busque por `cloudfunctions.net`
- **Se encontrar** = código antigo
- **Se não encontrar** = código novo

## Checklist

- [ ] Hard refresh feito?
- [ ] Cache limpo?
- [ ] Vercel deployou commit `73ac77a`?
- [ ] Build concluída?
- [ ] Código no browser é novo?

## Erros que Devem Sumir

**Antes (código antigo):**
```
POST https://us-central1-portafacill.cloudfunctions.net/entrarComoPorteiro 504
```

**Depois (código novo):**
- Não deve ter esse erro
- Pode ter outros erros de Firebase, mas não de Cloud Functions

## Se Ainda Não Funcionar

**Cole aqui:**
1. Print do console do browser (F12 → Console)
2. O que está na aba Network (F12 → Network)
3. O URL exato que você está usando
4. Se fez hard refresh

**Vou te ajudar!** 🚀
