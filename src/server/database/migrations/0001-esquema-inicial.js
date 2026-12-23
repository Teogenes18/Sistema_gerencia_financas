const { DataTypes } = require('sequelize');

/**
 * Esquema inicial: reproduz exatamente as tabelas que o `sequelize.sync({ alter: true })`
 * criava até a introdução das migrações.
 *
 * Funciona para três situações:
 * - banco novo: cria todas as tabelas;
 * - banco já criado pelo sync (esquema atual): não altera nada;
 * - banco de versões antigas (ex.: sem a tabela `categories` ou sem as colunas
 *   `categoryId`/`bankId`): cria o que falta, sem apagar nem recriar tabelas.
 *
 * Colunas obrigatórias sem valor padrão adicionadas a tabelas que já têm registros
 * entram como opcionais, porque o SQLite não permite adicioná-las de outra forma.
 */

const timestamps = () => ({
  createdAt: { type: DataTypes.DATE, allowNull: false },
  updatedAt: { type: DataTypes.DATE, allowNull: false }
});

// Ordem importa: tabelas referenciadas vêm antes de quem as referencia.
const TABLES = [
  [
    'users',
    {
      email: { type: DataTypes.STRING, primaryKey: true },
      fullName: { type: DataTypes.STRING, allowNull: false },
      passwordHash: { type: DataTypes.STRING, allowNull: false },
      ...timestamps()
    }
  ],
  [
    'categories',
    {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      name: { type: DataTypes.STRING, allowNull: false },
      ...timestamps()
    }
  ],
  [
    'banks',
    {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      name: { type: DataTypes.STRING, allowNull: false },
      balance: { type: DataTypes.FLOAT, allowNull: false },
      isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      ...timestamps()
    }
  ],
  [
    'transactions',
    {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      transactionType: { type: DataTypes.STRING, allowNull: false },
      amount: { type: DataTypes.FLOAT, allowNull: false },
      occurredOn: { type: DataTypes.STRING, allowNull: false },
      description: { type: DataTypes.STRING, allowNull: false },
      categoryId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: 'categories', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL'
      },
      bankId: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: 'banks', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL'
      },
      userEmail: {
        type: DataTypes.STRING,
        allowNull: false,
        references: { model: 'users', key: 'email' },
        onUpdate: 'CASCADE',
        onDelete: 'NO ACTION'
      },
      status: { type: DataTypes.SMALLINT, allowNull: false, defaultValue: 1 },
      ...timestamps()
    }
  ]
];

async function up({ queryInterface, transaction, logger }) {
  const existingTables = await queryInterface.showAllTables({ transaction });

  for (const [table, columns] of TABLES) {
    if (!existingTables.includes(table)) {
      await queryInterface.createTable(table, columns, { transaction });
      continue;
    }

    const currentColumns = await queryInterface.describeTable(table, { transaction });
    for (const [column, definition] of Object.entries(columns)) {
      if (currentColumns[column]) continue;

      const requiredWithoutDefault = definition.allowNull === false && definition.defaultValue === undefined;
      const toAdd = requiredWithoutDefault ? { ...definition, allowNull: true } : definition;
      await queryInterface.addColumn(table, column, toAdd, { transaction });

      if (requiredWithoutDefault) {
        logger.warn(
          `Migração 0001: coluna ${table}.${column} adicionada como opcional, pois a tabela já existia sem ela.`
        );
      }
    }
  }
}

module.exports = {
  name: '0001-esquema-inicial',
  up,
  TABLES
};
