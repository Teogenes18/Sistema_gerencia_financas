const { fromCents } = require('../money');
const { newId } = require('../ids');
const { validateTransaction } = require('../validation');
const { sameName, contar } = require('../text');
const { assertSession, byName, compareText, time } = require('./shared');

/**
 * Backup e restauração dos dados de uma conta (workspace).
 *
 * O backup é da conta de quem está conectado, não do arquivo inteiro do banco:
 * várias pessoas podem usar o app no mesmo computador, e uma não pode levar
 * nem sobrescrever os dados da outra. Senhas não entram no arquivo.
 *
 * Formato (JSON, valores em centavos para não perder precisão):
 * {
 *   format: 'gerenciador-financas-backup', version: 1, createdAt, schema,
 *   data: { categories: [{ id, name }], banks: [...], transactions: [...] }
 * }
 */
const BACKUP_FORMAT = 'gerenciador-financas-backup';
const BACKUP_VERSION = 1;
const MAX_ERRORS = 20;

const counts = (data) => ({
  categories: data.categories.length,
  banks: data.banks.length,
  transactions: data.transactions.length
});

const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isInteger = (v) => Number.isSafeInteger(v);

/** Mais antigas primeiro (a ordem do arquivo de backup). */
const oldestFirst = (a, b) => compareText(a.occurredOn, b.occurredOn) || time(a.createdAt) - time(b.createdAt);

/**
 * Confere um backup lido de um arquivo, sem gravar nada.
 * @param {{ id: string, name: string }[]} defaults categorias padrão (as transações podem usá-las)
 * @returns {{ valid: boolean, errors: string[], summary?: object }}
 */
function validateBackup(backup, defaults) {
  const errors = [];
  const fail = (message) => errors.length < MAX_ERRORS && errors.push(message);

  if (!backup || typeof backup !== 'object' || backup.format !== BACKUP_FORMAT) {
    return { valid: false, errors: ['Este arquivo não é um backup do Gerenciador de Finanças.'] };
  }
  if (!isInteger(backup.version) || backup.version > BACKUP_VERSION) {
    return { valid: false, errors: ['Este backup foi feito por uma versão mais nova do app. Atualize o app para restaurá-lo.'] };
  }
  const data = backup.data;
  if (!data || !Array.isArray(data.categories) || !Array.isArray(data.banks) || !Array.isArray(data.transactions)) {
    return { valid: false, errors: ['O backup está incompleto ou corrompido.'] };
  }

  const ids = new Set();
  const uniqueId = (id, what) => {
    if (!isText(id)) return fail(`${what} sem identificador.`);
    if (ids.has(id)) return fail(`${what} com identificador repetido.`);
    ids.add(id);
  };

  const categoryIds = new Set(defaults.map((d) => d.id));
  data.categories.forEach((c, i) => {
    const what = `Categoria ${i + 1}`;
    if (c && categoryIds.has(c.id)) return fail(`${what}: usa o identificador de uma categoria padrão.`);
    uniqueId(c && c.id, what);
    if (!c || !isText(c.name)) return fail(`${what}: nome vazio.`);
    if (defaults.some((d) => sameName(d.name, c.name))) fail(`${what}: tem o nome de uma categoria padrão ("${c.name}").`);
    if (data.categories.some((o, j) => j < i && o && sameName(o.name, c.name))) fail(`${what}: nome repetido ("${c.name}").`);
    categoryIds.add(c.id);
  });

  const bankIds = new Set();
  data.banks.forEach((b, i) => {
    const what = `Banco ${i + 1}`;
    uniqueId(b && b.id, what);
    if (!b || !isText(b.name)) return fail(`${what}: nome vazio.`);
    if (!isInteger(b.balanceCents)) fail(`${what} ("${b.name}"): saldo inicial inválido.`);
    if (typeof b.isActive !== 'boolean') fail(`${what} ("${b.name}"): situação (ativo/inativo) inválida.`);
    if (data.banks.some((o, j) => j < i && o && sameName(o.name, b.name))) fail(`${what}: nome repetido ("${b.name}").`);
    bankIds.add(b.id);
  });

  data.transactions.forEach((t, i) => {
    const what = `Transação ${i + 1}`;
    uniqueId(t && t.id, what);
    if (!t) return;
    if (!isInteger(t.amountCents)) return fail(`${what}: valor inválido.`);
    const check = validateTransaction({
      transactionType: t.transactionType,
      amount: fromCents(t.amountCents),
      occurredOn: t.occurredOn,
      description: t.description,
      categoryId: t.categoryId,
      status: t.status
    });
    if (!check.valid) return fail(`${what} ("${String(t.description || '').slice(0, 40)}"): ${check.message}`);
    if (!categoryIds.has(t.categoryId)) fail(`${what} ("${t.description}"): categoria não existe no backup.`);
    if (t.bankId !== null && t.bankId !== undefined && !bankIds.has(t.bankId)) fail(`${what} ("${t.description}"): banco não existe no backup.`);
    if (t.createdAt !== undefined && Number.isNaN(Date.parse(t.createdAt))) fail(`${what}: data de criação inválida.`);
  });

  if (errors.length) return { valid: false, errors };
  return { valid: true, errors: [], summary: { createdAt: backup.createdAt || null, ...counts(data) } };
}

