const Bank = require('./Bank');
const Transaction = require('./Transaction');
const User = require('./User');
const Category = require('./Category');
const Workspace = require('./Workspace');
const WorkspaceMember = require('./WorkspaceMember');

// Participação nos workspaces
WorkspaceMember.belongsTo(Workspace, { foreignKey: 'workspaceId', as: 'workspace' });
WorkspaceMember.belongsTo(User, { foreignKey: 'userId', as: 'user' });
Workspace.hasMany(WorkspaceMember, { foreignKey: 'workspaceId', as: 'members' });
User.hasMany(WorkspaceMember, { foreignKey: 'userId', as: 'memberships' });

// Dono dos dados
Bank.belongsTo(Workspace, { foreignKey: 'workspaceId', as: 'workspace' });
Transaction.belongsTo(Workspace, { foreignKey: 'workspaceId', as: 'workspace' });

// Autor da transação
Transaction.belongsTo(User, { foreignKey: 'userId', as: 'author' });
User.hasMany(Transaction, { foreignKey: 'userId', as: 'transactions' });

Transaction.belongsTo(Category, {
  foreignKey: 'categoryId',
  as: 'category'
});

Category.hasMany(Transaction, {
  foreignKey: 'categoryId',
  as: 'transactions'
});

Transaction.belongsTo(Bank, {
  foreignKey: 'bankId',
  as: 'bank'
});

Bank.hasMany(Transaction, {
  foreignKey: 'bankId',
  as: 'transactionsByBank'
});

module.exports = {
  Bank,
  Transaction,
  User,
  Category,
  Workspace,
  WorkspaceMember
};
