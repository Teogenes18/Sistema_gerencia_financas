const { sequelize } = require('../database');
const { Bank, Transaction } = require('../models');
const { toCents, fromCents } = require('../money');
const { assertSession } = require('../session');
const { sameName } = require('../../core/text');

const NOT_FOUND = { success: false, message: 'Banco não encontrado.' };

// Formato devolvido às telas: saldo em reais.
function toPublicBank(bank) {
  return { id: bank.id, name: bank.name, balance: fromCents(bank.balanceCents), isActive: bank.isActive };
}

/** Banco do workspace da sessão, ou null se não existir ou for de outro workspace. */
async function findOwnBank(session, id) {
  if (id === null || id === undefined || id === '') return null;
  return Bank.findOne({ where: { id, workspaceId: session.workspaceId } });
}

/** Confere o nome e se já existe outro banco do workspace com o mesmo nome (ignorando acentos e maiúsculas). */
async function checkName(session, rawName, exceptId) {
  const name = typeof rawName === 'string' ? rawName.trim().replace(/\s+/g, ' ') : '';
  if (!name) return { error: { success: false, message: 'O nome do banco é obrigatório.' } };
  const banks = await Bank.findAll({ where: { workspaceId: session.workspaceId }, attributes: ['id', 'name'], raw: true });
  const clash = banks.find((b) => b.id !== exceptId && sameName(b.name, name));
  if (clash) return { error: { success: false, message: `Já existe o banco "${clash.name}".` } };
  return { name };
}

function parseBalance(saldo) {
  const value = parseFloat(saldo);
  return Number.isNaN(value) ? null : value;
}

async function addBank(session, bank) {
  assertSession(session);
  const { nome, saldo } = bank || {};

  const checked = await checkName(session, nome);
  if (checked.error) return checked.error;

  const valorSaldo = parseBalance(saldo);
  if (valorSaldo === null) {
    return { success: false, message: 'O saldo inicial deve ser um número válido.' };
  }

  await Bank.create({
    workspaceId: session.workspaceId,
    name: checked.name,
    balanceCents: toCents(valorSaldo),
    isActive: true
  });

  return { success: true, message: 'Banco cadastrado com sucesso.' };
}

/** Edita o nome e/ou o saldo inicial (campos enviados, diferentes de undefined). */
async function updateBank(session, id, changes) {
  assertSession(session);
  const input = changes || {};
  const bank = await findOwnBank(session, id);
  if (!bank) return NOT_FOUND;
  if (input.nome === undefined && input.saldo === undefined) return { success: false, message: 'Nada para atualizar.' };

  if (input.nome !== undefined) {
    const checked = await checkName(session, input.nome, bank.id);
    if (checked.error) return checked.error;
    bank.name = checked.name;
  }
  if (input.saldo !== undefined) {
    const valorSaldo = parseBalance(input.saldo);
    if (valorSaldo === null) return { success: false, message: 'O saldo inicial deve ser um número válido.' };
    bank.balanceCents = toCents(valorSaldo);
  }
  await bank.save();
  return { success: true, message: 'Banco atualizado com sucesso.', bank: toPublicBank(bank.get({ plain: true })) };
}

/** Quantas transações do workspace estão no banco. */
async function countBankUsage(session, id) {
  return Transaction.count({ where: { bankId: id, workspaceId: session.workspaceId } });
}

/**
 * Exclui um banco. Se houver transações nele, é preciso dizer o que fazer com
 * elas: options.transactions = 'move' (para options.targetBankId) ou 'unlink'
 * (ficam sem banco). A troca e a exclusão acontecem juntas, numa transação do
 * banco de dados.
 */
async function deleteBank(session, id, options = {}) {
  assertSession(session);
  const bank = await findOwnBank(session, id);
  if (!bank) return NOT_FOUND;

  const inUse = await countBankUsage(session, bank.id);
  const action = options && options.transactions;
  let targetBankId = null;
  if (inUse > 0) {
    if (action !== 'move' && action !== 'unlink') {
      return {
        success: false,
        inUse,
        message: `O banco "${bank.name}" tem ${inUse} transação(ões). Escolha se elas vão para outro banco ou ficam sem banco.`
      };
    }
    if (action === 'move') {
      targetBankId = options.targetBankId;
      if (targetBankId === bank.id) return { success: false, message: 'Escolha um banco diferente do que será excluído.' };
      if (!(await findOwnBank(session, targetBankId))) return { success: false, message: 'Banco de destino não encontrado.' };
    }
  }

  await sequelize.transaction(async (transaction) => {
    if (inUse > 0) {
      await Transaction.update(
        { bankId: targetBankId },
        { where: { bankId: bank.id, workspaceId: session.workspaceId }, transaction }
      );
    }
    await bank.destroy({ transaction });
  });

  const what = !inUse ? '' : action === 'move' ? ` ${inUse} transação(ões) movida(s).` : ` ${inUse} transação(ões) ficaram sem banco.`;
  return { success: true, moved: inUse, message: `Banco excluído.${what}` };
}

async function listBanks(session) {
  assertSession(session);
  const banks = await Bank.findAll({
    where: { workspaceId: session.workspaceId },
    attributes: ['id', 'name', 'balanceCents', 'isActive'],
    order: [['name', 'ASC']]
  });
  return banks.map((b) => toPublicBank(b.get({ plain: true })));
}

async function setBankStatus(session, id) {
  assertSession(session);
  try {
    const bank = await findOwnBank(session, id);
    if (!bank) {
      return { success: false, message: 'Banco não encontrado.' };
    }

    bank.isActive = !bank.isActive;
    await bank.save();

    const statusMsg = bank.isActive ? 'ativado' : 'desativado';
    return { success: true, message: `Banco ${statusMsg} com sucesso.` };
  } catch (error) {
    console.error('Erro ao alterar status do banco:', error);
    return { success: false, message: 'Erro ao alterar status.' };
  }
}

module.exports = {
  addBank,
  listBanks,
  setBankStatus,
  updateBank,
  deleteBank,
  countBankUsage,
  findOwnBank
};
