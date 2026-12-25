export class UserRepository {
  async registerUser(user) {
    throw new Error('registerUser must be implemented by a platform repository.');
  }

  async loginUser(credentials) {
    throw new Error('loginUser must be implemented by a platform repository.');
  }

  async logoutUser() {
    throw new Error('logoutUser must be implemented by a platform repository.');
  }

  /** Volta com o login guardado neste aparelho, se houver. Só a web e o Android guardam. */
  async restoreSession() {
    return { success: false };
  }

  async checkUserExists() {
    throw new Error('checkUserExists must be implemented by a platform repository.');
  }
}

export default UserRepository;
