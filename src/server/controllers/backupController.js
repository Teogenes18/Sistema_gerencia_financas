const crypto = require('crypto');
const { sequelize, createSafetyCopy } = require('../database');
const { Transaction, Bank, Category } = require('../models');
const { fromCents } = require('../money');
const { assertSession } = require('../session');
const { validateTransaction } = require('../../core/validation');
const { sameName } = require('../../core/text');
const migrations = require('../database/migrations');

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

const latestSchema = () => migrations[migrations.length - 1].name;

/** Conteúdo do backup da conta da sessão. */
async function exportWorkspace(session) {
  assertSession(session);
  const where = { workspaceId: session.workspaceId };
  const [categories, banks, transactions] = await Promise.all([
    Category.findAll({ where, attributes: ['id', 'name'], order: [['name', 'ASC']], raw: true }),
    Bank.findAll({ where, attributes: ['id', 'name', 'balanceCents', 'isActive'], order: [['name', 'ASC']], raw: true }),
    Transaction.findAll({
      where,
      attributes: ['id', 'transactionType', 'amountCents', 'occurredOn', 'description', 'categoryId', 'bankId', 'status', 'createdAt'],
      order: [['occurredOn', 'ASC'], ['createdAt', 'ASC']],
      raw: true
    })
  ]);

  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: new Date().toISOString(),
    schema: latestSchema(),
    data: {
      categories,
      banks: banks.map((b) => ({ ...b, isActive: Boolean(b.isActive) })),
      transactions: transactions.map((t) => ({ ...t, createdAt: new Date(t.createdAt).toISOString() }))
    }
  };
}

const counts = (data) => ({
  categories: data.categories.length,
  banks: data.banks.length,
  transactions: data.transactions.length
});

const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isInteger = (v) => Number.isSafeInteger(v);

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

const defaultCategories = () => Category.findAll({ where: { workspaceId: null }, attributes: ['id', 'name'], raw: true });

/** Quantos dados a conta tem hoje (para a tela mostrar o que será substituído). */
async function currentCounts(session) {
  const where = { workspaceId: session.workspaceId };
  const [categories, banks, transactions] = await Promise.all([Category.count({ where }), Bank.count({ where }), Transaction.count({ where })]);
  return { categories, banks, transactions };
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
 * - Antes, guarda uma cópia completa do banco em data/backups
 *   (finance-antes-restaurar-*.sqlite), para dar para voltar atrás.
 * - Apaga de verdade as categorias próprias, os bancos e as transações da
 *   conta e grava os do backup, numa única transação do banco de dados.
 * - Os registros ganham identificadores novos (os vínculos entre eles são
 *   mantidos): assim, um backup restaurado em outra conta do mesmo computador
 *   nunca colide com os registros da conta original.
 */
async function restoreWorkspace(session, backup) {
  assertSession(session);
  const result = validateBackup(backup, await defaultCategories());
  if (!result.valid) return { success: false, message: 'Não foi possível usar este backup. Nada foi alterado.', errors: result.errors };

  const safetyCopy = await createSafetyCopy('finance-antes-restaurar-');
  const { categories, banks, transactions } = backup.data;
  const where = { workspaceId: session.workspaceId };
  const newId = new Map();
  const mapped = (id) => newId.get(id) || id; // categorias padrão mantêm o UUID fixo

  await sequelize.transaction(async (transaction) => {
    await Transaction.destroy({ where, force: true, transaction });
    await Bank.destroy({ where, force: true, transaction });
    await Category.destroy({ where, force: true, transaction });

    for (const item of [...categories, ...banks]) newId.set(item.id, crypto.randomUUID());

    await Category.bulkCreate(
      categories.map((c) => ({ id: newId.get(c.id), name: c.name.trim(), workspaceId: session.workspaceId })),
      { transaction }
    );
    await Bank.bulkCreate(
      banks.map((b) => ({ id: newId.get(b.id), name: b.name.trim(), balanceCents: b.balanceCents, isActive: b.isActive, workspaceId: session.workspaceId })),
      { transaction }
    );
    await Transaction.bulkCreate(
      transactions.map((t) => ({
        id: crypto.randomUUID(),
        workspaceId: session.workspaceId,
        userId: session.userId,
        transactionType: t.transactionType,
        amountCents: t.amountCents,
        occurredOn: t.occurredOn,
        description: String(t.description).trim(),
        categoryId: mapped(t.categoryId),
        bankId: t.bankId ? newId.get(t.bankId) : null,
        status: t.status,
        ...(t.createdAt ? { createdAt: new Date(t.createdAt) } : {})
      })),
      { transaction }
    );
  });

  return {
    success: true,
    message: `Backup restaurado: ${transactions.length} transação(ões), ${banks.length} banco(s) e ${categories.length} categoria(s) própria(s).`,
    restored: counts(backup.data),
    safetyCopy
  };
}

module.exports = {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  exportWorkspace,
  validateBackup,
  inspectBackup,
  restoreWorkspace,
  currentCounts
};
