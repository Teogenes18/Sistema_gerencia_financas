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

// Apaga os dados criados pelos testes, mantendo as categorias padrão.
export async function resetData() {
  const { Transaction, Bank, User } = models;
  await Transaction.destroy({ where: {}, truncate: true });
  await Bank.destroy({ where: {}, truncate: true });
  await User.destroy({ where: {}, truncate: true });
}

// As transações têm chave estrangeira para `users.email`, então o dono precisa existir.
// O hash é fictício para não pagar o custo do bcrypt em cada teste.
export async function createUsers(...emails) {
  for (const email of emails) {
    await models.User.create({ email, fullName: email.split('@')[0], passwordHash: 'hash-de-teste' });
  }
}

export async function createBank(nome = 'Banco Teste', saldo = 0) {
  await controllers.bankController.addBank({ nome, saldo });
  const banks = await controllers.bankController.listBanks();
  return banks.find((b) => b.name === nome);
}

export function txPayload(overrides = {}) {
  return {
    transactionType: 'despesa',
    amount: 50,
    occurredOn: '2026-01-10',
    description: 'Mercado',
    categoryId: 3,
    bankId: null,
    userEmail: 'ana@exemplo.com',
    status: 1,
    ...overrides
  };
}

export { sequelize, models, controllers };
