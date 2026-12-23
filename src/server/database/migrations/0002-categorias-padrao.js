/**
 * Categorias padrão. Antes das migrações, eram recriadas a cada inicialização;
 * agora são inseridas uma única vez.
 *
 * Os IDs são fixos porque a interface e a importação de CSV dependem deles.
 * Categorias que já existem com esses IDs não são alteradas.
 */

const DEFAULT_CATEGORIES = [
  { id: 1, name: 'Salário' },
  { id: 2, name: 'Conta' },
  { id: 3, name: 'Alimentação' },
  { id: 4, name: 'Saúde' },
  { id: 5, name: 'Transporte' },
  { id: 6, name: 'Lazer' },
  { id: 7, name: 'Aluguel' },
  { id: 8, name: 'Investimento' }
];

async function up({ queryInterface, transaction }) {
  const now = new Date();
  await queryInterface.bulkInsert(
    'categories',
    DEFAULT_CATEGORIES.map((category) => ({ ...category, createdAt: now, updatedAt: now })),
    { transaction, ignoreDuplicates: true }
  );
}

module.exports = {
  name: '0002-categorias-padrao',
  up,
  DEFAULT_CATEGORIES
};
