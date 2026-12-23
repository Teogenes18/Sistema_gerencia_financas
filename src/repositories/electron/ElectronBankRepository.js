import { BankRepository } from '../BankRepository';
import { apiClient } from '../../api';

export class ElectronBankRepository extends BankRepository {
  async listBanks() {
    return apiClient.listBanks();
  }

  async addBank(bank) {
    return apiClient.addBank(bank);
  }

  async setBankStatus(id) {
    return apiClient.setBankStatus(id);
  }

  async updateBank(id, changes) {
    return apiClient.updateBank(id, changes);
  }

  async deleteBank(id, options) {
    return apiClient.deleteBank(id, options);
  }
}

export default ElectronBankRepository;
