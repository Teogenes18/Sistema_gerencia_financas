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
  }
}, {
  tableName: 'categories',
  timestamps: true,
  // Exclusão lógica: destroy() preenche deletedAt em vez de apagar a linha.
  paranoid: true
});

module.exports = Category;
