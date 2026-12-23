/**
 * Categorias próprias: cada workspace pode criar as suas, além das 8 padrão.
 *
 * - categories.workspaceId: dono da categoria. NULL = categoria padrão, que
 *   todos veem e ninguém altera (os UUIDs fixos são usados pela importação e,
 *   no futuro, pela sincronização entre aparelhos).
 * - Excluir o workspace apaga as categorias dele.
 *
 * ADD COLUMN com REFERENCES é permitido no SQLite quando o padrão é NULL, o
 * que evita recriar a tabela (e mexer nas chaves estrangeiras).
 */
async function up({ sequelize, queryInterface, transaction }) {
  const columns = await queryInterface.describeTable('categories', { transaction });
  if (!columns.workspaceId) {
    await sequelize.query(
      'ALTER TABLE `categories` ADD COLUMN `workspaceId` VARCHAR(36) NULL REFERENCES `workspaces` (`id`) ON DELETE CASCADE ON UPDATE CASCADE',
      { transaction }
    );
  }
  await sequelize.query('CREATE INDEX IF NOT EXISTS `categories_workspace` ON `categories` (`workspaceId`)', { transaction });
}

module.exports = {
  name: '0006-categorias-por-workspace',
  up
};
