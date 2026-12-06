# 📇 Integração com a Agenda do Telefone

## Resumo

Adicionada funcionalidade que permite ao porteiro selecionar o número de WhatsApp do morador diretamente da agenda de contatos do telefone, em vez de digitar manualmente.

## Como Funciona

### Componentes Afetados

1. **Tela de Portaria** (`portaria.component.ts/html`)
   - Botão 📇 ao lado do campo "WhatsApp do morador"
   - Abre a agenda do telefone
   - Número selecionado é formatado e preenchido no campo

2. **Tela de Login** (`login.component.ts/html`)
   - Botão 📇 ao lado do campo "WhatsApp do síndico" (no cadastro inicial)
   - Mesma funcionalidade

### Fluxo

1. Usuário clica no botão 📇
2. Plugin `@capacitor/contacts` abre a agenda nativa do dispositivo
3. Usuário seleciona um contato
4. O número de telefone é extraído
5. O número é formatado para exibição (ex.: `81999990000` → `(81) 99999-0000`)
6. O campo é preenchido automaticamente

## Detalhes Técnicos

### Serviço Criado

**`src/app/services/agenda.service.ts`**

- `isDisponivel()`: Retorna `true` apenas em plataformas nativas (Android/iOS via Capacitor)
- `selecionarTelefone()`: Abre a agenda e retorna o número de telefone selecionado
  - Usa `Contacts.pickContactField({ field: 'phone' })`
  - Retorna `null` se o usuário cancelar
  - Trata erros de permissão automaticamente

### Funcionalidades

- **Somente em app nativo**: O botão fica desabilitado no ambiente web (browser)
- **Permissão automática**: O plugin pede a permissão `READ_CONTACTS` (Android) ou `Contacts` (iOS) internamente
- **Formatação**: Números são formatados de forma amigável para exibição
- **LGPD**: O número é usado apenas para enviar mensagem no WhatsApp, não é armazenado permanentemente

### Dependências Adicionadas

- `@capacitor/contacts`: Plugin de contatos do Capacitor

## Limitações

1. **Ambiente Web**: A agenda não está disponível no browser
   - O botão fica visível mas desabilitado
   - Usuário pode digitar o número manualmente

2. **Permissões**:
   - Android: Requer permissão `READ_CONTACTS`
   - iOS: Requer permissão `Contacts`
   - Usuário pode negar a permissão (número não será acessível)

3. **Formato**: Números são extraídos da agenda e formatados, mas o usuário pode editá-los antes de enviar

## Próximos Passos

- [ ] Adicionar suporte a múltiplos números (exibir lista de telefones do contato)
- [ ] Guardar o número formatado para uso futuro (já feito via `getWppSalvo`)
- [ ] Adicionar validação de número (ex.: só aceitar números com DDD)
- [ ] Testar em dispositivos reais (emulador pode ter agenda vazia)

## Testes Sugeridos

1. **Android**:
   - Adicionar contatos com número de telefone na agenda
   - Abrir o app e clicar no botão 📇
   - Selecionar um contato e verificar se o número foi preenchido

2. **iOS**:
   - Mesma sequência
   - Verificar se a permissão foi solicitada corretamente

3. **Web**:
   - Verificar que o botão fica desabilitado
   - Verificar que o campo de texto continua funcional
