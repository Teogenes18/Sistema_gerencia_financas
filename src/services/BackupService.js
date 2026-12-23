import { createBackupRepository } from '../platform/RepositoryFactory';

/**
 * Backup e restauração dos dados da pessoa conectada. As janelas de escolha de
 * arquivo são abertas pelo processo principal; as telas não lidam com caminhos.
 */
export class BackupService {
  constructor(repository = createBackupRepository()) {
    this.repository = repository;
  }

  /** Pergunta onde salvar e grava o arquivo. { canceled: true } se a pessoa desistir. */
  async createBackup() {
    return this.repository.createBackup();
  }

  /** Pergunta qual arquivo restaurar e o confere, sem alterar nada. Devolve o resumo e um token. */
  async chooseBackupToRestore() {
    return this.repository.chooseBackupToRestore();
  }

  /** Substitui os dados da conta pelos do backup escolhido (tudo ou nada). */
  async restoreBackup(token) {
    return this.repository.restoreBackup(token);
  }
}

export const backupService = new BackupService();
export default backupService;
