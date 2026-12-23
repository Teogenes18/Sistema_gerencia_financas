export class TransactionRepository {
  async listTransactions() {
    throw new Error('listTransactions must be implemented by a platform repository.');
  }

  async addTransaction(transaction) {
    throw new Error('addTransaction must be implemented by a platform repository.');
  }

  async updateTransaction(id, updates) {
    throw new Error('updateTransaction must be implemented by a platform repository.');
  }

  async updateTransactionStatus(id, status) {
    throw new Error('updateTransactionStatus must be implemented by a platform repository.');
  }

  async deleteTransaction(id) {
    throw new Error('deleteTransaction must be implemented by a platform repository.');
  }

  async validateImportFile(transactions) {
    throw new Error('validateImportFile must be implemented by a platform repository.');
  }

  async checkImportDuplicates(transactions, bankId) {
    throw new Error('checkImportDuplicates must be implemented by a platform repository.');
  }

  async importTransactions(transactions, bankId, options) {
    throw new Error('importTransactions must be implemented by a platform repository.');
  }
}

export default TransactionRepository;
