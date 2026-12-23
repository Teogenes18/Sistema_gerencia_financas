import { TransactionRepository } from '../TransactionRepository';
import { apiClient } from '../../api';

export class ElectronTransactionRepository extends TransactionRepository {
  async listTransactions() {
    return apiClient.listTransactions();
  }

  async addTransaction(transaction) {
    return apiClient.addTransaction(transaction);
  }

  async updateTransaction(id, updates) {
    return apiClient.updateTransaction(id, updates);
  }

  async updateTransactionStatus(id, status) {
    return apiClient.updateTransactionStatus(id, status);
  }

  async deleteTransaction(id) {
    return apiClient.deleteTransaction(id);
  }

  async validateImportFile(transactions) {
    return apiClient.validateImportFile(transactions);
  }

  async checkImportDuplicates(transactions, bankId) {
    return apiClient.checkImportDuplicates(transactions, bankId);
  }

  async importTransactions(transactions, bankId, options) {
    return apiClient.importTransactions(transactions, bankId, options);
  }
}

export default ElectronTransactionRepository;
