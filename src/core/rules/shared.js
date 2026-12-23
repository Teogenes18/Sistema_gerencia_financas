/** Garante que as regras receberam uma sessão válida ({ userId, workspaceId }). */
function assertSession(session) {
  if (!session || !session.userId || !session.workspaceId) {
    throw new Error('Nenhum usuário conectado. Faça login novamente.');
  }
  return session;
}

/**
 * Ordem de textos igual em todas as plataformas (a ordem "binária" do SQLite).
 * A ordem não fica a cargo do armazenamento: o Postgres, por exemplo, ordena
 * de outro jeito, e a mesma lista apareceria diferente no desktop e na web.
 */
const compareText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const byName = (a, b) => compareText(a.name, b.name);

/** Instante em milissegundos (o armazenamento pode devolver Date ou texto ISO). */
const time = (value) => (value instanceof Date ? value.getTime() : new Date(value).getTime());

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

module.exports = { assertSession, compareText, byName, time, plural };
