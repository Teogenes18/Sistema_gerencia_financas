export class BackupRepository {
  async createBackup() {
    throw new Error('createBackup must be implemented by a platform repository.');
  }

  async chooseBackupToRestore() {
    throw new Error('chooseBackupToRestore must be implemented by a platform repository.');
  }

  async restoreBackup(token) {
    throw new Error('restoreBackup must be implemented by a platform repository.');
  }
}

export default BackupRepository;
