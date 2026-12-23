import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { setupDatabase, resetData, controllers, createBank, createUser, txPayload, models, CATEGORY } from '../helpers/db.js';

const { transactionController } = controllers;

let ana;
let bruno;

beforeAll(setupDatabase);
beforeEach(async () => {
  await resetData();
  ana = await createUser('ana@exemplo.com');
  bruno = await createUser('bruno@exemplo.com');
});

describe('addTransaction', () => {
  it('recusa categoria que não existe, com mensagem clara (antes: erro de chave estrangeira)', async () => {
    const result = await transactionController.addTransaction(ana, txPayload({ categoryId: '00000000-0000-4000-8000-000000000000' }));
    expect(result).toMatchObject({ success: false, message: 'Categoria não encontrada.' });
    expect(await transactionController.listTransactions(ana)).toHaveLength(0);
  });

  it('cria a transação no workspace da sessão, com o autor', async () => {
    const result = await transactionController.addTransaction(ana, txPayload());

    expect(result.success).toBe(true);
    expect(result.transaction).toMatchObject({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      transactionType: 'despesa',
      amount: 50,
      occurredOn: '2026-01-10',
      workspaceId: ana.workspaceId,
      userId: ana.userId,
      status: 1
    });
  });

  it('ignora qualquer usuário enviado junto com a transação', async () => {
    const result = await transactionController.addTransaction(ana, txPayload({ userEmail: 'bruno@exemplo.com' }));
    expect(result.transaction.workspaceId).toBe(ana.workspaceId);
    expect(await transactionController.listTransactions(bruno)).toHaveLength(0);
  });

  it('usa status 1 (efetuada) quando não informado e aceita pendente (0)', async () => {
    const { status, ...semStatus } = txPayload();
    const padrao = await transactionController.addTransaction(ana, semStatus);
    const pendente = await transactionController.addTransaction(ana, txPayload({ status: 0 }));

    expect(padrao.transaction.status).toBe(1);
    expect(pendente.transaction.status).toBe(0);
  });

  it('rejeita transação sem categoria', async () => {
    const result = await transactionController.addTransaction(ana, txPayload({ categoryId: null }));
    expect(result).toEqual({ success: false, message: 'Categoria é obrigatório' });
  });

  it('não permite usar o banco de outro usuário', async () => {
    const bancoDoBruno = await createBank(bruno, 'Itaú');
    const result = await transactionController.addTransaction(ana, txPayload({ bankId: bancoDoBruno.id }));

    expect(result).toEqual({ success: false, message: 'Banco não encontrado.' });
    expect(await transactionController.listTransactions(ana)).toHaveLength(0);
  });

  it('exige uma sessão', async () => {
    await expect(transactionController.addTransaction(null, txPayload())).rejects.toThrow(/Faça login/);
  });

  // Eram bugs conhecidos (it.fails) até o back-end passar a validar com o core (etapa 1.8).
  it('rejeita tipo de transação inválido', async () => {
    const result = await transactionController.addTransaction(ana, txPayload({ transactionType: 'xyz' }));
    expect(result).toMatchObject({ success: false, message: expect.stringMatching(/Tipo de transação inválido/) });
  });

  it.each([
    ['negativo', -10],
    ['zero', 0],
    ['não numérico', 'abc']
  ])('rejeita valor %s', async (_caso, amount) => {
    const result = await transactionController.addTransaction(ana, txPayload({ amount }));
    expect(result.success).toBe(false);
    expect(result.errors).toHaveProperty('amount');
  });

  it.each([
    ['inexistente', '2026-02-30'],
    ['no formato brasileiro', '10/01/2026']
  ])('rejeita data %s', async (_caso, occurredOn) => {
    const result = await transactionController.addTransaction(ana, txPayload({ occurredOn }));
    expect(result.success).toBe(false);
    expect(result.errors).toHaveProperty('occurredOn');
  });

  it('rejeita descrição vazia em vez de falhar no banco', async () => {
    const result = await transactionController.addTransaction(ana, txPayload({ description: '   ' }));
    expect(result).toMatchObject({ success: false, message: 'A descrição é obrigatória.' });
  });

  it('grava a descrição sem espaços nas pontas', async () => {
    const result = await transactionController.addTransaction(ana, txPayload({ description: '  Feira  ' }));
    expect(result.transaction.description).toBe('Feira');
  });

  it('nada é gravado quando a validação recusa', async () => {
    await transactionController.addTransaction(ana, txPayload({ amount: -1 }));
    expect(await transactionController.listTransactions(ana)).toHaveLength(0);
  });
});

