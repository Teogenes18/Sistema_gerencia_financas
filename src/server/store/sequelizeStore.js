const { Op, fn, col, where } = require('sequelize');
const { sequelize, createSafetyCopy } = require('../database');
const migrations = require('../database/migrations');
const { User, Workspace, WorkspaceMember, Category, Bank, Transaction } = require('../models');

/**
 * Armazenamento do desktop: o SQLite local, pelo Sequelize.
 *
 * Implementa o contrato de src/core/rules/STORE.md: devolve objetos simples (sem
 * métodos do Sequelize), nunca devolve registros excluídos (exclusão lógica,
 * deletedAt) e faz as operações compostas numa transação do banco de dados.
 */

const plain = (record) => (record ? record.get({ plain: true }) : null);
const plainAll = (records) => records.map(plain);

/** As 8 categorias padrão (sem dono) e as do workspace. */
const visibleTo = (workspaceId) => ({ [Op.or]: [{ workspaceId: null }, { workspaceId }] });

const CATEGORY_FIELDS = ['id', 'legacyId', 'name', 'workspaceId'];

/** Só bankId e/ou categoryId: os filtros que as regras usam para contar. */
function usageFilter(match = {}) {
  const filter = {};
  if (match.bankId !== undefined) filter.bankId = match.bankId;
  if (match.categoryId !== undefined) filter.categoryId = match.categoryId;
  return filter;
}

const users = {
  count: () => User.count(),

  /** E-mail exatamente como gravado. */
  findByEmail: async (email) => plain(await User.findOne({ where: { email } })),

  /** E-mail sem diferenciar maiúsculas (recebe o e-mail já em minúsculas). */
  findByEmailIgnoringCase: async (email) => plain(await User.findOne({ where: where(fn('lower', col('email')), email) })),

  /** Workspace pessoal: o primeiro de que a pessoa é dona. */
  async findPersonalWorkspaceId(userId) {
    const membership = await WorkspaceMember.findOne({ where: { userId, role: 'owner' }, order: [['createdAt', 'ASC']] });
    return membership ? membership.workspaceId : null;
  },

  /** Cria a conta, o workspace pessoal e a ligação de dona entre os dois: tudo ou nada. */
  async createWithWorkspace({ user, workspace }) {
    await sequelize.transaction(async (transaction) => {
      await User.create(user, { transaction });
      await Workspace.create(workspace, { transaction });
      await WorkspaceMember.create({ workspaceId: workspace.id, userId: user.id, role: 'owner' }, { transaction });
    });
  }
};

const categories = {
  listVisible: async (workspaceId) => plainAll(await Category.findAll({ where: visibleTo(workspaceId), attributes: CATEGORY_FIELDS })),
  listOwn: async (workspaceId) => plainAll(await Category.findAll({ where: { workspaceId }, attributes: CATEGORY_FIELDS })),
  listDefaults: async () => plainAll(await Category.findAll({ where: { workspaceId: null }, attributes: CATEGORY_FIELDS })),
  findVisible: async (workspaceId, id) => plain(await Category.findOne({ where: { id, ...visibleTo(workspaceId) }, attributes: CATEGORY_FIELDS })),

  insert: async (row) => plain(await Category.create(row)),

  /** Altera uma categoria do próprio workspace e devolve como ficou (null se não existir). */
  async update(workspaceId, id, changes) {
    const category = await Category.findOne({ where: { id, workspaceId } });
    if (!category) return null;
    await category.update(changes);
    return plain(category);
  },

  /**
   * Exclui (exclusão lógica) uma categoria do workspace. Com options.transactionsTo,
   * antes move as transações dela para essa categoria, na mesma transação.
   */
  async remove(workspaceId, id, options = {}) {
    await sequelize.transaction(async (transaction) => {
      if (options.transactionsTo !== undefined) {
        await Transaction.update({ categoryId: options.transactionsTo }, { where: { categoryId: id, workspaceId }, transaction });
      }
      await Category.destroy({ where: { id, workspaceId }, transaction });
    });
  }
};

const banks = {
  list: async (workspaceId) => plainAll(await Bank.findAll({ where: { workspaceId } })),
  find: async (workspaceId, id) => plain(await Bank.findOne({ where: { id, workspaceId } })),
  insert: async (row) => plain(await Bank.create(row)),

  /** Altera um banco do workspace e devolve como ficou (null se não existir). */
  async update(workspaceId, id, changes) {
    const bank = await Bank.findOne({ where: { id, workspaceId } });
    if (!bank) return null;
    await bank.update(changes);
    return plain(bank);
  },

  /**
   * Exclui (exclusão lógica) um banco do workspace. Com options.transactionsTo
   * (outro banco, ou null para ficarem sem banco), antes muda as transações dele,
   * na mesma transação.
   */
  async remove(workspaceId, id, options = {}) {
    await sequelize.transaction(async (transaction) => {
      if (options.transactionsTo !== undefined) {
        await Transaction.update({ bankId: options.transactionsTo }, { where: { bankId: id, workspaceId }, transaction });
      }
      await Bank.destroy({ where: { id, workspaceId }, transaction });
    });
  }
};

const transactions = {
  /** Transações do workspace; com range { from, to }, só as dessas datas (inclusive). */
  async list(workspaceId, range) {
    const filter = { workspaceId };
    if (range) filter.occurredOn = { [Op.between]: [range.from, range.to] };
    return plainAll(await Transaction.findAll({ where: filter }));
  },

  count: (workspaceId, match) => Transaction.count({ where: { workspaceId, ...usageFilter(match) } }),
  insert: async (row) => plain(await Transaction.create(row)),

  /** Grava todas ou nenhuma. */
  async insertMany(rows) {
    await sequelize.transaction(async (transaction) => {
      await Transaction.bulkCreate(rows, { transaction });
    });
  },

  /** @returns {Promise<number>} quantas foram alteradas (0 ou 1) */
  async update(workspaceId, id, changes) {
    const [updated] = await Transaction.update(changes, { where: { id, workspaceId } });
    return updated;
  },

  /** Exclusão lógica. @returns {Promise<number>} quantas foram excluídas (0 ou 1) */
  remove: (workspaceId, id) => Transaction.destroy({ where: { id, workspaceId } })
};

const workspaces = {
  async counts(workspaceId) {
    const filter = { where: { workspaceId } };
    const [categoryCount, bankCount, transactionCount] = await Promise.all([Category.count(filter), Bank.count(filter), Transaction.count(filter)]);
    return { categories: categoryCount, banks: bankCount, transactions: transactionCount };
  },

  /** Cópia completa do banco de dados antes de uma operação arriscada (caminho do arquivo, ou null). */
  safetyCopy: (prefix) => createSafetyCopy(prefix),

  /**
   * Troca as categorias próprias, os bancos e as transações do workspace pelos
   * recebidos, numa única transação. Os antigos são apagados de verdade
   * (inclusive os já excluídos logicamente).
   */
  async replaceData(workspaceId, data) {
    const filter = { workspaceId };
    await sequelize.transaction(async (transaction) => {
      await Transaction.destroy({ where: filter, force: true, transaction });
      await Bank.destroy({ where: filter, force: true, transaction });
      await Category.destroy({ where: filter, force: true, transaction });
      await Category.bulkCreate(data.categories, { transaction });
      await Bank.bulkCreate(data.banks, { transaction });
      await Transaction.bulkCreate(data.transactions, { transaction });
    });
  }
};

/** Nome da última migração: vai no backup para dizer de que versão do banco ele veio. */
const schemaName = () => migrations[migrations.length - 1].name;

module.exports = { users, categories, banks, transactions, workspaces, schemaName };
