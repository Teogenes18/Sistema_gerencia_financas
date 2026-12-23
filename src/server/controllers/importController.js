const { Transaction, Bank, Category } = require('../models');
const { toCents } = require('../money');
const { assertSession } = require('../session');
const { isValidDate } = require('../../core/validation');

/**
 * Aceita a categoria pelo UUID ou pelo número antigo (1 a 8 nas categorias padrão),
 * para que arquivos CSV feitos antes da troca para UUID continuem funcionando.
 */
async function findCategory(ref) {
  if (/^\d+$/.test(ref)) {
    return Category.findOne({ where: { legacyId: Number(ref) } });
  }
  return Category.findByPk(ref);
}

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

async function importTransactions(session, transactions, selectedBankId) {
  assertSession(session);
  if (!Array.isArray(transactions) || transactions.length === 0) {
    return { success: false, message: '❌ Nenhuma transação para importar.' };
  }

  const results = {
    imported: 0,
    failed: 0,
    errors: []
  };

  try {
    let bankId = selectedBankId;
    if (bankId) {
      // Só aceita bancos do próprio workspace.
      const bank = await Bank.findOne({ where: { id: bankId, workspaceId: session.workspaceId } });
      if (!bank) {
        return { success: false, message: '❌ Banco selecionado não encontrado.' };
      }
    }

    for (let i = 0; i < transactions.length; i++) {
      try {
        const tx = transactions[i];

        if (!tx.amount || !tx.description || !tx.transactionType || !tx.occurredOn || !tx.categoryId) {
          results.errors.push(`Linha ${i + 1}: Campos obrigatórios ausentes`);
          results.failed++;
          continue;
        }

        const tipo = String(tx.transactionType).toLowerCase().trim();
        let tipoValido = 'despesa';
        if (['receita', 'income', 'entrada', 'renda'].includes(tipo)) {
          tipoValido = 'receita';
        } else if (['despesa', 'expense', 'saída', 'gasto'].includes(tipo)) {
          tipoValido = 'despesa';
        } else {
          results.errors.push(`Linha ${i + 1}: Tipo de transação inválido (use "receita" ou "despesa")`);
          results.failed++;
          continue;
        }

        // Validar valor
        const amount = parseFloat(String(tx.amount).replace(',', '.'));
        if (isNaN(amount) || amount <= 0) {
          results.errors.push(`Linha ${i + 1}: Valor inválido`);
          results.failed++;
          continue;
        }

        // Formato AAAA-MM-DD e data que existe no calendário (recusa 2026-02-30).
        if (!isValidDate(tx.occurredOn)) {
          results.errors.push(`Linha ${i + 1}: Data em formato inválido (use YYYY-MM-DD)`);
          results.failed++;
          continue;
        }

        const categoryRef = String(tx.categoryId).trim();
        if (!categoryRef) {
          results.errors.push(`Linha ${i + 1}: Categoria inválida`);
          results.failed++;
          continue;
        }

        const category = await findCategory(categoryRef);
        if (!category) {
          results.errors.push(`Linha ${i + 1}: Categoria não encontrada`);
          results.failed++;
          continue;
        }

        const normalizedDescription = (tx.description || '').substring(0, 255).trim();
        if (!normalizedDescription) {
          results.errors.push(`Linha ${i + 1}: Descrição obrigatória`);
          results.failed++;
          continue;
        }

        await Transaction.create({
          transactionType: tipoValido,
          amountCents: toCents(amount),
          occurredOn: tx.occurredOn,
          description: normalizedDescription,
          categoryId: category.id,
          bankId: bankId || null,
          workspaceId: session.workspaceId,
          userId: session.userId,
          status: typeof tx.status === 'number' ? tx.status : 1
        });

        results.imported++;
      } catch (error) {
        results.errors.push(`Linha ${i + 1}: ${error.message}`);
        results.failed++;
      }
    }

    return {
      success: true,
      message: `✅ Importação concluída: ${results.imported} transações importadas, ${results.failed} falharam.`,
      results
    };
  } catch (error) {
    console.error('Erro ao importar transações:', error);
    return { success: false, message: '❌ Erro ao importar transações.' };
  }
}

module.exports = {
  importTransactions,
  validateImportFile
};