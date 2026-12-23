const { Category } = require('../models');

/**
 * Lista as categorias. legacyId (número antigo, 1 a 8 nas padrão) vai junto para
 * que a tela de importação reconheça arquivos CSV com esses números.
 */
async function listCategories() {
  const cats = await Category.findAll({ attributes: ['id', 'legacyId', 'name'], order: [['name', 'ASC']] });
  return cats.map((c) => c.get({ plain: true }));
}

module.exports = {
  listCategories
};
