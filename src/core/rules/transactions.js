const { toCents, fromCents } = require('../money');
const { validateTransaction } = require('../validation');
const { newId } = require('../ids');
const { assertSession, compareText, time } = require('./shared');

// Formato devolvido às telas: valor em reais (no armazenamento fica em centavos).
function toPublicTransaction(record) {
  const { amountCents, ...rest } = record;
  return { ...rest, amount: fromCents(amountCents) };
}

/** Mais recentes primeiro; no mesmo dia, a lançada por último vem primeiro. */
const newestFirst = (a, b) => compareText(b.occurredOn, a.occurredOn) || time(b.createdAt) - time(a.createdAt);

const BANK_NOT_FOUND = { success: false, message: 'Banco não encontrado.' };
const CATEGORY_NOT_FOUND = { success: false, message: 'Categoria não encontrada.', errors: { categoryId: 'Categoria não encontrada.' } };

// Campos que a edição pode alterar. workspaceId, userId e id nunca vêm das telas.
const EDITABLE = ['transactionType', 'amount', 'occurredOn', 'description', 'categoryId', 'bankId', 'status'];

/**
 * Regras das transações. Todas as funções recebem a sessão ({ userId, workspaceId }):
 * ninguém lê nem altera transações de outro workspace, nem vincula transações a
 * bancos de outro workspace.
 *
 * @param {object} deps findOwnBank e findAvailableCategory (das regras de bancos e categorias)
 */
function createTransactionRules(store, { findOwnBank, findAvailableCategory }) {
  // Só as categorias padrão e as do próprio workspace. Antes, uma categoria inexistente só
  // falhava na chave estrangeira do banco de dados, e a tela recebia um erro genérico.
  const categoryExists = async (session, id) => Boolean(await findAvailableCategory(session, id));

  async function addTransaction(session, tx) {
    assertSession(session);
    if (tx.categoryId == null) {
      return { success: false, message: 'Categoria é obrigatório' };
    }

    // Estas regras é que decidem: a validação das telas é só conforto para quem digita.
    const validation = validateTransaction({
      transactionType: tx.transactionType,
      amount: tx.amount,
      occurredOn: tx.occurredOn,
      description: tx.description,
      categoryId: tx.categoryId,
      ...(tx.status !== undefined ? { status: tx.status } : {})
    });
    if (!validation.valid) {
      return { success: false, message: validation.message, errors: validation.errors };
    }

    if (!(await categoryExists(session, tx.categoryId))) return CATEGORY_NOT_FOUND;

    const bankId = tx.bankId === undefined || tx.bankId === '' ? null : tx.bankId;
    if (bankId !== null && !(await findOwnBank(session, bankId))) {
      return BANK_NOT_FOUND;
    }

    const created = await store.transactions.insert({
      id: newId(),
      workspaceId: session.workspaceId,
      userId: session.userId,
      transactionType: tx.transactionType,
      amountCents: toCents(tx.amount),
      occurredOn: tx.occurredOn,
      description: String(tx.description).trim(),
      categoryId: tx.categoryId,
      bankId,
      status: typeof tx.status === 'number' ? tx.status : 1
    });
    return { success: true, transaction: toPublicTransaction(created) };
  }

  /** Transações do workspace com a categoria ({ id, name }) e o banco ({ id, name, isActive }) de cada uma. */
  async function listTransactions(session) {
    assertSession(session);
    const [rows, categories, banks] = await Promise.all([
      store.transactions.list(session.workspaceId),
      store.categories.listVisible(session.workspaceId),
      store.banks.list(session.workspaceId)
    ]);
    const categoryById = new Map(categories.map((c) => [c.id, { id: c.id, name: c.name }]));
    const bankById = new Map(banks.map((b) => [b.id, { id: b.id, name: b.name, isActive: b.isActive }]));

    return [...rows].sort(newestFirst).map((row) =>
      toPublicTransaction({
        ...row,
        category: categoryById.get(row.categoryId) || null,
        bank: bankById.get(row.bankId) || null
      })
    );
  }

  async function deleteTransaction(session, id) {
    assertSession(session);
    const deleted = await store.transactions.remove(session.workspaceId, id);
    return { success: deleted > 0 };
  }

  async function updateTransactionStatus(session, id, newStatus) {
    assertSession(session);
    const validation = validateTransaction({ status: newStatus }, { partial: true });
    if (!validation.valid) {
      return { success: false, message: validation.message, errors: validation.errors };
    }
    try {
      const updated = await store.transactions.update(session.workspaceId, id, { status: newStatus });
      return { success: updated > 0 };
    } catch (error) {
      console.error('Erro ao atualizar status:', error);
      throw error;
    }
  }

  /**
   * Edita uma transação. Cada campo enviado (diferente de undefined) é alterado;
   * os demais ficam como estão.
   *
   * - bankId null ou '' tira o banco da transação. Antes, `bankId || undefined`
   *   transformava o null em "não mexer", e não havia como desvincular o banco.
   * - Tipo e status também podem ser alterados.
   * - Campo obrigatório enviado vazio é recusado (antes era ignorado sem aviso).
   */
  async function updateTransaction(session, id, updates) {
    assertSession(session);
    const input = updates || {};
    const fields = EDITABLE.filter((field) => input[field] !== undefined);
    if (fields.length === 0) {
      return { success: false, message: 'Nada para atualizar.' };
    }

    const changes = Object.fromEntries(fields.map((field) => [field, input[field]]));
    if ('bankId' in changes && changes.bankId === '') changes.bankId = null;
    if ('description' in changes && typeof changes.description === 'string') changes.description = changes.description.trim();

    const { bankId, ...toValidate } = changes;
    const validation = validateTransaction(toValidate, { partial: true });
    if (!validation.valid) {
      return { success: false, message: validation.message, errors: validation.errors };
    }

    try {
      if ('categoryId' in changes && !(await categoryExists(session, changes.categoryId))) return CATEGORY_NOT_FOUND;
      if (changes.bankId && !(await findOwnBank(session, changes.bankId))) return BANK_NOT_FOUND;

      const { amount, ...rest } = changes;
      const updated = await store.transactions.update(session.workspaceId, id, {
        ...rest,
        ...(amount !== undefined ? { amountCents: toCents(amount) } : {})
      });
      // Antes, a mensagem de sucesso voltava mesmo quando nada era alterado, e a tela a mostrava como erro.
      return updated > 0
        ? { success: true, message: 'Transação atualizada com sucesso.' }
        : { success: false, message: 'Transação não encontrada.' };
    } catch (error) {
      console.error('Erro ao atualizar transação:', error);
      throw error;
    }
  }

  return { addTransaction, listTransactions, deleteTransaction, updateTransactionStatus, updateTransaction };
}

module.exports = { createTransactionRules };
