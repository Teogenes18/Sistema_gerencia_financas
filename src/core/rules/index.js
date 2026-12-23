const { createCategoryRules } = require('./categories');
const { createBankRules } = require('./banks');
const { createTransactionRules } = require('./transactions');
const { createImportRules } = require('./imports');
const { createUserRules } = require('./users');
const { createBackupRules } = require('./backup');
const { assertSession } = require('./shared');

/**
 * Regras do app, iguais em todas as plataformas (desktop, web e celular).
 *
 * As regras não sabem onde os dados ficam: recebem um armazenamento ("store")
 * com operações simples. No desktop é o SQLite pelo Sequelize
 * (src/server/store/sequelizeStore.js); a web e o celular terão os seus. O que
 * um armazenamento precisa fazer está em src/core/rules/STORE.md e é conferido
 * pelo teste de contrato (tests/helpers/storeContract.js).
 *
 * @param {object} store o armazenamento
 * @param {object} options passwords: { hash, verify } para as contas locais
 */
function createRules(store, { passwords } = {}) {
  const categories = createCategoryRules(store);
  const banks = createBankRules(store);
  const transactions = createTransactionRules(store, {
    findOwnBank: banks.findOwnBank,
    findAvailableCategory: categories.findAvailableCategory
  });
  const imports = createImportRules(store, { listCategories: categories.listCategories });
  const users = passwords ? createUserRules(store, { passwords }) : null;
  const backup = createBackupRules(store);
  return { categories, banks, transactions, imports, users, backup };
}

module.exports = { createRules, assertSession };
