import { CloudRepository } from '../CloudRepository';
import { loadRuntime } from './webRules';

/** Na web, a conta já é da nuvem: sempre conectada enquanto a pessoa está no app. */
export class WebCloudRepository extends CloudRepository {
  async status() {
    return (await loadRuntime()).status();
  }

  async signUp() {
    return { success: false, message: 'Na versão web, a conta do app já é a conta da nuvem.' };
  }

  async signIn() {
    return { success: false, message: 'Na versão web, a conta do app já é a conta da nuvem.' };
  }

  async signOut() {
    return { success: false, message: 'Na versão web, use "Sair" na tela inicial.' };
  }

  async syncNow() {
    return (await loadRuntime()).syncNow();
  }

  async resendAll() {
    return (await loadRuntime()).syncNow({ resend: true });
  }

  async changePassword(passwords) {
    return (await loadRuntime()).changePassword(passwords);
  }

  async deleteAccount(confirmation) {
    return (await loadRuntime()).deleteAccount(confirmation);
  }
}

export default WebCloudRepository;