describe('listTransactions', () => {
  it('retorna somente as transações do workspace da sessão', async () => {
    await transactionController.addTransaction(ana, txPayload({ description: 'da Ana' }));
    await transactionController.addTransaction(bruno, txPayload({ description: 'do Bruno' }));

    const list = await transactionController.listTransactions(ana);
    expect(list.map((t) => t.description)).toEqual(['da Ana']);
  });

  it('ordena da data mais recente para a mais antiga', async () => {
    await transactionController.addTransaction(ana, txPayload({ occurredOn: '2026-01-05', description: 'a' }));
    await transactionController.addTransaction(ana, txPayload({ occurredOn: '2026-03-01', description: 'b' }));
    await transactionController.addTransaction(ana, txPayload({ occurredOn: '2026-02-15', description: 'c' }));

    const list = await transactionController.listTransactions(ana);
    expect(list.map((t) => t.occurredOn)).toEqual(['2026-03-01', '2026-02-15', '2026-01-05']);
  });

  it('no mesmo dia, a transação lançada por último vem primeiro', async () => {
    await transactionController.addTransaction(ana, txPayload({ description: 'primeira' }));
    await new Promise((resolve) => setTimeout(resolve, 10));
    await transactionController.addTransaction(ana, txPayload({ description: 'segunda' }));

    const list = await transactionController.listTransactions(ana);
    expect(list.map((t) => t.description)).toEqual(['segunda', 'primeira']);
  });

  it('inclui os dados da categoria e do banco', async () => {
    const bank = await createBank(ana, 'Nubank');
    await transactionController.addTransaction(ana, txPayload({ bankId: bank.id, categoryId: CATEGORY[3] }));

    const [tx] = await transactionController.listTransactions(ana);
    expect(tx.category).toEqual({ id: CATEGORY[3], name: 'Alimentação' });
    expect(tx.bank).toMatchObject({ id: bank.id, name: 'Nubank', isActive: true });
  });

  it('devolve banco nulo para transação sem banco', async () => {
    await transactionController.addTransaction(ana, txPayload({ bankId: null }));
    const [tx] = await transactionController.listTransactions(ana);
    expect(tx.bank).toBeNull();
  });
});

describe('deleteTransaction', () => {
  it('exclui a transação do próprio workspace', async () => {
    const { transaction } = await transactionController.addTransaction(ana, txPayload());

    const result = await transactionController.deleteTransaction(ana, transaction.id);
    expect(result).toEqual({ success: true });
    expect(await transactionController.listTransactions(ana)).toHaveLength(0);
  });

  it('faz exclusão lógica: a linha fica no banco, marcada com a data da exclusão', async () => {
    const { transaction } = await transactionController.addTransaction(ana, txPayload());
    await transactionController.deleteTransaction(ana, transaction.id);

    const stored = await models.Transaction.findByPk(transaction.id, { paranoid: false });
    expect(stored).not.toBeNull();
    expect(stored.deletedAt).toBeInstanceOf(Date);
  });

  it('não permite excluir transação de outro usuário', async () => {
    const { transaction } = await transactionController.addTransaction(ana, txPayload());

    const result = await transactionController.deleteTransaction(bruno, transaction.id);
    expect(result).toEqual({ success: false });
    expect(await transactionController.listTransactions(ana)).toHaveLength(1);
  });
});

