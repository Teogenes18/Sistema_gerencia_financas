import { createBankRepository } from '../platform/RepositoryFactory';

export class BankService {
  constructor(repository = createBankRepository()) {
    this.repository = repository;
  }

  async listBanks() {
    return this.repository.listBanks();
  }

  async addBank(bank) {
    return this.repository.addBank(bank);
  }

  async setBankStatus(id) {
    return this.repository.setBankStatus(id);
  }

  /** changes: { nome, saldo } (só os campos enviados mudam). */
  async updateBank(id, changes) {
    return this.repository.updateBank(id, changes);
  }

  /** Se houver transações no banco: options = { transactions: 'move', targetBankId } ou { transactions: 'unlink' }. */
  async deleteBank(id, options) {
    return this.repository.deleteBank(id, options);
  }
}

export const bankService = new BankService();
export default bankService;
