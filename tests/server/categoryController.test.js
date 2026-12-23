import { describe, it, expect, beforeAll } from 'vitest';
import { setupDatabase, controllers } from '../helpers/db.js';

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

  it('mantém os IDs fixos usados pela interface e pela importação', async () => {
    const categories = await controllers.categoryController.listCategories();
    const byName = Object.fromEntries(categories.map((c) => [c.name, c.id]));

    expect(byName).toMatchObject({ Salário: 1, Alimentação: 3, Investimento: 8 });
  });
});
