const { Op, fn, col, where, literal } = require('sequelize');
const { sequelize, createSafetyCopy } = require('../database');
const migrations = require('../database/migrations');
const { User, Workspace, WorkspaceMember, Category, Bank, Transaction } = require('../models');

/**
 * Armazenamento do desktop: o SQLite local, pelo Sequelize.
 *
 * Implementa o contrato de src/core/rules/STORE.md: devolve objetos simples (sem
 * métodos do Sequelize), nunca devolve registros excluídos (exclusão lógica,
 * deletedAt) e faz as operações compostas numa transação do banco de dados.
 *
 * Toda alteração local fica pendente de sincronização sem que este arquivo faça
 * nada: um gatilho do SQLite sobe o localRevision (veja a migração 0007).
 */

// Colunas da sincronização (migração 0007): só as operações de `sync` as mostram.
const SYNC_COLUMNS = ['version', 'localRevision', 'syncedRevision'];

function plain(record) {
  if (!record) return null;
  const row = record.get({ plain: true });
  for (const column of SYNC_COLUMNS) delete row[column];
  return row;
}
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
  /** { id, name } do workspace, ou null. */
  async get(workspaceId) {
    const workspace = await Workspace.findByPk(workspaceId, { attributes: ['id', 'name'] });
    return workspace ? { id: workspace.id, name: workspace.name } : null;
  },

  /**
   * Passa tudo o que é do workspace `fromId` (categorias próprias, bancos,
   * transações, inclusive as excluídas, e os membros) para um workspace novo com o
   * ID `toId`, e apaga o antigo, numa transação só. Serve para um aparelho passar a
   * usar o workspace que já existe na nuvem: os dados daqui ficam pendentes e vão
   * para lá na próxima sincronização.
   * @throws {Error} code WORKSPACE_IN_USE se já houver um workspace `toId` neste aparelho
   */
  async adopt(fromId, toId) {
    if (fromId === toId) return;
    await sequelize.transaction(async (transaction) => {
      if (await Workspace.findByPk(toId, { transaction })) {
        throw Object.assign(new Error('Este workspace já está em uso por outra conta deste aparelho.'), { code: 'WORKSPACE_IN_USE' });
      }
      const from = await Workspace.findByPk(fromId, { transaction });
      if (!from) throw new Error('Workspace não encontrado.');
      await Workspace.create({ id: toId, name: from.name }, { transaction });
      for (const model of [Category, Bank, Transaction]) {
        await model.update({ workspaceId: toId }, { where: { workspaceId: fromId }, paranoid: false, transaction });
      }
      await WorkspaceMember.update({ workspaceId: toId }, { where: { workspaceId: fromId }, transaction });
      await from.destroy({ transaction });
    });
  },

  async counts(workspaceId) {
    const filter = { where: { workspaceId } };
    const [categoryCount, bankCount, transactionCount] = await Promise.all([Category.count(filter), Bank.count(filter), Transaction.count(filter)]);
    return { categories: categoryCount, banks: bankCount, transactions: transactionCount };
  },

  /** Cópia completa do banco de dados antes de uma operação arriscada (caminho do arquivo, ou null). */
  safetyCopy: (prefix) => createSafetyCopy(prefix),

  /**
   * Troca as categorias próprias, os bancos e as transações do workspace pelos
   * recebidos, numa única transação. Os antigos são excluídos logicamente (e
   * não apagados de verdade), para que a exclusão chegue aos outros aparelhos
   * quando houver sincronização.
   */
  async replaceData(workspaceId, data) {
    const filter = { workspaceId };
    await sequelize.transaction(async (transaction) => {
      await Transaction.destroy({ where: filter, transaction });
      await Bank.destroy({ where: filter, transaction });
      await Category.destroy({ where: filter, transaction });
      await Category.bulkCreate(data.categories, { transaction });
      await Bank.bulkCreate(data.banks, { transaction });
      await Transaction.bulkCreate(data.transactions, { transaction });
    });
  }
};

const SYNC_MODELS = { categories: Category, banks: Bank, transactions: Transaction };

function syncModel(table) {
  const model = SYNC_MODELS[table];
  if (!model) throw new Error(`Tabela sem sincronização: ${table}`);
  return model;
}

/** Registro completo, com deletedAt e as colunas da sincronização. */
const syncRow = (record) => {
  const row = record.get({ plain: true });
  if ('isActive' in row) row.isActive = Boolean(row.isActive);
  return row;
};

const pendingFilter = (workspaceId) => ({
  workspaceId,
  [Op.and]: [where(col('localRevision'), Op.gt, col('syncedRevision'))]
});

/**
 * Operações da sincronização. As alterações locais são registradas pelo gatilho
 * da migração 0007; aqui só se lê o que está pendente, confirma o que a nuvem
 * recebeu e guarda até onde já se recebeu da nuvem.
 */
