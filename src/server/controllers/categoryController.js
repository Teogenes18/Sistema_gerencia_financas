const { Op } = require('sequelize');
const { sequelize } = require('../database');
const { Category, Transaction } = require('../models');
const { assertSession } = require('../session');
const { sameName } = require('../../core/text');

const NAME_MAX_LENGTH = 50;
const NOT_FOUND = { success: false, message: 'Categoria não encontrada.' };
const DEFAULT_LOCKED = { success: false, message: 'As categorias padrão não podem ser alteradas nem excluídas.' };

/** Categorias que a sessão enxerga: as 8 padrão (sem dono) e as do próprio workspace. */
const visibleTo = (session) => ({ [Op.or]: [{ workspaceId: null }, { workspaceId: session.workspaceId }] });

const toPublicCategory = (c) => ({ id: c.id, legacyId: c.legacyId ?? null, name: c.name, isDefault: c.workspaceId === null });

/**
 * Lista as categorias da sessão. legacyId (número antigo, 1 a 8 nas padrão) vai
 * junto para que a importação reconheça arquivos CSV com esses números.
 */
async function listCategories(session) {
  assertSession(session);
  const cats = await Category.findAll({
    where: visibleTo(session),
    attributes: ['id', 'legacyId', 'name', 'workspaceId'],
    order: [['name', 'ASC']],
    raw: true
  });
  return cats.map(toPublicCategory);
}

/** Categoria visível para a sessão (padrão ou do workspace), ou null. */
async function findAvailableCategory(session, id) {
  if (id === null || id === undefined || id === '') return null;
  return Category.findOne({ where: { id, ...visibleTo(session) } });
}

/** Confere o nome e se já existe outra categoria visível com o mesmo nome (ignorando acentos e maiúsculas). */
async function checkName(session, rawName, exceptId) {
  const name = String(rawName === null || rawName === undefined ? '' : rawName).trim().replace(/\s+/g, ' ');
  if (!name) return { error: { success: false, message: 'O nome da categoria é obrigatório.' } };
  if (name.length > NAME_MAX_LENGTH) {
    return { error: { success: false, message: `O nome da categoria deve ter no máximo ${NAME_MAX_LENGTH} caracteres.` } };
  }
  const existing = await Category.findAll({ where: visibleTo(session), attributes: ['id', 'name'], raw: true });
  const clash = existing.find((c) => c.id !== exceptId && sameName(c.name, name));
  if (clash) return { error: { success: false, message: `Já existe a categoria "${clash.name}".` } };
  return { name };
}

/** Categoria do próprio workspace (as padrão não podem ser alteradas). */
async function findOwnCategory(session, id) {
  const category = await findAvailableCategory(session, id);
  if (!category) return { error: NOT_FOUND };
  if (category.workspaceId === null) return { error: DEFAULT_LOCKED };
  return { category };
}

async function addCategory(session, input) {
  assertSession(session);
  const { error, name } = await checkName(session, input && input.name);
  if (error) return error;
  const created = await Category.create({ name, workspaceId: session.workspaceId });
  return { success: true, message: 'Categoria criada com sucesso.', category: toPublicCategory(created.get({ plain: true })) };
}

async function renameCategory(session, id, input) {
  assertSession(session);
  const { error, category } = await findOwnCategory(session, id);
  if (error) return error;
  const checked = await checkName(session, input && input.name, category.id);
  if (checked.error) return checked.error;
  category.name = checked.name;
  await category.save();
  return { success: true, message: 'Categoria renomeada com sucesso.', category: toPublicCategory(category.get({ plain: true })) };
}

/** Quantas transações do workspace usam a categoria. */
async function countCategoryUsage(session, id) {
  return Transaction.count({ where: { categoryId: id, workspaceId: session.workspaceId } });
}

/**
 * Exclui uma categoria própria. Se houver transações nela, é preciso dizer para
 * qual categoria movê-las (options.replacementId): a troca e a exclusão
 * acontecem juntas, numa transação do banco de dados.
 *
 * @returns {{ success: boolean, message: string, inUse?: number, moved?: number }}
 */
async function deleteCategory(session, id, options = {}) {
  assertSession(session);
  const { error, category } = await findOwnCategory(session, id);
  if (error) return error;

  const inUse = await countCategoryUsage(session, category.id);
  const replacementId = options && options.replacementId;
  if (inUse > 0) {
    if (!replacementId) {
      return {
        success: false,
        inUse,
        message: `A categoria "${category.name}" tem ${inUse} transação(ões). Escolha para qual categoria movê-las.`
      };
    }
    if (replacementId === category.id) return { success: false, message: 'Escolha uma categoria diferente da que será excluída.' };
    if (!(await findAvailableCategory(session, replacementId))) return { success: false, message: 'Categoria de destino não encontrada.' };
  }

  await sequelize.transaction(async (transaction) => {
    if (inUse > 0) {
      await Transaction.update(
        { categoryId: replacementId },
        { where: { categoryId: category.id, workspaceId: session.workspaceId }, transaction }
      );
    }
    await category.destroy({ transaction });
  });

  return {
    success: true,
    moved: inUse,
    message: inUse ? `Categoria excluída. ${inUse} transação(ões) movida(s).` : 'Categoria excluída.'
  };
}

module.exports = {
  listCategories,
  findAvailableCategory,
  addCategory,
  renameCategory,
  deleteCategory,
  countCategoryUsage,
  NAME_MAX_LENGTH
};
