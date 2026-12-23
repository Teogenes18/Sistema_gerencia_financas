const crypto = require('crypto');
const { DataTypes } = require('sequelize');
const { sequelize } = require('../database');

const Bank = sequelize.define('Bank', {
  id: {
    type: DataTypes.STRING(36),
    primaryKey: true,
    allowNull: false,
    defaultValue: () => crypto.randomUUID()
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
  },
  // Sincronização (migração 0007): versão confirmada pela nuvem, alteração local e
  // última alteração enviada. Pendente de envio quando localRevision > syncedRevision.
  // Só o armazenamento (src/server/store) as lê; as regras e as telas não as veem.
  version: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  localRevision: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
  syncedRevision: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 }
}, {
  tableName: 'banks',
  timestamps: true,
  // Exclusão lógica: destroy() preenche deletedAt em vez de apagar a linha.
  paranoid: true
});

module.exports = Bank;
