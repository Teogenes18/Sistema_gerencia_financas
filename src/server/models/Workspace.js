const crypto = require('crypto');
const { DataTypes } = require('sequelize');
const { sequelize } = require('../database');

/**
 * Espaço financeiro: dono dos bancos e das transações.
 * Hoje cada usuário tem um espaço pessoal; no futuro plano Família, um espaço
 * poderá ter vários membros (veja WorkspaceMember).
 */
const Workspace = sequelize.define('Workspace', {
  id: {
    type: DataTypes.STRING(36),
    primaryKey: true,
    allowNull: false,
    defaultValue: () => crypto.randomUUID()
  },
  name: {
    type: DataTypes.STRING,
    allowNull: false
  }
}, {
  tableName: 'workspaces',
  timestamps: true
});

module.exports = Workspace;
