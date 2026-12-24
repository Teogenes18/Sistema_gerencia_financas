import { TransactionRepository } from '../TransactionRepository';
import { withRules } from './webRules';

/** As mesmas respostas que o processo principal do desktop dá (main.js). */
export class WebTransactionRepository extends TransactionRepository {
  async listTransactions() {
    return withRules((rules, session) => rules.transactions.listTransactions(session));
  }

  async addTransaction(transaction) {
    return withRules((rules, session) => rules.transactions.addTransaction(session, transaction), { write: true });
  }

  async updateTransaction(id, updates) {
    try {
      return await withRules((rules, session) => rules.transactions.updateTransaction(session, id, updates), { write: true });
    } catch (error) {
      console.error('Erro ao atualizar transação:', error);
      return { success: false, message: 'Erro ao atualizar transação.' };
    }
  }

  async updateTransactionStatus(id, status) {
    try {
      return await withRules((rules, session) => rules.transactions.updateTransactionStatus(session, id, status), { write: true });
    } catch (error) {
      console.error('Erro ao atualizar status:', error);
      return { success: false, message: 'Erro ao atualizar status.' };
    }
  }

  async deleteTransaction(id) {
    return withRules((rules, session) => rules.transactions.deleteTransaction(session, id), { write: true });
  }

  async validateImportFile(transactions) {
    return withRules((rules) => rules.imports.validateImportFile(transactions));
  }

  async checkImportDuplicates(transactions, bankId) {
    return withRules((rules, session) => rules.imports.checkImportDuplicates(session, transactions, bankId));
  }

  async importTransactions(transactions, bankId, options) {
    return withRules(
      (rules, session) => rules.imports.importTransactions(session, transactions, bankId, { importDuplicates: Boolean(options && options.importDuplicates) }),
      { write: true }
    );
  }
}

export default WebTransactionRepository;
