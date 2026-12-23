export class CategoryRepository {
  async listCategories() {
    throw new Error('Método listCategories deve ser implementado pela plataforma específica.');
  }

  async addCategory(category) {
    throw new Error('addCategory must be implemented by a platform repository.');
  }

  async renameCategory(id, name) {
    throw new Error('renameCategory must be implemented by a platform repository.');
  }

  async deleteCategory(id, replacementId) {
    throw new Error('deleteCategory must be implemented by a platform repository.');
  }
}

export default CategoryRepository;
