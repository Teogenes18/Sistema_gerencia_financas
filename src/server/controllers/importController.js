const { Op } = require('sequelize');
const { sequelize } = require('../database');
const { Transaction, Bank } = require('../models');
const { toCents, fromCents } = require('../money');
const { assertSession } = require('../session');
const { IMPORT_MAX_ROWS, normalizeImportRow, findDuplicates } = require('../../core/importing');
const { listCategories } = require('./categoryController');

async function validateImportFile(transactions) {
  if (!Array.isArray(transactions) || transactions.length === 0) {
    return { valid: false, message: 'Arquivo vazio ou inválido.' };
  }

  const required = ['amount', 'description', 'transactionType', 'occurredOn', 'categoryId'];
  const sample = transactions[0];

  for (const field of required) {
    if (!(field in sample) || !sample[field]) {
      return {
        valid: false,
        message: `Campo obrigatório ausente ou vazio: ${field}. Verifique o formato do arquivo.`
      };
    }
  }

  return { valid: true, message: 'Arquivo válido.', count: transactions.length };
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * Lê e confere as linhas, o banco escolhido e o que já existe no workspace.
 * Cada linha pode trazer `line` (o número da linha no arquivo) para as mensagens.
 *
 * @returns {{ error?: object, rows?: object[], positions?: number[], errors?: string[], duplicates?: number[] }}
 *   `positions[i]` é a posição, na lista recebida, da linha válida `rows[i]`;
 *   `duplicates` são índices em `rows`.
 */
async function prepareImport(session, transactions, selectedBankId) {
  if (!Array.isArray(transactions) || transactions.length === 0) {
    return { error: { success: false, message: '❌ Nenhuma transação para importar.' } };
  }
  if (transactions.length > IMPORT_MAX_ROWS) {
    return { error: { success: false, message: `❌ O arquivo tem mais de ${IMPORT_MAX_ROWS} linhas. Divida-o em partes menores.` } };
  }

  const bankId = selectedBankId || null;
  if (bankId) {
    // Só aceita bancos do próprio workspace.
    const bank = await Bank.findOne({ where: { id: bankId, workspaceId: session.workspaceId } });
    if (!bank) return { error: { success: false, message: '❌ Banco selecionado não encontrado.' } };
  }

  // Só as categorias padrão e as do próprio workspace (pelo nome, as próprias também valem).
  const categories = await listCategories(session);
  const rows = [];
  const positions = [];
  const errors = [];
  transactions.forEach((raw, index) => {
    const line = Number.isInteger(raw && raw.line) ? raw.line : index + 1;
    const { transaction, errors: rowErrors } = normalizeImportRow(raw, categories);
    const messages = Object.values(rowErrors);
    if (messages.length) errors.push(`Linha ${line}: ${messages.join(' ')}`);
    else {
      rows.push({ ...transaction, bankId });
      positions.push(index);
    }
  });

  let duplicates = [];
  if (rows.length) {
    const dates = rows.map((r) => r.occurredOn).sort();
    const existing = await Transaction.findAll({
      where: { workspaceId: session.workspaceId, occurredOn: { [Op.between]: [dates[0], dates[dates.length - 1]] } },
      attributes: ['occurredOn', 'amountCents', 'transactionType', 'bankId', 'description'],
      raw: true
    });
    duplicates = findDuplicates(
      rows,
      existing.map((tx) => ({ ...tx, amount: fromCents(tx.amountCents) }))
    );
  }

  return { rows, positions, errors, duplicates };
}

/**
 * Quais linhas já existem no workspace (mesma data, valor, tipo, banco e
 * descrição), para a tela avisar antes de importar.
 * @returns {{ success: boolean, duplicates: number[], invalid: number }} duplicates: posições na lista recebida
 */
async function checkImportDuplicates(session, transactions, selectedBankId) {
  assertSession(session);
  const { error, positions, errors, duplicates } = await prepareImport(session, transactions, selectedBankId);
  if (error) return { ...error, duplicates: [] };
  return { success: true, duplicates: duplicates.map((i) => positions[i]), invalid: errors.length };
}

/**
 * Importa as transações de um arquivo: tudo ou nada.
 *
 * - Se alguma linha tiver problema, nada é gravado e a resposta lista as linhas.
 * - Linhas que já existem no workspace são puladas (contadas em `duplicates`),
 *   a menos que options.importDuplicates seja true.
 * - As gravações acontecem numa única transação do banco de dados: se uma
 *   falhar, nenhuma fica gravada. Antes, uma falha no meio deixava metade do
 *   arquivo importado.
 */
async function importTransactions(session, transactions, selectedBankId, options = {}) {
  assertSession(session);
  const results = { imported: 0, duplicates: 0, failed: 0, errors: [] };

  try {
    const { error, rows, errors, duplicates } = await prepareImport(session, transactions, selectedBankId);
    if (error) return error;

    if (errors.length) {
      return {
        success: false,
        message: `❌ Nada foi importado: ${plural(errors.length, 'linha tem', 'linhas têm')} problema. Corrija e tente de novo.`,
        results: { ...results, failed: errors.length, errors }
      };
    }

    const skip = new Set(options.importDuplicates ? [] : duplicates);
    const toCreate = rows
      .filter((_, index) => !skip.has(index))
      .map((tx) => ({
        transactionType: tx.transactionType,
        amountCents: toCents(tx.amount),
        occurredOn: tx.occurredOn,
        description: tx.description,
        categoryId: tx.categoryId,
        bankId: tx.bankId,
        status: tx.status,
        workspaceId: session.workspaceId,
        userId: session.userId
      }));

    await sequelize.transaction(async (t) => {
      await Transaction.bulkCreate(toCreate, { transaction: t });
    });

    results.imported = toCreate.length;
    results.duplicates = skip.size;
    const skipped = skip.size ? `; ${plural(skip.size, 'já existia e foi ignorada', 'já existiam e foram ignoradas')}` : '';
    return {
      success: true,
      message: `✅ Importação concluída: ${plural(results.imported, 'transação importada', 'transações importadas')}${skipped}.`,
      results
    };
  } catch (error) {
    console.error('Erro ao importar transações:', error);
    return { success: false, message: '❌ Erro ao importar transações. Nada foi gravado.', results };
  }
}

module.exports = {
  importTransactions,
  checkImportDuplicates,
  validateImportFile
};
