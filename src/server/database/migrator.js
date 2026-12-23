const fs = require('fs');
const path = require('path');

// Tabela que registra quais migrações já foram aplicadas neste banco.
const MIGRATIONS_TABLE = 'schema_migrations';
const BACKUP_PREFIX = 'finance-antes-migracao-';

async function ensureMigrationsTable(sequelize) {
  await sequelize.query(
    `CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} (name VARCHAR(255) PRIMARY KEY, appliedAt DATETIME NOT NULL)`
  );
}

async function getAppliedMigrations(sequelize) {
  const [rows] = await sequelize.query(`SELECT name FROM ${MIGRATIONS_TABLE} ORDER BY name`);
  return rows.map((row) => row.name);
}

async function hasDataTables(sequelize) {
  const [rows] = await sequelize.query(
    `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> '${MIGRATIONS_TABLE}'`
  );
  return rows.length > 0;
}

function validateMigrations(migrations) {
  const names = migrations.map((m) => m.name);
  const sorted = [...names].sort();
  if (new Set(names).size !== names.length) {
    throw new Error('Há migrações com nomes repetidos.');
  }
  if (names.some((name, i) => name !== sorted[i])) {
    throw new Error('As migrações devem estar listadas em ordem alfabética (prefixo numérico).');
  }
}

function pruneBackups(backupDir, keep, prefix = BACKUP_PREFIX) {
  const backups = fs
    .readdirSync(backupDir)
    .filter((file) => file.startsWith(prefix) && file.endsWith('.sqlite'))
    .sort();
  for (const file of backups.slice(0, Math.max(0, backups.length - keep))) {
    fs.rmSync(path.join(backupDir, file), { force: true });
  }
}

/**
 * Cópia consistente do banco (antes de alterar sua estrutura ou de restaurar um backup).
 * VACUUM INTO grava um snapshot completo, inclusive o que ainda está no arquivo -wal.
 * Mantém só as `keep` cópias mais recentes com o mesmo prefixo.
 */
async function backupDatabase(sequelize, backupDir, keep, prefix = BACKUP_PREFIX) {
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(backupDir, `${prefix}${stamp}.sqlite`);
  await sequelize.query(`VACUUM INTO ${sequelize.escape(backupPath)}`);
  pruneBackups(backupDir, keep, prefix);
  return backupPath;
}

/**
 * Aplica, em ordem, as migrações que ainda não rodaram neste banco.
 *
 * - Cada migração roda dentro de uma transação: se falhar, nada dela fica gravado
 *   e as migrações seguintes não são executadas.
 * - Se o banco já tem dados e há migrações pendentes, um backup é feito antes.
 * - Se o banco registra uma migração que este código não conhece, ele foi criado
 *   por uma versão mais nova do app; nada é alterado e um erro é lançado.
 *
 * @param {import('sequelize').Sequelize} sequelize
 * @param {object} options
 * @param {Array<{ name: string, up: Function }>} options.migrations
 * @param {string|null} [options.backupDir] pasta dos backups (null desativa)
 * @param {number} [options.keepBackups] quantos backups manter
 * @returns {Promise<{ applied: string[], backupPath: string | null }>}
 */
async function runMigrations(sequelize, { migrations, backupDir = null, keepBackups = 5, logger = console }) {
  validateMigrations(migrations);
  await ensureMigrationsTable(sequelize);

  const known = new Set(migrations.map((m) => m.name));
  const applied = await getAppliedMigrations(sequelize);
  const unknown = applied.filter((name) => !known.has(name));
  if (unknown.length > 0) {
    throw new Error(
      `O banco de dados foi atualizado por uma versão mais nova do aplicativo (migração ${unknown.join(', ')}). ` +
        'Instale a versão mais recente para abri-lo.'
    );
  }

  const appliedSet = new Set(applied);
  const pending = migrations.filter((m) => !appliedSet.has(m.name));
  if (pending.length === 0) {
    return { applied: [], backupPath: null };
  }

  let backupPath = null;
  if (backupDir && (await hasDataTables(sequelize))) {
    backupPath = await backupDatabase(sequelize, backupDir, keepBackups);
  }

  for (const migration of pending) {
    if (migration.rebuildsTables) {
      await runWithForeignKeysOff(sequelize, migration, logger);
    } else {
      await runInTransaction(sequelize, migration, logger);
    }
  }

  return { applied: pending.map((m) => m.name), backupPath };
}

function recordMigration(sequelize, migration, transaction) {
  return sequelize.query(`INSERT INTO ${MIGRATIONS_TABLE} (name, appliedAt) VALUES (?, ?)`, {
    replacements: [migration.name, new Date().toISOString()],
    transaction
  });
}

async function runInTransaction(sequelize, migration, logger) {
  const queryInterface = sequelize.getQueryInterface();
  await sequelize.transaction(async (transaction) => {
    // Toda consulta da migração deve receber { transaction } para fazer parte dela.
    await migration.up({ queryInterface, sequelize, transaction, logger });
    await recordMigration(sequelize, migration, transaction);
  });
}

/**
 * Para migrações que recriam tabelas (`rebuildsTables: true`), seguindo o procedimento
 * oficial do SQLite (https://www.sqlite.org/lang_altertable.html#otheralter):
 *
 * 1. as chaves estrangeiras são desligadas FORA da transação (dentro dela o PRAGMA
 *    não tem efeito). Com elas ligadas, apagar uma tabela dispararia os
 *    ON DELETE SET NULL das tabelas que a referenciam e perderia vínculos;
 * 2. tudo roda numa única transação na conexão principal (por isso a migração
 *    recebe `transaction: undefined` e NÃO deve abrir transações próprias);
 * 3. antes de gravar, PRAGMA foreign_key_check confere que nenhuma referência
 *    ficou quebrada; se ficou, tudo é desfeito;
 * 4. as chaves estrangeiras são religadas, com sucesso ou erro.
 */
async function runWithForeignKeysOff(sequelize, migration, logger) {
  const queryInterface = sequelize.getQueryInterface();
  await sequelize.query('PRAGMA foreign_keys = OFF');
  try {
    await sequelize.query('BEGIN IMMEDIATE');
    try {
      await migration.up({ queryInterface, sequelize, transaction: undefined, logger });

      const [violations] = await sequelize.query('PRAGMA foreign_key_check');
      if (violations.length > 0) {
        const sample = violations
          .slice(0, 3)
          .map((v) => `${v.table} (linha ${v.rowid}) -> ${v.parent}`)
          .join('; ');
        throw new Error(`A migração ${migration.name} deixaria referências quebradas: ${sample}`);
      }

      await recordMigration(sequelize, migration, undefined);
      await sequelize.query('COMMIT');
    } catch (error) {
      await sequelize.query('ROLLBACK').catch(() => {});
      throw error;
    }
  } finally {
    await sequelize.query('PRAGMA foreign_keys = ON');
  }
}

module.exports = {
  MIGRATIONS_TABLE,
  runMigrations,
  backupDatabase
};
