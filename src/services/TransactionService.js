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

  /** Posições das linhas que já existem (mesma data, valor, tipo, banco e descrição). */
  async checkImportDuplicates(transactions, bankId) {
    return this.repository.checkImportDuplicates(transactions, bankId);
  }

  /** Tudo ou nada. options.importDuplicates: grava também as que já existem. */
  async importTransactions(transactions, bankId, options) {
    return this.repository.importTransactions(transactions, bankId, options);
  }
}

export const transactionService = new TransactionService();
export default transactionService;
