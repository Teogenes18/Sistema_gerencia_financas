const { Transaction, Category, Bank } = require('../models');
const { toCents, fromCents } = require('../money');
const { validateTransaction } = require('../../core/validation');
const { assertSession } = require('../session');
const { findOwnBank } = require('./bankController');

// Formato devolvido às telas: valor em reais (no banco fica em centavos).
function toPublicTransaction(record) {
  const { amountCents, ...rest } = record;
  return { ...rest, amount: fromCents(amountCents) };
}

const BANK_NOT_FOUND = { success: false, message: 'Banco não encontrado.' };

/**
 * Todas as funções recebem a sessão ({ userId, workspaceId }) do processo principal.
 * As consultas filtram sempre pelo workspace da sessão: ninguém lê nem altera
 * transações de outro workspace, nem vincula transações a bancos de outro workspace.
 */

async function addTransaction(session, tx) {
  assertSession(session);
  if (tx.categoryId == null) {
    return { success: false, message: 'Categoria é obrigatório' };
  }

  // O back-end é quem decide: a validação das telas é só conforto para quem digita.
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

  const bankId = tx.bankId === undefined || tx.bankId === '' ? null : tx.bankId;
  if (bankId !== null && !(await findOwnBank(session, bankId))) {
    return BANK_NOT_FOUND;
  }

  const payload = {
    workspaceId: session.workspaceId,
    userId: session.userId,
    transactionType: tx.transactionType,
    amountCents: toCents(tx.amount),
    occurredOn: tx.occurredOn,
    description: String(tx.description).trim(),
    categoryId: tx.categoryId,
    bankId,
    status: typeof tx.status === 'number' ? tx.status : 1
  };

  const created = await Transaction.create(payload);
  return { success: true, transaction: toPublicTransaction(created.get({ plain: true })) };
}

async function listTransactions(session) {
  assertSession(session);
  const results = await Transaction.findAll({
    where: { workspaceId: session.workspaceId },
    include: [
      {
        model: Category,
        as: 'category',
        attributes: ['id', 'name']
      },
      {
        model: Bank,
        as: 'bank',
        attributes: ['id', 'name', 'isActive']
      }
    ],
    order: [
      ['occurredOn', 'DESC'],
      // Desempate entre transações do mesmo dia: a lançada por último vem primeiro.
      // (Antes era pelo ID numérico; com UUID, o ID não indica ordem.)
      ['createdAt', 'DESC']
    ]
  });

  return results.map((record) => toPublicTransaction(record.get({ plain: true })));
}

async function deleteTransaction(session, id) {
  assertSession(session);
  const deleted = await Transaction.destroy({
    where: { id, workspaceId: session.workspaceId }
  });

  return { success: deleted > 0 };
}

async function updateTransactionStatus(session, id, newStatus) {
  assertSession(session);
  try {
    const [updated] = await Transaction.update(
      { status: newStatus },
      { where: { id, workspaceId: session.workspaceId } }
    );
    return { success: updated > 0 };
  } catch (error) {
    console.error('Erro ao atualizar status:', error);
    throw error;
  }
}

async function updateTransaction(session, id, updates) {
  assertSession(session);
  try {
    // Valida só os campos enviados. (Campos vazios continuam sendo ignorados abaixo.)
    const validation = validateTransaction(
      {
        ...(updates.amount !== undefined ? { amount: updates.amount } : {}),
        ...(updates.occurredOn ? { occurredOn: updates.occurredOn } : {}),
        ...(updates.description !== undefined && updates.description !== '' ? { description: updates.description } : {})
      },
      { partial: true }
    );
    if (!validation.valid) {
      return { success: false, message: validation.message, errors: validation.errors };
    }

    if (updates.bankId && !(await findOwnBank(session, updates.bankId))) {
      return BANK_NOT_FOUND;
    }

    const [updated] = await Transaction.update(
      {
        description: updates.description || undefined,
        amountCents: updates.amount !== undefined ? toCents(updates.amount) : undefined,
        occurredOn: updates.occurredOn || undefined,
        categoryId: updates.categoryId || undefined,
        bankId: updates.bankId || undefined
      },
      { where: { id, workspaceId: session.workspaceId } }
    );
    // Antes, a mensagem de sucesso voltava mesmo quando nada era alterado, e a tela a mostrava como erro.
    return updated > 0
      ? { success: true, message: 'Transação atualizada com sucesso.' }
      : { success: false, message: 'Transação não encontrada.' };
  } catch (error) {
    console.error('Erro ao atualizar transação:', error);
    throw error;
  }
}

module.exports = {
  addTransaction,
  listTransactions,
  deleteTransaction,
  updateTransactionStatus,
  updateTransaction
};
