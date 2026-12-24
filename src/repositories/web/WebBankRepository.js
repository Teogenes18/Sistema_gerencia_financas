import { BankRepository } from '../BankRepository';
import { withRules } from './webRules';

export class WebBankRepository extends BankRepository {
  async listBanks() {
    return withRules((rules, session) => rules.banks.listBanks(session));
  }

  async addBank(bank) {
    return withRules((rules, session) => rules.banks.addBank(session, bank), { write: true });
  }

  async setBankStatus(id) {
    return withRules((rules, session) => rules.banks.setBankStatus(session, id), { write: true });
  }

  async updateBank(id, changes) {
    return withRules((rules, session) => rules.banks.updateBank(session, id, changes), { write: true });
  }

  async deleteBank(id, options) {
    return withRules((rules, session) => rules.banks.deleteBank(session, id, options), { write: true });
  }
}

export default WebBankRepository;
