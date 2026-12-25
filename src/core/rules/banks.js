const { sameName, contar } = require('../text');
const { toCents, fromCents } = require('../money');
const { newId } = require('../ids');
const { assertSession, byName } = require('./shared');

const NOT_FOUND = { success: false, message: 'Banco não encontrado.' };
// O mesmo limite da nuvem (supabase/migrations): um nome maior nunca sincronizaria.
const NAME_MAX_LENGTH = 255;

// Formato devolvido às telas: saldo em reais.
function toPublicBank(bank) {
  return { id: bank.id, name: bank.name, balance: fromCents(bank.balanceCents), isActive: bank.isActive };
}

function parseBalance(saldo) {
  const value = parseFloat(saldo);
  return Number.isNaN(value) ? null : value;
}

/** Regras dos bancos (contas). Cada workspace só vê e altera os próprios bancos. */
function createBankRules(store) {
  /** Banco do workspace da sessão, ou null se não existir ou for de outro workspace. */
  async function findOwnBank(session, id) {
    if (id === null || id === undefined || id === '') return null;
    return store.banks.find(session.workspaceId, id);
  }

  /** Confere o nome e se já existe outro banco do workspace com o mesmo nome (ignorando acentos e maiúsculas). */
  async function checkName(session, rawName, exceptId) {
    const name = typeof rawName === 'string' ? rawName.trim().replace(/\s+/g, ' ') : '';
    if (!name) return { error: { success: false, message: 'O nome do banco é obrigatório.' } };
    if (name.length > NAME_MAX_LENGTH) {
      return { error: { success: false, message: `O nome do banco deve ter no máximo ${NAME_MAX_LENGTH} caracteres.` } };
    }
    const banks = await store.banks.list(session.workspaceId);
    const clash = banks.find((b) => b.id !== exceptId && sameName(b.name, name));
    if (clash) return { error: { success: false, message: `Já existe o banco "${clash.name}".` } };
    return { name };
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

    await store.banks.insert({
      id: newId(),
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

    const update = {};
    if (input.nome !== undefined) {
      const checked = await checkName(session, input.nome, bank.id);
      if (checked.error) return checked.error;
      update.name = checked.name;
    }
    if (input.saldo !== undefined) {
      const valorSaldo = parseBalance(input.saldo);
      if (valorSaldo === null) return { success: false, message: 'O saldo inicial deve ser um número válido.' };
      update.balanceCents = toCents(valorSaldo);
    }
    const updated = await store.banks.update(session.workspaceId, bank.id, update);
    return { success: true, message: 'Banco atualizado com sucesso.', bank: toPublicBank(updated) };
  }

  /** Quantas transações do workspace estão no banco. */
  async function countBankUsage(session, id) {
    return store.transactions.count(session.workspaceId, { bankId: id });
  }

  /**
   * Exclui um banco. Se houver transações nele, é preciso dizer o que fazer com
   * elas: options.transactions = 'move' (para options.targetBankId) ou 'unlink'
   * (ficam sem banco). O armazenamento faz a troca e a exclusão juntas (tudo ou nada).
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
          message: `O banco "${bank.name}" tem ${contar(inUse, 'transação', 'transações')}. Escolha se elas vão para outro banco ou ficam sem banco.`
        };
      }
      if (action === 'move') {
        targetBankId = options.targetBankId;
        if (targetBankId === bank.id) return { success: false, message: 'Escolha um banco diferente do que será excluído.' };
        if (!(await findOwnBank(session, targetBankId))) return { success: false, message: 'Banco de destino não encontrado.' };
      }
    }

    await store.banks.remove(session.workspaceId, bank.id, inUse > 0 ? { transactionsTo: targetBankId } : {});

    const what = !inUse ? '' : action === 'move' ? ` ${contar(inUse, 'transação movida', 'transações movidas')}.` : ` ${contar(inUse, 'transação ficou', 'transações ficaram')} sem banco.`;
    return { success: true, moved: inUse, message: `Banco excluído.${what}` };
  }

  async function listBanks(session) {
    assertSession(session);
    const banks = await store.banks.list(session.workspaceId);
    return [...banks].sort(byName).map(toPublicBank);
  }

  async function setBankStatus(session, id) {
    assertSession(session);
    try {
      const bank = await findOwnBank(session, id);
      if (!bank) {
        return { success: false, message: 'Banco não encontrado.' };
      }

      const isActive = !bank.isActive;
      await store.banks.update(session.workspaceId, bank.id, { isActive });

      const statusMsg = isActive ? 'ativado' : 'desativado';
      return { success: true, message: `Banco ${statusMsg} com sucesso.` };
    } catch (error) {
      console.error('Erro ao alterar status do banco:', error);
      return { success: false, message: 'Erro ao alterar status.' };
    }
  }

  return { addBank, listBanks, setBankStatus, updateBank, deleteBank, countBankUsage, findOwnBank, NAME_MAX_LENGTH };
}

module.exports = { createBankRules, NAME_MAX_LENGTH };
