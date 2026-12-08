# 🚀 Forçar Deploy - Vercel

## Verificar Status

### 1. Checar Deploy no Vercel

**Acesse:**
- https://vercel.com/dashboard
- Selecione o projeto `portafacill`
- Vá para **Deployments**
- Verifique:
  - Qual commit está deployado?
  - Está `73ac77a`?
  - O status é "Ready"?

### 2. Forçar Rebuild

Se o Vercel não detectou:

```bash
# Opção 1: Via CLI
npx vercel deploy --prod

# Opção 2: Via Dashboard
# - Vercel Dashboard → Deployments
# - Clique nos 3 pontinhos do deploy atual
# - "Redeploy"
```

### 3. Verificar Branch

O Vercel precisa estar usando a branch `2026-11-28-37ol`:

```bash
# No Vercel Dashboard:
# - Projeto → Settings → Git
# - Verifique se a branch de produção é `2026-11-28-37ol`
```

## Teste Final

Depois do deploy:

1. **Acesse:** https://portafacill.vercel.app
2. **Hard refresh:** Ctrl+Shift+R
3. **Teste login** como porteiro
4. **Deve funcionar**

## Se Não Funcionar

**Cole aqui:**
- Screenshot do Vercel Dashboard (aba Deployments)
- Erro do console (F12)
- O que está acontecendo

**Vou te ajudar!** 🚀
