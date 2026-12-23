import { createTransactionRepository } from '../platform/RepositoryFactory';

/**
 * Transações da pessoa conectada. Nenhum método recebe o usuário: quem decide
 * de quem são os dados é a sessão aberta no login.
 */
export class TransactionService {
  constructor(repository = createTransactionRepository()) {
    this.repository = repository;
  }

  async listTransactions() {
    return this.repository.listTransactions();
  }

  async addTransaction(transaction) {
    return this.repository.addTransaction(transaction);
  }

  async updateTransaction(id, updates) {
    return this.repository.updateTransaction(id, updates);
  }

  async updateTransactionStatus(id, status) {
    return this.repository.updateTransactionStatus(id, status);
  }

  async deleteTransaction(id) {
    return this.repository.deleteTransaction(id);
  }

  async validateImportFile(transactions) {
    return this.repository.validateImportFile(transactions);
  }

  async importTransactions(transactions, bankId) {
    return this.repository.importTransactions(transactions, bankId);
  }
}

export const transactionService = new TransactionService();
export default transactionService;
