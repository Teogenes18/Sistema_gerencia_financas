import { createCloudRepository } from '../platform/RepositoryFactory';

/**
 * Sincronização com a nuvem da pessoa conectada. O login da nuvem e as chamadas à
 * nuvem ficam no processo principal; as telas só mandam o que a pessoa digita e
 * recebem a situação e as mensagens.
 */
export class CloudService {
  constructor(repository = createCloudRepository()) {
    this.repository = repository;
  }

  /** { available, connected, email, syncing, lastSyncAt, lastError, pending, failed } */
  async status() {
    return this.repository.status();
  }

  /** Cria a conta da nuvem e envia os dados deste computador. */
  async signUp(email, senha) {
    return this.repository.signUp({ email, senha });
  }

  /** Entra numa conta da nuvem que já existe (de outro computador, por exemplo). */
  async signIn(email, senha) {
    return this.repository.signIn({ email, senha });
  }

  /** Desconecta da nuvem; os dados continuam no computador. */
  async signOut() {
    return this.repository.signOut();
  }

  async syncNow() {
    return this.repository.syncNow();
  }

  /** Manda de novo todos os dados deste computador para a nuvem. */
  async resendAll() {
    return this.repository.resendAll();
  }

  async changePassword(atual, nova) {
    return this.repository.changePassword({ atual, nova });
  }

  /** Exclui a conta da nuvem e os dados dela (pede a senha da nuvem para confirmar). */
  async deleteAccount(senha) {
    return this.repository.deleteAccount({ senha });
  }
}

export const cloudService = new CloudService();
export default cloudService;
