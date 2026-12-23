const { DataTypes } = require('sequelize');
const { sequelize } = require('../database');

const Bank = sequelize.define('Bank', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true
  },
  // Dono do banco. Cada usuário só vê os bancos do próprio workspace.
  workspaceId: {
    type: DataTypes.STRING(36),
    allowNull: false
  },
  name: {
    type: DataTypes.STRING,
    allowNull: false
  },
  // Saldo inicial em centavos inteiros (ex.: R$ 150,75 = 15075). Veja src/server/money.js.
  balanceCents: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  isActive: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: true
  }
}, {
  tableName: 'banks',
  timestamps: true
});

module.exports = Bank;
