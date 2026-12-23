/**
 * Prepara o banco para a sincronização entre aparelhos (Fase 2).
 *
 * Em categorias, bancos e transações, cada registro ganha três números:
 * - version: a última versão do registro confirmada pela nuvem (0 = nunca enviado);
 * - localRevision: sobe a cada alteração feita neste aparelho;
 * - syncedRevision: a última alteração deste aparelho que a nuvem já recebeu.
 * O registro está pendente de envio quando localRevision > syncedRevision.
 *
 * Quem sobe o localRevision é um gatilho do SQLite: assim nenhuma alteração passa
 * sem ser registrada, venha de onde vier. A sincronização, ao gravar o que veio da
 * nuvem ou confirmar um envio, muda a version ou o syncedRevision, e o gatilho
 * entende que aquilo não é uma alteração local.
 *
 * Dados que já existem ficam pendentes (vão para a nuvem na primeira
 * sincronização), menos os já excluídos (ninguém mais os tem) e as 8
 * categorias padrão (iguais em todos os aparelhos, nunca são enviadas).
 *
 * sync_state guarda, por workspace, até onde este aparelho já recebeu as
 * mudanças da nuvem (cursor).
 */
const TABLES = ['categories', 'banks', 'transactions'];

const COLUMNS = [
  ['version', 0],
  ['localRevision', 1],
  ['syncedRevision', 0]
];

async function up({ sequelize, queryInterface, transaction }) {
  for (const table of TABLES) {
    const existing = await queryInterface.describeTable(table, { transaction });
    for (const [column, defaultValue] of COLUMNS) {
      if (!existing[column]) {
        await sequelize.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` INTEGER NOT NULL DEFAULT ${defaultValue}`, { transaction });
      }
    }
    await sequelize.query(`UPDATE \`${table}\` SET \`localRevision\` = 0 WHERE \`deletedAt\` IS NOT NULL`, { transaction });

    await sequelize.query(`DROP TRIGGER IF EXISTS \`${table}_alteracao_local\``, { transaction });
    await sequelize.query(
      `CREATE TRIGGER \`${table}_alteracao_local\` AFTER UPDATE ON \`${table}\` FOR EACH ROW
       WHEN NEW.\`version\` = OLD.\`version\`
        AND NEW.\`localRevision\` = OLD.\`localRevision\`
        AND NEW.\`syncedRevision\` = OLD.\`syncedRevision\`
       BEGIN
         UPDATE \`${table}\` SET \`localRevision\` = OLD.\`localRevision\` + 1 WHERE \`id\` = NEW.\`id\`;
       END`,
      { transaction }
    );
    await sequelize.query(
      `CREATE INDEX IF NOT EXISTS \`${table}_pendentes\` ON \`${table}\` (\`workspaceId\`, \`localRevision\`, \`syncedRevision\`)`,
      { transaction }
    );
  }

  await sequelize.query('UPDATE `categories` SET `localRevision` = 0 WHERE `workspaceId` IS NULL', { transaction });

  await sequelize.query(
    `CREATE TABLE IF NOT EXISTS \`sync_state\` (
       \`workspaceId\` VARCHAR(36) PRIMARY KEY REFERENCES \`workspaces\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
       \`cursor\` INTEGER NOT NULL DEFAULT 0,
       \`lastSyncedAt\` DATETIME NULL
     )`,
    { transaction }
  );
}

module.exports = {
  name: '0007-preparar-sincronizacao',
  up
};
