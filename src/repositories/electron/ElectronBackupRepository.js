import { BackupRepository } from '../BackupRepository';
import { apiClient } from '../../api';

export class ElectronBackupRepository extends BackupRepository {
  async createBackup() {
    return apiClient.createBackup();
  }

  async chooseBackupToRestore() {
    return apiClient.chooseBackupToRestore();
  }

  async restoreBackup(token) {
    return apiClient.restoreBackup(token);
  }
}

export default ElectronBackupRepository;