/**
 * Regras de backup. O armazenamento informa o esquema (store.schemaName) e pode
 * guardar uma cópia de segurança antes de restaurar (store.workspaces.safetyCopy).
 */
function createBackupRules(store) {
  const defaultCategories = async () =>
    (await store.categories.listDefaults()).map((c) => ({ id: c.id, name: c.name }));

  /** Conteúdo do backup da conta da sessão. */
  async function exportWorkspace(session) {
    assertSession(session);
    const workspaceId = session.workspaceId;
    const [categories, banks, transactions] = await Promise.all([
      store.categories.listOwn(workspaceId),
      store.banks.list(workspaceId),
      store.transactions.list(workspaceId)
    ]);

    return {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      createdAt: new Date().toISOString(),
      schema: store.schemaName(),
      data: {
        categories: [...categories].sort(byName).map((c) => ({ id: c.id, name: c.name })),
        banks: [...banks].sort(byName).map((b) => ({ id: b.id, name: b.name, balanceCents: b.balanceCents, isActive: Boolean(b.isActive) })),
        transactions: [...transactions].sort(oldestFirst).map((t) => ({
          id: t.id,
          transactionType: t.transactionType,
          amountCents: t.amountCents,
          occurredOn: t.occurredOn,
          description: t.description,
          categoryId: t.categoryId,
          bankId: t.bankId,
          status: t.status,
          createdAt: new Date(t.createdAt).toISOString()
        }))
      }
    };
  }

  /** Quantos dados a conta tem hoje (para a tela mostrar o que será substituído). */
  async function currentCounts(session) {
    return store.workspaces.counts(session.workspaceId);
  }

  /** Confere o backup e diz o que vai mudar, sem gravar nada. */
  async function inspectBackup(session, backup) {
    assertSession(session);
    const result = validateBackup(backup, await defaultCategories());
    if (!result.valid) return { success: false, message: 'Não foi possível usar este backup.', errors: result.errors };
    return { success: true, summary: result.summary, current: await currentCounts(session) };
  }

  /**
   * Substitui os dados da conta pelos do backup: tudo ou nada.
   *
   * - Antes, o armazenamento guarda uma cópia de segurança (no desktop, uma cópia
   *   completa do banco em data/backups/finance-antes-restaurar-*.sqlite).
   * - As categorias próprias, os bancos e as transações da conta são trocados
   *   pelos do backup de uma vez só. Os antigos são excluídos logicamente, para
   *   que a exclusão chegue aos outros aparelhos quando houver sincronização.
   * - Os registros ganham identificadores novos (os vínculos entre eles são
   *   mantidos): assim, um backup restaurado em outra conta do mesmo aparelho
   *   nunca colide com os registros da conta original.
   */
  async function restoreWorkspace(session, backup) {
    assertSession(session);
    const result = validateBackup(backup, await defaultCategories());
    if (!result.valid) return { success: false, message: 'Não foi possível usar este backup. Nada foi alterado.', errors: result.errors };

    const safetyCopy = await store.workspaces.safetyCopy('finance-antes-restaurar-');
    const { categories, banks, transactions } = backup.data;
    const workspaceId = session.workspaceId;
    const newIds = new Map([...categories, ...banks].map((item) => [item.id, newId()]));
    const mapped = (id) => newIds.get(id) || id; // categorias padrão mantêm o UUID fixo

    await store.workspaces.replaceData(workspaceId, {
      categories: categories.map((c) => ({ id: newIds.get(c.id), name: c.name.trim(), workspaceId })),
      banks: banks.map((b) => ({ id: newIds.get(b.id), name: b.name.trim(), balanceCents: b.balanceCents, isActive: b.isActive, workspaceId })),
      transactions: transactions.map((t) => ({
        id: newId(),
        workspaceId,
        userId: session.userId,
        transactionType: t.transactionType,
        amountCents: t.amountCents,
        occurredOn: t.occurredOn,
        description: String(t.description).trim(),
        categoryId: mapped(t.categoryId),
        bankId: t.bankId ? newIds.get(t.bankId) : null,
        status: t.status,
        ...(t.createdAt ? { createdAt: new Date(t.createdAt) } : {})
      }))
    });

    return {
      success: true,
      message: `Backup restaurado: ${contar(transactions.length, 'transação', 'transações')}, ${contar(banks.length, 'banco', 'bancos')} e ${contar(categories.length, 'categoria própria', 'categorias próprias')}.`,
      restored: counts(backup.data),
      safetyCopy
    };
  }

  return { BACKUP_FORMAT, BACKUP_VERSION, exportWorkspace, validateBackup, inspectBackup, restoreWorkspace, currentCounts };
}

module.exports = { createBackupRules, validateBackup, BACKUP_FORMAT, BACKUP_VERSION };
