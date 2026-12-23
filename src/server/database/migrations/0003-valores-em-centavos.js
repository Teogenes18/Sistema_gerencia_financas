/**
 * Troca os valores monetários de FLOAT (reais) por INTEGER (centavos):
 * - transactions.amount  -> transactions.amountCents
 * - banks.balance        -> banks.balanceCents
 *
 * A conversão usa ROUND(valor * 100): os valores gravados como FLOAT carregam
 * pequenos erros (ex.: 0.29 * 100 = 28.999999999999996), e o arredondamento
 * recupera o centavo digitado. A coluna antiga é removida em seguida.
 *
 * Usa ALTER TABLE ... DROP COLUMN, disponível a partir do SQLite 3.35, o que
 * evita recriar as tabelas (e mexer nas chaves estrangeiras).
 */

const CONVERSIONS = [
  { table: 'transactions', from: 'amount', to: 'amountCents' },
  { table: 'banks', from: 'balance', to: 'balanceCents' }
];

function versionAtLeast(version, [major, minor]) {
  const [a, b] = version.split('.').map(Number);
  return a > major || (a === major && b >= minor);
}

async function up({ sequelize, queryInterface, transaction }) {
  const [[{ version }]] = await sequelize.query('SELECT sqlite_version() AS version', { transaction });
  if (!versionAtLeast(version, [3, 35])) {
    throw new Error(`A migração para centavos exige SQLite 3.35 ou mais recente (encontrado: ${version}).`);
  }

  for (const { table, from, to } of CONVERSIONS) {
    const columns = await queryInterface.describeTable(table, { transaction });
    if (columns[to] && !columns[from]) continue; // já convertido

    // DEFAULT 0 é exigido pelo SQLite para adicionar uma coluna NOT NULL a uma tabela com registros;
    // o UPDATE logo abaixo preenche todos os valores reais.
    await sequelize.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${to}\` INTEGER NOT NULL DEFAULT 0`, { transaction });
    await sequelize.query(`UPDATE \`${table}\` SET \`${to}\` = CAST(ROUND(\`${from}\` * 100) AS INTEGER)`, {
      transaction
    });
    await sequelize.query(`ALTER TABLE \`${table}\` DROP COLUMN \`${from}\``, { transaction });
  }
}

module.exports = {
  name: '0003-valores-em-centavos',
  up
};
