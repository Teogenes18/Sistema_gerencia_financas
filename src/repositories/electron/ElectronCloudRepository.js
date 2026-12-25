import { CloudRepository } from '../CloudRepository';
import { apiClient } from '../../api';

export class ElectronCloudRepository extends CloudRepository {
  async status() {
    return apiClient.cloudStatus();
  }

  async signUp(credentials) {
    return apiClient.cloudSignUp(credentials);
  }

  async signIn(credentials) {
    return apiClient.cloudSignIn(credentials);
  }

  async signOut() {
    return apiClient.cloudSignOut();
  }

  async syncNow() {
    return apiClient.cloudSyncNow();
  }

  async resendAll() {
    return apiClient.cloudResendAll();
  }

  async changePassword(passwords) {
    return apiClient.cloudChangePassword(passwords);
  }

  async deleteAccount(confirmation) {
    return apiClient.cloudDeleteAccount(confirmation);
  }
}

export default ElectronCloudRepository;
