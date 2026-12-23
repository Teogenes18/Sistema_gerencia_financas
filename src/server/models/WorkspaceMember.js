const { DataTypes } = require('sequelize');
const { sequelize } = require('../database');

/** Quem participa de cada workspace, e com qual papel ('owner' por enquanto). */
const WorkspaceMember = sequelize.define('WorkspaceMember', {
  workspaceId: {
    type: DataTypes.STRING(36),
    primaryKey: true,
    allowNull: false
  },
  userId: {
    type: DataTypes.STRING(36),
    primaryKey: true,
    allowNull: false
  },
  role: {
    type: DataTypes.STRING,
    allowNull: false
  }
}, {
  tableName: 'workspace_members',
  timestamps: true
});

module.exports = WorkspaceMember;