const sync = {
  /** Registros do workspace alterados aqui e ainda não enviados, inclusive os excluídos. */
  async listPending(workspaceId) {
    const options = { where: pendingFilter(workspaceId), paranoid: false, order: [['localRevision', 'ASC'], ['id', 'ASC']] };
    const [pendingCategories, pendingBanks, pendingTransactions] = await Promise.all([
      Category.findAll(options),
      Bank.findAll(options),
      Transaction.findAll(options)
    ]);
    return {
      categories: pendingCategories.map(syncRow),
      banks: pendingBanks.map(syncRow),
      transactions: pendingTransactions.map(syncRow)
    };
  },

  /**
   * A nuvem recebeu a alteração localRevision do registro e lhe deu a versão
   * `version`. Se o registro mudou de novo depois de lido, continua pendente
   * (mas já com a versão nova). Não mexe no updatedAt.
   * @returns {Promise<number>} 1 se o registro existe no workspace, 0 se não
   */
  async markSynced(workspaceId, table, id, { localRevision, version }) {
    if (!Number.isSafeInteger(localRevision) || !Number.isSafeInteger(version)) {
      throw new Error('markSynced precisa de localRevision e version inteiros.');
    }
    const [updated] = await syncModel(table).update(
      { version, syncedRevision: fn('MAX', col('syncedRevision'), localRevision) },
      { where: { id, workspaceId }, paranoid: false, silent: true }
    );
    return updated;
  },

  /** Até onde este aparelho já recebeu as mudanças da nuvem (0 = nada ainda). */
  async getCursor(workspaceId) {
    const [rows] = await sequelize.query('SELECT `cursor` FROM `sync_state` WHERE `workspaceId` = ?', { replacements: [workspaceId] });
    return rows.length ? Number(rows[0].cursor) : 0;
  },

  async setCursor(workspaceId, cursor, options = {}) {
    if (!Number.isSafeInteger(cursor) || cursor < 0) throw new Error('O cursor precisa ser um inteiro positivo.');
    await sequelize.query(
      `INSERT INTO \`sync_state\` (\`workspaceId\`, \`cursor\`, \`lastSyncedAt\`) VALUES (?, ?, ?)
       ON CONFLICT (\`workspaceId\`) DO UPDATE SET \`cursor\` = excluded.\`cursor\`, \`lastSyncedAt\` = excluded.\`lastSyncedAt\``,
      { replacements: [workspaceId, cursor, new Date().toISOString()], transaction: options.transaction }
    );
  },

  /**
   * Grava um registro como está na nuvem (`remote`, no formato do aparelho, com
   * `version`). Nunca passa por cima de uma alteração local ainda não enviada:
   * - sem options: o registro veio do recebimento. Só é gravado se o do aparelho não
   *   estiver pendente e tiver versão menor;
   * - com options.expectedLocalRevision: a nuvem recusou um envio e mandou a versão
   *   dela. Só é gravado se o registro não mudou aqui depois de enviado.
   * O registro gravado fica sem pendência. Transações vindas da nuvem ficam sem autor
   * local (userId null).
   * @returns {Promise<'inserted'|'applied'|'unchanged'|'kept-local'>}
   */
  async applyRemote(workspaceId, table, remote, options = {}) {
    const model = syncModel(table);
    if (!remote || !remote.id || !Number.isSafeInteger(remote.version)) {
      throw new Error('applyRemote precisa do registro com id e version inteira.');
    }
    const values = {
      ...Object.fromEntries(REMOTE_FIELDS[table].map((field) => [field, remote[field]])),
      updatedAt: new Date(remote.updatedAt),
      deletedAt: remote.deletedAt ? new Date(remote.deletedAt) : null,
      version: remote.version
    };

    const local = await model.findOne({ where: { id: remote.id }, paranoid: false });
    if (!local) {
      await model.create(
        {
          id: remote.id,
          workspaceId,
          ...values,
          createdAt: new Date(remote.createdAt),
          localRevision: 0,
          syncedRevision: 0,
          ...(table === 'transactions' ? { userId: null } : {})
        },
        { silent: true }
      );
      return 'inserted';
    }
    if (local.workspaceId !== workspaceId) throw new Error('O registro recebido é de outro workspace.');

    if (options.expectedLocalRevision !== undefined) {
      if (local.localRevision !== options.expectedLocalRevision) return 'kept-local';
    } else {
      if (local.localRevision > local.syncedRevision) return 'kept-local';
      if (local.version >= remote.version) return 'unchanged';
    }
    // Muda version e/ou syncedRevision: o gatilho não conta isto como alteração local.
    await model.update(
      { ...values, syncedRevision: local.localRevision },
      { where: { id: remote.id, workspaceId }, paranoid: false, silent: true }
    );
    return 'applied';
  },

  /**
   * "Reenviar tudo para a nuvem": deixa todos os registros do workspace pendentes,
   * como se nunca tivessem sido enviados (version 0), e recomeça o recebimento do
   * zero. Serve para recuperar a nuvem a partir do aparelho.
   */
  async markAllForResend(workspaceId) {
    await sequelize.transaction(async (transaction) => {
      for (const model of Object.values(SYNC_MODELS)) {
        await model.update(
          { version: 0, syncedRevision: literal('`localRevision` - 1') },
          { where: { workspaceId }, paranoid: false, silent: true, transaction }
        );
      }
      await sync.setCursor(workspaceId, 0, { transaction });
    });
  }
};

/** Campos de cada tabela que vêm da nuvem (além de id, horários e version). */
const REMOTE_FIELDS = {
  categories: ['name'],
  banks: ['name', 'balanceCents', 'isActive'],
  transactions: ['transactionType', 'amountCents', 'occurredOn', 'description', 'categoryId', 'bankId', 'status']
};

/** Nome da última migração: vai no backup para dizer de que versão do banco ele veio. */
const schemaName = () => migrations[migrations.length - 1].name;

module.exports = { users, categories, banks, transactions, workspaces, sync, schemaName };
