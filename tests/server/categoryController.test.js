import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { setupDatabase, resetData, controllers, models, createUser, createBank, txPayload, CATEGORY } from '../helpers/db.js';

const { categoryController, transactionController, importController } = controllers;

let ana;
let bruno;

beforeAll(setupDatabase);
beforeEach(async () => {
  await resetData();
  ana = await createUser('ana@exemplo.com');
  bruno = await createUser('bruno@exemplo.com');
});

const names = async (session) => (await categoryController.listCategories(session)).map((c) => c.name);
const add = async (session, name) => (await categoryController.addCategory(session, { name })).category;

describe('listCategories', () => {
  it('traz as 8 categorias padrão, em ordem alfabética', async () => {
    expect(await names(ana)).toEqual(['Alimentação', 'Aluguel', 'Conta', 'Investimento', 'Lazer', 'Salário', 'Saúde', 'Transporte']);
  });

  it('usa UUIDs fixos, iguais em todos os aparelhos, guarda o número antigo e marca as padrão', async () => {
    const byName = Object.fromEntries((await categoryController.listCategories(ana)).map((c) => [c.name, c]));
    expect(byName['Salário']).toEqual({ id: CATEGORY[1], legacyId: 1, name: 'Salário', isDefault: true });
    expect(byName['Alimentação']).toEqual({ id: CATEGORY[3], legacyId: 3, name: 'Alimentação', isDefault: true });
  });

  it('mostra as categorias próprias só para quem as criou', async () => {
    await add(ana, 'Pets');
    expect(await names(ana)).toContain('Pets');
    expect(await names(bruno)).not.toContain('Pets');
  });

  it('exige uma sessão', async () => {
    await expect(categoryController.listCategories(null)).rejects.toThrow();
  });
});

describe('addCategory', () => {
  it('cria a categoria no workspace da sessão', async () => {
    const result = await categoryController.addCategory(ana, { name: '  Pets  ' });
    expect(result).toMatchObject({ success: true, category: { name: 'Pets', isDefault: false, legacyId: null } });
  });

  it.each([
    ['vazio', ''],
    ['só espaços', '   '],
    ['ausente', undefined],
    ['longo demais', 'x'.repeat(51)]
  ])('recusa nome %s', async (_caso, name) => {
    expect((await categoryController.addCategory(ana, { name })).success).toBe(false);
  });

  it.each(['alimentacao', 'ALIMENTAÇÃO', ' Alimentação '])('recusa "%s", igual a uma padrão sem acento nem maiúsculas', async (name) => {
    const result = await categoryController.addCategory(ana, { name });
    expect(result).toEqual({ success: false, message: 'Já existe a categoria "Alimentação".' });
  });

  it('recusa nome repetido na mesma conta, mas outra pessoa pode usá-lo', async () => {
    await add(ana, 'Pets');
    expect((await categoryController.addCategory(ana, { name: 'pets' })).success).toBe(false);
    expect((await categoryController.addCategory(bruno, { name: 'Pets' })).success).toBe(true);
  });
});

describe('renameCategory', () => {
  it('renomeia a própria categoria', async () => {
    const pets = await add(ana, 'Pets');
    const result = await categoryController.renameCategory(ana, pets.id, { name: 'Animais' });
    expect(result).toMatchObject({ success: true, category: { id: pets.id, name: 'Animais' } });
    expect(await names(ana)).toContain('Animais');
  });

  it('aceita mudar só maiúsculas e acentos do próprio nome', async () => {
    const pets = await add(ana, 'pets');
    expect((await categoryController.renameCategory(ana, pets.id, { name: 'Pets' })).success).toBe(true);
  });

  it('não renomeia as categorias padrão', async () => {
    const result = await categoryController.renameCategory(ana, CATEGORY[3], { name: 'Comida' });
    expect(result).toEqual({ success: false, message: 'As categorias padrão não podem ser alteradas nem excluídas.' });
  });

  it('não renomeia categoria de outra pessoa', async () => {
    const pets = await add(bruno, 'Pets');
    expect(await categoryController.renameCategory(ana, pets.id, { name: 'Meu' })).toEqual({ success: false, message: 'Categoria não encontrada.' });
    expect(await names(bruno)).toContain('Pets');
  });

  it('recusa nome que já existe', async () => {
    const pets = await add(ana, 'Pets');
    expect((await categoryController.renameCategory(ana, pets.id, { name: 'Lazer' })).success).toBe(false);
  });
});

