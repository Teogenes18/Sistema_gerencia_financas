import { createRequire } from 'node:module';

// O back-end é CommonJS; carregá-lo pelo require nativo do Node evita
// transformações do Vitest e reproduz exatamente o que o Electron executa.
const require = createRequire(import.meta.url);

if (process.env.FINANCE_DB_STORAGE !== ':memory:') {
  throw new Error('Os testes devem rodar com FINANCE_DB_STORAGE=":memory:" (veja vitest.config.mjs).');
}

const { sequelize, initializeDatabase } = require('../../src/server/database');
const models = require('../../src/server/models');
const controllers = require('../../src/server/controllers');

let initialized = false;

export async function setupDatabase() {
  if (!initialized) {
    await initializeDatabase();
    initialized = true;
  }
}

// Apaga de verdade (force: true, ignorando a exclusão lógica) os dados criados
// pelos testes, mantendo as categorias padrão (as que não têm workspace).
export async function resetData() {
  const { Transaction, Bank, Category, WorkspaceMember, Workspace, User } = models;
  const { Op } = require('sequelize');
  await Transaction.destroy({ where: {}, truncate: true, force: true });
  await Bank.destroy({ where: {}, truncate: true, force: true });
  await Category.destroy({ where: { workspaceId: { [Op.ne]: null } }, force: true });
  for (const model of [WorkspaceMember, Workspace, User]) {
    await model.destroy({ where: {}, truncate: true, force: true });
  }
}

// UUIDs fixos das categorias padrão, pelo número antigo (1 = Salário, 3 = Alimentação...).
export const CATEGORY = require('../../src/server/database/migrations/0005-uuid-e-exclusao-logica').DEFAULT_CATEGORY_IDS;

/**
 * Cria um usuário com seu workspace pessoal e devolve a sessão dele
 * ({ userId, workspaceId }), no formato que o processo principal passa aos controllers.
 * O hash é fictício para não pagar o custo do bcrypt em cada teste.
 */
export async function createUser(email = 'ana@exemplo.com') {
  const { User, Workspace, WorkspaceMember } = models;
  const user = await User.create({ email, fullName: email.split('@')[0], passwordHash: 'hash-de-teste' });
  const workspace = await Workspace.create({ name: 'Pessoal' });
  await WorkspaceMember.create({ workspaceId: workspace.id, userId: user.id, role: 'owner' });
  return { userId: user.id, workspaceId: workspace.id };
}

export async function createBank(session, nome = 'Banco Teste', saldo = 0) {
  await controllers.bankController.addBank(session, { nome, saldo });
  const banks = await controllers.bankController.listBanks(session);
  return banks.find((b) => b.name === nome);
}

export function txPayload(overrides = {}) {
  return {
    transactionType: 'despesa',
    amount: 50,
    occurredOn: '2026-01-10',
    description: 'Mercado',
    categoryId: CATEGORY[3], // Alimentação
    bankId: null,
    status: 1,
    ...overrides
  };
}

export { sequelize, models, controllers };
