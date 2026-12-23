const { Bank } = require('../models');
const { toCents, fromCents } = require('../money');

// Formato devolvido às telas: saldo em reais.
function toPublicBank(bank) {
  return { id: bank.id, name: bank.name, balance: fromCents(bank.balanceCents), isActive: bank.isActive };
}

async function addBank(bank) {
  const { nome, saldo } = bank;

  if (!nome || nome.trim() === '') {
    return { success: false, message: 'O nome do banco é obrigatório.' };
  }

  const valorSaldo = parseFloat(saldo);
  if (Number.isNaN(valorSaldo)) {
    return { success: false, message: 'O saldo inicial deve ser um número válido.' };
  }

  await Bank.create({
    name: nome.trim(),
    balanceCents: toCents(valorSaldo),
    isActive: true
  });

  return { success: true, message: 'Banco cadastrado com sucesso.' };
}

async function listBanks() {
  const banks = await Bank.findAll({ attributes: ['id', 'name', 'balanceCents', 'isActive'], order: [['name', 'ASC']] });
  return banks.map((b) => toPublicBank(b.get({ plain: true })));
}

async function setBankStatus(id) {
  try {
    const bank = await Bank.findByPk(id);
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
  setBankStatus
};