const { Bank } = require('../models');
const { toCents, fromCents } = require('../money');
const { assertSession } = require('../session');

// Formato devolvido às telas: saldo em reais.
function toPublicBank(bank) {
  return { id: bank.id, name: bank.name, balance: fromCents(bank.balanceCents), isActive: bank.isActive };
}

/** Banco do workspace da sessão, ou null se não existir ou for de outro workspace. */
async function findOwnBank(session, id) {
  if (id === null || id === undefined || id === '') return null;
  return Bank.findOne({ where: { id, workspaceId: session.workspaceId } });
}

async function addBank(session, bank) {
  assertSession(session);
  const { nome, saldo } = bank;

  if (!nome || nome.trim() === '') {
    return { success: false, message: 'O nome do banco é obrigatório.' };
  }

  const valorSaldo = parseFloat(saldo);
  if (Number.isNaN(valorSaldo)) {
    return { success: false, message: 'O saldo inicial deve ser um número válido.' };
  }

  await Bank.create({
    workspaceId: session.workspaceId,
    name: nome.trim(),
    balanceCents: toCents(valorSaldo),
    isActive: true
  });

  return { success: true, message: 'Banco cadastrado com sucesso.' };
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
  findOwnBank
};
