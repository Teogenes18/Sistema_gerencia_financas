import { CategoryRepository } from '../CategoryRepository';
import { apiClient } from '../../api';

export class ElectronCategoryRepository extends CategoryRepository {
  async listCategories() {
    return apiClient.listCategories();
  }
}

export default ElectronCategoryRepository;
