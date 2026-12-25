export class CloudRepository {
  async status() {
    throw new Error('status must be implemented by a platform repository.');
  }

  async signUp(credentials) {
    throw new Error('signUp must be implemented by a platform repository.');
  }

  async signIn(credentials) {
    throw new Error('signIn must be implemented by a platform repository.');
  }

  async signOut() {
    throw new Error('signOut must be implemented by a platform repository.');
  }

  async syncNow() {
    throw new Error('syncNow must be implemented by a platform repository.');
  }

  async resendAll() {
    throw new Error('resendAll must be implemented by a platform repository.');
  }

  async changePassword(passwords) {
    throw new Error('changePassword must be implemented by a platform repository.');
  }

  async deleteAccount(confirmation) {
    throw new Error('deleteAccount must be implemented by a platform repository.');
  }
}

export default CloudRepository;
