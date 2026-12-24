import { CategoryRepository } from '../CategoryRepository';
import { withRules } from './webRules';

export class WebCategoryRepository extends CategoryRepository {
  async listCategories() {
    return withRules((rules, session) => rules.categories.listCategories(session));
  }

  async addCategory(category) {
    return withRules((rules, session) => rules.categories.addCategory(session, category), { write: true });
  }

  async renameCategory(id, name) {
    return withRules((rules, session) => rules.categories.renameCategory(session, id, { name }), { write: true });
  }

  async deleteCategory(id, replacementId) {
    return withRules((rules, session) => rules.categories.deleteCategory(session, id, { replacementId }), { write: true });
  }
}

export default WebCategoryRepository;
