const crypto = require('crypto');
const { DataTypes } = require('sequelize');

/**
 * Última parte da troca de esquema (1.6c), preparando a sincronização entre aparelhos:
 *
 * - categories, banks e transactions passam a usar UUID como chave, em vez de
 *   números sequenciais. Aparelhos diferentes, offline, podem criar registros sem
 *   colisão de IDs.
 * - As 8 categorias padrão recebem UUIDs FIXOS, iguais em todos os aparelhos.
 * - categories.legacyId guarda o número antigo (1 a 8), para que arquivos CSV com
 *   esses números continuem sendo importados.
 * - deletedAt (exclusão lógica): excluir passa a marcar a data em vez de apagar a
 *   linha, para que a exclusão possa ser enviada a outros aparelhos no futuro.
 *
 * Os vínculos são preservados: cada transação passa a apontar para o novo UUID do
 * seu banco e da sua categoria. Recria tabelas (rebuildsTables).
 */

// UUIDs fixos das categorias padrão (não altere: identificam a mesma categoria em todos os aparelhos).
const DEFAULT_CATEGORY_IDS = {
  1: '87c56339-51ca-43c7-a7b3-beb6d4e127b7', // Salário
  2: '97665c61-5ddf-4f5d-a9e9-e6b040f2ecef', // Conta
  3: 'cb64ec7d-51fc-4204-b1bd-1fc0312f4103', // Alimentação
  4: '8b46b9a3-6a85-4d8e-9bf8-2d3bed5777ba', // Saúde
  5: 'b4ca6d66-0815-4229-be11-a82a5fa35a4b', // Transporte
  6: 'f308b1e5-26af-4441-9a95-54adec62580f', // Lazer
  7: '360afbe6-9856-4657-be0e-c10b5879005d', // Aluguel
  8: '31ad2723-a1f1-49d6-8774-b162291fdcdb' // Investimento
};

const ID = () => ({ type: DataTypes.STRING(36), primaryKey: true, allowNull: false });
const timestampsAndDeletion = () => ({
  createdAt: { type: DataTypes.DATE, allowNull: false },
  updatedAt: { type: DataTypes.DATE, allowNull: false },
  deletedAt: { type: DataTypes.DATE, allowNull: true }
});

async function rebuild({ sequelize, queryInterface }, table, columns, rows) {
  const temp = `${table}_novo`;
  await queryInterface.createTable(temp, columns);
  for (const row of rows) {
    const cols = Object.keys(row);
    await sequelize.query(
      `INSERT INTO \`${temp}\` (${cols.map((c) => `\`${c}\``).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
      { replacements: Object.values(row) }
    );
  }
  await sequelize.query(`DROP TABLE \`${table}\``);
  await sequelize.query(`ALTER TABLE \`${temp}\` RENAME TO \`${table}\``);
}

async function up(ctx) {
  const { sequelize, queryInterface } = ctx;
  const select = async (sql) => (await sequelize.query(sql))[0];

  // 1. Categorias: UUID fixo para as padrão, aleatório para as demais.
  const categories = await select('SELECT * FROM categories ORDER BY id');
  const categoryId = new Map(categories.map((c) => [c.id, DEFAULT_CATEGORY_IDS[c.id] || crypto.randomUUID()]));

  await rebuild(
    ctx,
    'categories',
    {
      id: ID(),
      legacyId: { type: DataTypes.INTEGER, allowNull: true, unique: true },
      name: { type: DataTypes.STRING, allowNull: false },
      ...timestampsAndDeletion()
    },
    categories.map((c) => ({
      id: categoryId.get(c.id),
      legacyId: c.id,
      name: c.name,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt
    }))
  );

  // 2. Bancos.
  const banks = await select('SELECT * FROM banks ORDER BY id');
  const bankId = new Map(banks.map((b) => [b.id, crypto.randomUUID()]));

  await rebuild(
    ctx,
    'banks',
    {
      id: ID(),
      workspaceId: {
        type: DataTypes.STRING(36),
        allowNull: false,
        references: { model: 'workspaces', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'NO ACTION'
      },
      name: { type: DataTypes.STRING, allowNull: false },
      balanceCents: { type: DataTypes.INTEGER, allowNull: false },
      isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      ...timestampsAndDeletion()
    },
    banks.map((b) => ({
      id: bankId.get(b.id),
      workspaceId: b.workspaceId,
      name: b.name,
      balanceCents: b.balanceCents,
      isActive: b.isActive,
      createdAt: b.createdAt,
      updatedAt: b.updatedAt
    }))
  );

  // 3. Transações, apontando para os novos IDs de banco e categoria.
  const transactions = await select('SELECT * FROM transactions ORDER BY id');
  const currentColumns = await queryInterface.describeTable('transactions');

  await rebuild(
    ctx,
    'transactions',
    {
      id: ID(),
      workspaceId: {
        type: DataTypes.STRING(36),
        allowNull: false,
        references: { model: 'workspaces', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'NO ACTION'
      },
      userId: {
        type: DataTypes.STRING(36),
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL'
      },
      transactionType: { type: DataTypes.STRING, allowNull: false },
      occurredOn: { type: DataTypes.STRING, allowNull: false },
      description: { type: DataTypes.STRING, allowNull: false },
      categoryId: {
        type: DataTypes.STRING(36),
        // Bancos de versões antigas podem ter categoryId vazio (veja a migração 0001).
        allowNull: currentColumns.categoryId.allowNull,
        references: { model: 'categories', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL'
      },
      bankId: {
        type: DataTypes.STRING(36),
        allowNull: true,
        references: { model: 'banks', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL'
      },
      status: { type: DataTypes.SMALLINT, allowNull: false, defaultValue: 1 },
      amountCents: { type: DataTypes.INTEGER, allowNull: false },
      ...timestampsAndDeletion()
    },
    transactions.map((t) => ({
      id: crypto.randomUUID(),
      workspaceId: t.workspaceId,
      userId: t.userId,
      transactionType: t.transactionType,
      occurredOn: t.occurredOn,
      description: t.description,
      categoryId: t.categoryId == null ? null : categoryId.get(t.categoryId),
      bankId: t.bankId == null ? null : bankId.get(t.bankId),
      status: t.status,
      amountCents: t.amountCents,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt
    }))
  );

  // DROP TABLE remove os índices junto; recria os da migração 0004.
  await sequelize.query('CREATE INDEX `banks_workspace` ON `banks` (`workspaceId`)');
  await sequelize.query('CREATE INDEX `transactions_workspace_date` ON `transactions` (`workspaceId`, `occurredOn`)');
}

module.exports = {
  name: '0005-uuid-e-exclusao-logica',
  rebuildsTables: true,
  up,
  DEFAULT_CATEGORY_IDS
};
