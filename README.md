# PortaFácil — Angular 20 (NgModule)

Estrutura clássica com `AppModule`, `AppRoutingModule`, arquivos `.html` e `.css` separados por componente.

## Estrutura

```
src/
├── app/
│   ├── components/
│   │   ├── login/
│   │   │   ├── login.component.ts
│   │   │   ├── login.component.html
│   │   │   └── login.component.css
│   │   ├── lock/
│   │   │   ├── lock.component.ts
│   │   │   ├── lock.component.html
│   │   │   └── lock.component.css
│   │   ├── portaria/
│   │   │   ├── portaria.component.ts
│   │   │   ├── portaria.component.html
│   │   │   └── portaria.component.css
│   │   ├── modal-retirada/
│   │   │   ├── modal-retirada.component.ts
│   │   │   ├── modal-retirada.component.html
│   │   │   └── modal-retirada.component.css
│   │   └── painel-sindico/
│   │       ├── painel-sindico.component.ts
│   │       ├── painel-sindico.component.html
│   │       └── painel-sindico.component.css
│   ├── models/
│   │   └── index.ts
│   ├── services/
│   │   └── portafacil.service.ts
│   ├── app.component.ts
│   ├── app.component.html
│   ├── app.component.css
│   ├── app-routing.module.ts
│   └── app.module.ts
├── assets/
├── index.html
├── main.ts
└── styles.css
```

## Como rodar

```bash
npm install
npm start
```

Acesse: http://localhost:4200

## Build produção

```bash
npm run build:prod
# saída em: dist/portafacil/browser
```

## Login

| Usuário  | Como entrar |
|----------|-------------|
| Síndico  | E-mail + senha (Firebase Auth). Cadastro inicial cria a conta. |
| Porteiro | Condomínio + **código de liberação** (painel do síndico) + nome cadastrado + cargo + turno |

> A senha do síndico **não** é mais gravada no Firestore. O código de liberação é aleatório e fica em `condominios/{id}`.

### Regras Firebase

Arquivos versionados: `firestore.rules`, `storage.rules`, `firebase.json`.  
Deploy (quando autorizado): `firebase deploy --only firestore:rules,storage`.