describe('deleteCategory', () => {
  it('exclui categoria sem transações', async () => {
    const pets = await add(ana, 'Pets');
    expect(await categoryController.deleteCategory(ana, pets.id)).toEqual({ success: true, moved: 0, message: 'Categoria excluída.' });
    expect(await names(ana)).not.toContain('Pets');
  });

  it('com transações, pede a categoria de destino e não exclui nada', async () => {
    const pets = await add(ana, 'Pets');
    await transactionController.addTransaction(ana, txPayload({ categoryId: pets.id }));
    const result = await categoryController.deleteCategory(ana, pets.id);
    expect(result).toMatchObject({ success: false, inUse: 1 });
    expect(await names(ana)).toContain('Pets');
  });

  it('move as transações para a categoria escolhida e exclui', async () => {
    const pets = await add(ana, 'Pets');
    await transactionController.addTransaction(ana, txPayload({ categoryId: pets.id, description: 'Ração' }));
    await transactionController.addTransaction(ana, txPayload({ categoryId: pets.id, description: 'Veterinário' }));

    const result = await categoryController.deleteCategory(ana, pets.id, { replacementId: CATEGORY[4] });
    expect(result).toMatchObject({ success: true, moved: 2 });
    const list = await transactionController.listTransactions(ana);
    expect(list.map((t) => t.category.name)).toEqual(['Saúde', 'Saúde']);
  });

  it('pode mover para outra categoria própria', async () => {
    const pets = await add(ana, 'Pets');
    const animais = await add(ana, 'Animais');
    await transactionController.addTransaction(ana, txPayload({ categoryId: pets.id }));
    expect((await categoryController.deleteCategory(ana, pets.id, { replacementId: animais.id })).success).toBe(true);
    expect((await transactionController.listTransactions(ana))[0].category.name).toBe('Animais');
  });

  it.each([
    ['a própria categoria', (pets) => pets.id],
    ['uma que não existe', () => '00000000-0000-4000-8000-000000000000']
  ])('recusa mover para %s', async (_caso, target) => {
    const pets = await add(ana, 'Pets');
    await transactionController.addTransaction(ana, txPayload({ categoryId: pets.id }));
    expect((await categoryController.deleteCategory(ana, pets.id, { replacementId: target(pets) })).success).toBe(false);
    expect(await names(ana)).toContain('Pets');
  });

  it('recusa mover para a categoria de outra pessoa', async () => {
    const pets = await add(ana, 'Pets');
    const doBruno = await add(bruno, 'Viagem');
    await transactionController.addTransaction(ana, txPayload({ categoryId: pets.id }));
    expect((await categoryController.deleteCategory(ana, pets.id, { replacementId: doBruno.id })).success).toBe(false);
  });

  it('não exclui as categorias padrão nem as de outra pessoa', async () => {
    expect((await categoryController.deleteCategory(ana, CATEGORY[3])).success).toBe(false);
    const doBruno = await add(bruno, 'Viagem');
    expect((await categoryController.deleteCategory(ana, doBruno.id)).success).toBe(false);
    expect(await names(bruno)).toContain('Viagem');
  });

  it('se a troca falhar no meio, nada muda (tudo ou nada)', async () => {
    const { Transaction } = models;
    const pets = await add(ana, 'Pets');
    await transactionController.addTransaction(ana, txPayload({ categoryId: pets.id }));
    let used;
    const original = Transaction.update.bind(Transaction);
    Transaction.update = async (values, options) => {
      used = options.transaction;
      await original(values, options);
      throw new Error('falha simulada');
    };
    try {
      await expect(categoryController.deleteCategory(ana, pets.id, { replacementId: CATEGORY[4] })).rejects.toThrow('falha simulada');
    } finally {
      Transaction.update = original;
    }
    expect(used && used.finished).toBe('rollback');
    expect(await names(ana)).toContain('Pets');
    expect((await transactionController.listTransactions(ana))[0].category.name).toBe('Pets');
  });
});

describe('categorias próprias nas transações e na importação', () => {
  it('lança transação na categoria própria', async () => {
    const pets = await add(ana, 'Pets');
    const result = await transactionController.addTransaction(ana, txPayload({ categoryId: pets.id }));
    expect(result.success).toBe(true);
    expect((await transactionController.listTransactions(ana))[0].category.name).toBe('Pets');
  });

  it('não deixa usar a categoria de outra pessoa, nem sabendo o ID', async () => {
    const doBruno = await add(bruno, 'Viagem');
    expect(await transactionController.addTransaction(ana, txPayload({ categoryId: doBruno.id }))).toMatchObject({
      success: false,
      message: 'Categoria não encontrada.'
    });
    const { transaction } = await transactionController.addTransaction(ana, txPayload());
    expect((await transactionController.updateTransaction(ana, transaction.id, { categoryId: doBruno.id })).success).toBe(false);
  });

  it('a importação reconhece a categoria própria pelo nome, e não a de outra pessoa', async () => {
    await add(ana, 'Pets');
    await add(bruno, 'Viagem');
    const row = (categoryId) => ({ amount: '10,00', transactionType: 'despesa', occurredOn: '01/02/2026', description: 'x', categoryId });
    expect((await importController.importTransactions(ana, [row('pets')])).success).toBe(true);
    const outra = await importController.importTransactions(ana, [row('Viagem')]);
    expect(outra.success).toBe(false);
    expect(outra.results.errors[0]).toMatch(/Categoria não encontrada/);
  });

  it('transações movidas continuam no saldo do banco', async () => {
    const { bankBalance } = await import('../../src/core/balance.js');
    const bank = await createBank(ana, 'Nubank', 100);
    const pets = await add(ana, 'Pets');
    await transactionController.addTransaction(ana, txPayload({ categoryId: pets.id, bankId: bank.id, amount: 30 }));
    await categoryController.deleteCategory(ana, pets.id, { replacementId: CATEGORY[4] });
    expect(bankBalance(bank, await transactionController.listTransactions(ana))).toBe(70);
  });
});
