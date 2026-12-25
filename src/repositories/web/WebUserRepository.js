import { UserRepository } from '../UserRepository';
import { loadRuntime } from './webRules';

/** Na web, a conta do app é a conta da nuvem (e-mail e senha). */
export class WebUserRepository extends UserRepository {
  async registerUser(user) {
    return (await loadRuntime()).registerUser(user);
  }

  async loginUser(credentials) {
    return (await loadRuntime()).loginUser(credentials);
  }

  async logoutUser() {
    return (await loadRuntime()).logoutUser();
  }

  async restoreSession() {
    return (await loadRuntime()).restoreSession();
  }

  async checkUserExists() {
    return (await loadRuntime()).checkUserExists();
  }
}

export default WebUserRepository;