describe('updateTransactionStatus', () => {
  it('altera o status da transação do próprio workspace', async () => {
    const { transaction } = await transactionController.addTransaction(ana, txPayload({ status: 1 }));

    const result = await transactionController.updateTransactionStatus(ana, transaction.id, 0);
    expect(result).toEqual({ success: true });
    expect((await transactionController.listTransactions(ana))[0].status).toBe(0);
  });

  it('não altera transação de outro usuário', async () => {
    const { transaction } = await transactionController.addTransaction(ana, txPayload({ status: 1 }));

    const result = await transactionController.updateTransactionStatus(bruno, transaction.id, 0);
    expect(result).toEqual({ success: false });
    expect((await transactionController.listTransactions(ana))[0].status).toBe(1);
  });

  it.each([5, '1', null])('recusa o status inválido %s', async (status) => {
    const { transaction } = await transactionController.addTransaction(ana, txPayload({ status: 1 }));
    const result = await transactionController.updateTransactionStatus(ana, transaction.id, status);
    expect(result.success).toBe(false);
    expect((await transactionController.listTransactions(ana))[0].status).toBe(1);
  });
});

describe('updateTransaction', () => {
  it('atualiza descrição, valor, data, categoria e banco', async () => {
    const bank = await createBank(ana, 'Inter');
    const { transaction } = await transactionController.addTransaction(ana, txPayload());

    const result = await transactionController.updateTransaction(ana, transaction.id, {
      description: 'Feira',
      amount: 80.5,
      occurredOn: '2026-01-20',
      categoryId: CATEGORY[6],
      bankId: bank.id
    });
    expect(result.success).toBe(true);

    const [tx] = await transactionController.listTransactions(ana);
    expect(tx).toMatchObject({
      description: 'Feira',
      amount: 80.5,
      occurredOn: '2026-01-20',
      categoryId: CATEGORY[6],
      bankId: bank.id
    });
  });

  it('mantém os campos que não foram enviados', async () => {
    const { transaction } = await transactionController.addTransaction(ana, txPayload());
    await transactionController.updateTransaction(ana, transaction.id, { description: 'Só a descrição' });

    const [tx] = await transactionController.listTransactions(ana);
    expect(tx).toMatchObject({ description: 'Só a descrição', amount: 50, occurredOn: '2026-01-10' });
  });

  it.each([
    ['valor negativo', { amount: -5 }, 'amount'],
    ['data inexistente', { occurredOn: '2026-02-30' }, 'occurredOn'],
    ['descrição só com espaços', { description: '   ' }, 'description']
  ])('na edição, rejeita %s e não altera nada', async (_caso, updates, field) => {
    const { transaction } = await transactionController.addTransaction(ana, txPayload());

    const result = await transactionController.updateTransaction(ana, transaction.id, updates);
    expect(result.success).toBe(false);
    expect(result.errors).toHaveProperty(field);
    expect((await transactionController.listTransactions(ana))[0]).toMatchObject({ amount: 50, occurredOn: '2026-01-10', description: 'Mercado' });
  });

  it('não altera transação de outro usuário', async () => {
    const { transaction } = await transactionController.addTransaction(ana, txPayload());

    const result = await transactionController.updateTransaction(bruno, transaction.id, { description: 'invasão' });
    expect(result).toEqual({ success: false, message: 'Transação não encontrada.' });
    expect((await transactionController.listTransactions(ana))[0].description).toBe('Mercado');
  });

  it('não permite mover a transação para o banco de outro usuário', async () => {
    const bancoDoBruno = await createBank(bruno, 'Itaú');
    const { transaction } = await transactionController.addTransaction(ana, txPayload());

    const result = await transactionController.updateTransaction(ana, transaction.id, { bankId: bancoDoBruno.id });
    expect(result).toEqual({ success: false, message: 'Banco não encontrado.' });
    expect((await transactionController.listTransactions(ana))[0].bankId).toBeNull();
  });

  // Era um bug conhecido (it.fails): `bankId || undefined` transformava o null em "não mexer".
  it.each([
    ['null', null],
    ['texto vazio (como a tela envia "Nenhum")', '']
  ])('permite remover o banco da transação com %s', async (_caso, value) => {
    const bank = await createBank(ana, 'Inter');
    const { transaction } = await transactionController.addTransaction(ana, txPayload({ bankId: bank.id }));

    const result = await transactionController.updateTransaction(ana, transaction.id, { bankId: value });
    expect(result.success).toBe(true);
    const [tx] = await transactionController.listTransactions(ana);
    expect(tx.bankId).toBeNull();
  });

  it('remover o banco tira o valor do saldo daquele banco', async () => {
    const { bankBalance } = await import('../../src/core/balance.js');
    const bank = await createBank(ana, 'Inter', 100);
    const { transaction } = await transactionController.addTransaction(ana, txPayload({ bankId: bank.id, amount: 30 }));
    const before = await transactionController.listTransactions(ana);
    expect(bankBalance(bank, before)).toBe(70);

    await transactionController.updateTransaction(ana, transaction.id, { bankId: null });
    expect(bankBalance(bank, await transactionController.listTransactions(ana))).toBe(100);
  });

  it('muda o tipo da transação (despesa → receita)', async () => {
    const { transaction } = await transactionController.addTransaction(ana, txPayload({ transactionType: 'despesa' }));
    const result = await transactionController.updateTransaction(ana, transaction.id, { transactionType: 'receita' });
    expect(result.success).toBe(true);
    expect((await transactionController.listTransactions(ana))[0]).toMatchObject({ transactionType: 'receita', amount: 50 });
  });

  it('muda o status junto com os outros campos', async () => {
    const { transaction } = await transactionController.addTransaction(ana, txPayload({ status: 1 }));
    await transactionController.updateTransaction(ana, transaction.id, { status: 0, description: 'Agendada' });
    expect((await transactionController.listTransactions(ana))[0]).toMatchObject({ status: 0, description: 'Agendada' });
  });

  it.each([
    ['tipo inválido', { transactionType: 'transferência' }, 'transactionType'],
    ['status inválido', { status: 5 }, 'status'],
    ['descrição vazia', { description: '' }, 'description'],
    ['categoria vazia', { categoryId: '' }, 'categoryId']
  ])('recusa %s e não altera nada', async (_caso, updates, field) => {
    const { transaction } = await transactionController.addTransaction(ana, txPayload());
    const result = await transactionController.updateTransaction(ana, transaction.id, updates);
    expect(result.success).toBe(false);
    expect(result.errors).toHaveProperty(field);
    expect((await transactionController.listTransactions(ana))[0]).toMatchObject({ transactionType: 'despesa', status: 1, description: 'Mercado', categoryId: CATEGORY[3] });
  });

  it('recusa categoria que não existe, com mensagem clara (antes: erro de chave estrangeira)', async () => {
    const { transaction } = await transactionController.addTransaction(ana, txPayload());
    const result = await transactionController.updateTransaction(ana, transaction.id, { categoryId: '00000000-0000-4000-8000-000000000000' });
    expect(result).toMatchObject({ success: false, message: 'Categoria não encontrada.' });
  });

  it('sem nenhum campo, avisa que não há nada para atualizar', async () => {
    const { transaction } = await transactionController.addTransaction(ana, txPayload());
    expect(await transactionController.updateTransaction(ana, transaction.id, {})).toEqual({ success: false, message: 'Nada para atualizar.' });
  });

  it('ignora campos que as telas não podem alterar (workspace, autor, id)', async () => {
    const { transaction } = await transactionController.addTransaction(ana, txPayload());
    await transactionController.updateTransaction(ana, transaction.id, {
      description: 'Editada',
      workspaceId: bruno.workspaceId,
      userId: bruno.userId,
      id: '00000000-0000-4000-8000-000000000000'
    });
    const [tx] = await transactionController.listTransactions(ana);
    expect(tx).toMatchObject({ id: transaction.id, description: 'Editada', workspaceId: ana.workspaceId, userId: ana.userId });
    expect(await transactionController.listTransactions(bruno)).toHaveLength(0);
  });
});
