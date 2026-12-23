/**
 * Sessão do usuário conectado, guardada no processo principal do Electron.
 *
 * As telas (processo de renderização) não decidem de quem são os dados: o
 * processo principal registra a sessão no login e a entrega às regras.
 * Qualquer identificador de usuário enviado pelas telas é ignorado.
 */
const { assertSession } = require('../core/rules/shared');

let current = null;

function setSession({ userId, workspaceId }) {
  if (!userId || !workspaceId) throw new Error('Sessão inválida.');
  current = Object.freeze({ userId, workspaceId });
}

function getSession() {
  return current;
}

function clearSession() {
  current = null;
}

/** Devolve a sessão atual ou lança um erro se ninguém estiver conectado. */
function requireSession() {
  if (!current) throw new Error('Nenhum usuário conectado. Faça login novamente.');
  return current;
}

module.exports = { setSession, getSession, clearSession, requireSession, assertSession };
