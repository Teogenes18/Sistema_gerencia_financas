/**
 * Identificadores (UUID) criados no próprio aparelho.
 *
 * Quem cria o registro escolhe o ID: assim um aparelho sem internet cria
 * registros que nunca colidem com os de outro aparelho ao sincronizar.
 * crypto.randomUUID existe no Node, no Electron e nos navegadores (em https
 * ou localhost, como o WebView do app Android).
 */
function newId() {
  const webCrypto = globalThis.crypto;
  if (!webCrypto || typeof webCrypto.randomUUID !== 'function') {
    throw new Error('Este ambiente não consegue gerar identificadores (crypto.randomUUID).');
  }
  return webCrypto.randomUUID();
}

module.exports = { newId };
