import { CategoryRepository } from '../CategoryRepository';
import { apiClient } from '../../api';

export class ElectronCategoryRepository extends CategoryRepository {
  async listCategories() {
    return apiClient.listCategories();
  }

  async addCategory(category) {
    return apiClient.addCategory(category);
  }

  async renameCategory(id, name) {
    return apiClient.renameCategory(id, name);
  }

  async deleteCategory(id, replacementId) {
    return apiClient.deleteCategory(id, replacementId);
  }
}

export default ElectronCategoryRepository;
