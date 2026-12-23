const path = require('path');
const { Sequelize } = require('sequelize');
const { runMigrations, backupDatabase } = require('./migrator');
const migrations = require('./migrations');

// O caminho do banco é definido por quem inicia o aplicativo:
// - main.js aponta para a pasta de dados do usuário (veja ./location.js);
// - os testes usam ':memory:' (veja vitest.config.mjs).
// Não há caminho padrão de propósito: gravar dentro da pasta do aplicativo
// quebra o app instalado e faz os dados sumirem a cada atualização.
const databasePath = process.env.FINANCE_DB_STORAGE;

if (!databasePath) {
  throw new Error(
    'FINANCE_DB_STORAGE não definido: o caminho do banco de dados deve ser configurado antes de carregar este módulo.'
  );
}

const sequelize = new Sequelize({
  dialect: 'sqlite',
  storage: databasePath,
  logging: false,
  pool: {
    max: 1,
    min: 1,
    acquire: 30000,
    idle: 10000
  }
});

async function initializeDatabase() {
  require('../models');

  await sequelize.authenticate();

  try {
    await sequelize.query('PRAGMA journal_mode = WAL;');
    await sequelize.query('PRAGMA synchronous = NORMAL;');
    await sequelize.query('PRAGMA busy_timeout = 5000;');
  } catch (e) {
    console.warn('Falha ao aplicar PRAGMAs:', e);
  }

  await sequelize.query('PRAGMA foreign_keys = ON;');

  // A estrutura do banco é mantida por migrações versionadas (./migrations),
  // aplicadas uma única vez cada. O antigo sequelize.sync({ alter: true }) podia
  // recriar tabelas a cada inicialização e perder dados em atualizações.
  const backupDir = databasePath === ':memory:' ? null : path.join(path.dirname(databasePath), 'backups');
  const result = await runMigrations(sequelize, { migrations, backupDir });

  if (result.applied.length > 0) {
    console.info(`Migrações aplicadas: ${result.applied.join(', ')}`);
    if (result.backupPath) console.info(`Backup feito antes das migrações: ${result.backupPath}`);
  }

  return result;
}

/** Pasta das cópias de segurança automáticas (data/backups), ou null no banco em memória dos testes. */
function getBackupDirectory() {
  return databasePath === ':memory:' ? null : path.join(path.dirname(databasePath), 'backups');
}

/**
 * Cópia completa do banco antes de uma operação que substitui dados (como
 * restaurar um backup). Mantém as 5 mais recentes deste tipo.
 * @returns {Promise<string|null>} caminho da cópia, ou null no banco em memória
 */
async function createSafetyCopy(prefix) {
  const backupDir = getBackupDirectory();
  if (!backupDir) return null;
  return backupDatabase(sequelize, backupDir, 5, prefix);
}

module.exports = {
  sequelize,
  initializeDatabase,
  getBackupDirectory,
  createSafetyCopy
};