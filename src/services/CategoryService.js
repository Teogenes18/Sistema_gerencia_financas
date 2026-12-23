import { createCategoryRepository } from '../platform/RepositoryFactory';

export class CategoryService {
  constructor(repository = createCategoryRepository()) {
    this.repository = repository;
  }

  /** As 8 padrão (isDefault: true) e as próprias da pessoa conectada. */
  async listCategories() {
    return this.repository.listCategories();
  }

  async addCategory(category) {
    return this.repository.addCategory(category);
  }

  async renameCategory(id, name) {
    return this.repository.renameCategory(id, name);
  }

  /** Se houver transações na categoria, replacementId diz para qual categoria movê-las. */
  async deleteCategory(id, replacementId) {
    return this.repository.deleteCategory(id, replacementId);
  }
}

export const categoryService = new CategoryService();
export default categoryService;
