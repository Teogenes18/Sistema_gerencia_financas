const crypto = require('crypto');
const { DataTypes } = require('sequelize');
const { sequelize } = require('../database');

const Category = sequelize.define('Category', {
  id: {
    type: DataTypes.STRING(36),
    primaryKey: true,
    allowNull: false,
    defaultValue: () => crypto.randomUUID()
  },
  // Número antigo da categoria (1 a 8 nas padrão), aceito na importação de CSV.
  legacyId: {
    type: DataTypes.INTEGER,
    allowNull: true,
    unique: true
  },
  name: {
    type: DataTypes.STRING,
    allowNull: false
  },
  // Dono da categoria. NULL = uma das 8 categorias padrão, comum a todos e fixa.
  workspaceId: {
    type: DataTypes.STRING(36),
    allowNull: true
  },
  // Sincronização (migração 0007): versão confirmada pela nuvem, alteração local e
  // última alteração enviada. Pendente de envio quando localRevision > syncedRevision.
  // Só o armazenamento (src/server/store) as lê; as regras e as telas não as veem.
  version: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  localRevision: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
  syncedRevision: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 }
}, {
  tableName: 'categories',
  timestamps: true,
  // Exclusão lógica: destroy() preenche deletedAt em vez de apagar a linha.
  paranoid: true
});

module.exports = Category;
