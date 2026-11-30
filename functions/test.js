/**
 * Teste manual da Cloud Function (sem emulador).
 *
 * Requer:
 * - firebase-tools instalado: npm install -g firebase-tools
 * - firebase login
 * - firebase use <seu-projeto>
 *
 * Rodar: node functions/test.js
 *
 * Saída esperada:
 * - 200 OK com um token JWT para credenciais válidas
 * - 401/403 para código inválido
 */

const https = require('https');
const { execSync } = require('child_process');

async function test() {
  const project = execSync('firebase projects:list --json', { encoding: 'utf8' })
    .split('\n')
    .map(l => l.trim().match(/'([^']+)'/)?.[1])
    .filter(Boolean)
    .find(p => p.startsWith('portafacill'));

  if (!project) {
    console.error('❌ Projeto não encontrado. Rode: firebase login && firebase use');
    process.exit(1);
  }

  console.log('Testando projeto:', project);

  const url = `https://us-central1-${project}.cloudfunctions.net/entrarComoPorteiro`;

  const teste = {
    data: {
      nome: 'teste',
      condominio: 'portafacill-test',
      codigo: '123456'
    }
  };

  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(teste)
  });

  console.log('Status:', resp.status);
  const body = await resp.json();
  console.log('Body:', JSON.stringify(body, null, 2));

  if (resp.status === 200 && body.result?.token) {
    console.log('\n✅ Function retornou um Custom Token válido');
  } else if (resp.status === 400) {
    console.log('\n✅ Function respondeu erro esperado (código/porteiro inválido)');
  } else {
    console.log('\n❌ Resposta inesperada');
  }
}

test().catch(e => {
  console.error('Erro:', e.message);
  process.exit(1);
});
