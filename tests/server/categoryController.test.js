import { describe, it, expect, beforeAll } from 'vitest';
import { setupDatabase, controllers, CATEGORY } from '../helpers/db.js';

beforeAll(setupDatabase);

describe('listCategories', () => {
  it('cria as 8 categorias padrão na inicialização, em ordem alfabética', async () => {
    const categories = await controllers.categoryController.listCategories();

    expect(categories.map((c) => c.name)).toEqual([
      'Alimentação',
      'Aluguel',
      'Conta',
      'Investimento',
      'Lazer',
      'Salário',
      'Saúde',
      'Transporte'
    ]);
  });

  it('usa UUIDs fixos, iguais em todos os aparelhos, e guarda o número antigo', async () => {
    const categories = await controllers.categoryController.listCategories();
    const byName = Object.fromEntries(categories.map((c) => [c.name, c]));

    expect(byName['Salário']).toEqual({ id: CATEGORY[1], legacyId: 1, name: 'Salário' });
    expect(byName['Alimentação']).toEqual({ id: CATEGORY[3], legacyId: 3, name: 'Alimentação' });
    expect(byName['Investimento']).toEqual({ id: CATEGORY[8], legacyId: 8, name: 'Investimento' });
  });
});
