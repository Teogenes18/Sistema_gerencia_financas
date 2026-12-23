const crypto = require('crypto');
const { DataTypes } = require('sequelize');
const { sequelize } = require('../database');

const Transaction = sequelize.define('Transaction', {
  id: {
    type: DataTypes.STRING(36),
    primaryKey: true,
    allowNull: false,
    defaultValue: () => crypto.randomUUID()
  },
  transactionType: {
    type: DataTypes.STRING,
    allowNull: false
  },
  // Valor em centavos inteiros (ex.: R$ 45,90 = 4590). Veja src/server/money.js.
  amountCents: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  occurredOn: {
    type: DataTypes.STRING,
    allowNull: false
  },
  description: {
    type: DataTypes.STRING,
    allowNull: false
  },
  categoryId: {
    type: DataTypes.STRING(36),
    allowNull: false,
    references: {
      model: 'categories',
      key: 'id'
    },
    onUpdate: 'CASCADE',
    onDelete: 'SET NULL'
 },
  bankId: {
    type: DataTypes.STRING(36),
    allowNull: true,
    references: {
      model: 'banks',
      key: 'id'
    },
    onUpdate: 'CASCADE',
    onDelete: 'SET NULL'
 },
  // Dono da transação: o workspace. As consultas sempre filtram por ele.
  workspaceId: {
    type: DataTypes.STRING(36),
    allowNull: false
  },
  // Quem lançou. Opcional: se um membro sair do workspace, a transação fica.
  userId: {
    type: DataTypes.STRING(36),
    allowNull: true
  },
  status: {
    type: DataTypes.SMALLINT,
    allowNull: false,
    defaultValue: 1
  }
}, {
  tableName: 'transactions',
  timestamps: true,
  // Exclusão lógica: destroy() preenche deletedAt em vez de apagar a linha.
  paranoid: true
});

module.exports = Transaction;
