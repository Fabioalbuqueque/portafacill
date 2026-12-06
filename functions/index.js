/**
 * PortaFácil — autenticação do porteiro por Custom Token.
 *
 * O porteiro não tem e-mail/senha. Ele prova que conhece o código de
 * liberação do condomínio e que seu nome foi cadastrado pelo síndico;
 * esta função confere os dois no Firestore (com privilégio de admin) e
 * devolve um Custom Token com as claims `role` e `condominioId`.
 *
 * O código de liberação nunca sai do servidor: a coleção `condominios`
 * deixa de ser legível anonimamente nas regras.
 */
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');

initializeApp();

const JANELA_MS = 10 * 60 * 1000;
const MAX_TENTATIVAS = 8;

function slugCondominio(nome) {
  return nome.toLowerCase().replace(/\s+/g, '_');
}

function slugPorteiro(nome, condominio) {
  return `${slugCondominio(condominio)}__${nome.toLowerCase().replace(/\s+/g, '_')}`;
}

/** Limita tentativas por nome de porteiro para frear adivinhação do código. */
async function registrarTentativa(db, porteiroId) {
  const ref = db.collection('tentativasLoginPorteiro').doc(porteiroId);
  const agora = Date.now();

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const dados = snap.exists ? snap.data() : {};
    const dentroDaJanela = typeof dados.desde === 'number' && agora - dados.desde < JANELA_MS;
    const tentativas = dentroDaJanela ? (dados.tentativas || 0) + 1 : 1;

    if (tentativas > MAX_TENTATIVAS) {
      throw new HttpsError(
        'resource-exhausted',
        'Muitas tentativas. Aguarde alguns minutos e tente novamente.'
      );
    }

    tx.set(ref, { tentativas, desde: dentroDaJanela ? dados.desde : agora });
  });
}

exports.entrarComoPorteiro = onCall(async (request) => {
  const nome = typeof request.data?.nome === 'string' ? request.data.nome.trim() : '';
  const condominio = typeof request.data?.condominio === 'string' ? request.data.condominio.trim() : '';
  const codigo = typeof request.data?.codigo === 'string' ? request.data.codigo.trim() : '';

  if (!nome || !condominio || !codigo) {
    throw new HttpsError('invalid-argument', 'Informe condomínio, nome e código de liberação.');
  }

  const db = getFirestore();
  const porteiroId = slugPorteiro(nome, condominio);

  await registrarTentativa(db, porteiroId);

  const [condoSnap, porteiroSnap] = await Promise.all([
    db.collection('condominios').doc(slugCondominio(condominio)).get(),
    db.collection('porteiros').doc(porteiroId).get(),
  ]);

  const codigoEsperado = condoSnap.exists ? condoSnap.data().codigoLiberacao : undefined;
  const porteiroDoCondominio = porteiroSnap.exists
    && typeof porteiroSnap.data().condominio === 'string'
    && porteiroSnap.data().condominio.trim().toLowerCase() === condominio.toLowerCase();

  // Mesma mensagem nos dois casos para não revelar qual dos dois falhou.
  if (!condoSnap.exists || codigoEsperado !== codigo || !porteiroDoCondominio) {
    throw new HttpsError('permission-denied', 'Código de liberação inválido ou porteiro não cadastrado.');
  }

  const condominioId = slugCondominio(condominio);
  const token = await getAuth().createCustomToken(porteiroId, {
    role: 'porteiro',
    condominioId,
  });

  return { token };
});
