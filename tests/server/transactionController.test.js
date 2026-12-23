import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { setupDatabase, resetData, controllers, createBank, createUsers, txPayload } from '../helpers/db.js';

const { transactionController } = controllers;

const ANA = 'ana@exemplo.com';
const BRUNO = 'bruno@exemplo.com';

beforeAll(setupDatabase);
beforeEach(async () => {
  await resetData();
  await createUsers(ANA, BRUNO);
});

describe('addTransaction', () => {
  it('cria a transação e a devolve com ID', async () => {
    const result = await transactionController.addTransaction(txPayload());

    expect(result.success).toBe(true);
    expect(result.transaction).toMatchObject({
      id: expect.any(Number),
      transactionType: 'despesa',
      amount: 50,
      occurredOn: '2026-01-10',
      userEmail: ANA,
      status: 1
    });
  });

  it('usa status 1 (efetuada) quando não informado e aceita pendente (0)', async () => {
    const { status, ...semStatus } = txPayload();
    const padrao = await transactionController.addTransaction(semStatus);
    const pendente = await transactionController.addTransaction(txPayload({ status: 0 }));

    expect(padrao.transaction.status).toBe(1);
    expect(pendente.transaction.status).toBe(0);
  });

  it('rejeita transação sem categoria', async () => {
    const result = await transactionController.addTransaction(txPayload({ categoryId: null }));
    expect(result).toEqual({ success: false, message: 'Categoria é obrigatório' });
  });

  // BUG conhecido (auditoria): o back-end não valida tipo nem valor; só a tela valida.
  it.fails('rejeita tipo de transação inválido', async () => {
    const result = await transactionController.addTransaction(txPayload({ transactionType: 'xyz' }));
    expect(result.success).toBe(false);
  });

  it.fails('rejeita valor negativo ou zero', async () => {
    const result = await transactionController.addTransaction(txPayload({ amount: -10 }));
    expect(result.success).toBe(false);
  });
});

describe('listTransactions', () => {
  it('retorna somente as transações do usuário informado', async () => {
    await transactionController.addTransaction(txPayload({ description: 'da Ana' }));
    await transactionController.addTransaction(txPayload({ description: 'do Bruno', userEmail: BRUNO }));

    const list = await transactionController.listTransactions(ANA);
    expect(list.map((t) => t.description)).toEqual(['da Ana']);
  });

  it('ordena da data mais recente para a mais antiga', async () => {
    await transactionController.addTransaction(txPayload({ occurredOn: '2026-01-05', description: 'a' }));
    await transactionController.addTransaction(txPayload({ occurredOn: '2026-03-01', description: 'b' }));
    await transactionController.addTransaction(txPayload({ occurredOn: '2026-02-15', description: 'c' }));

    const list = await transactionController.listTransactions(ANA);
    expect(list.map((t) => t.occurredOn)).toEqual(['2026-03-01', '2026-02-15', '2026-01-05']);
  });

  it('inclui os dados da categoria e do banco', async () => {
    const bank = await createBank('Nubank');
    await transactionController.addTransaction(txPayload({ bankId: bank.id, categoryId: 3 }));

    const [tx] = await transactionController.listTransactions(ANA);
    expect(tx.category).toEqual({ id: 3, name: 'Alimentação' });
    expect(tx.bank).toMatchObject({ id: bank.id, name: 'Nubank', isActive: true });
  });

  it('devolve banco nulo para transação sem banco', async () => {
    await transactionController.addTransaction(txPayload({ bankId: null }));
    const [tx] = await transactionController.listTransactions(ANA);
    expect(tx.bank).toBeNull();
  });
});

describe('deleteTransaction', () => {
  it('exclui a transação do próprio usuário', async () => {
    const { transaction } = await transactionController.addTransaction(txPayload());

    const result = await transactionController.deleteTransaction({ id: transaction.id, userEmail: ANA });
    expect(result).toEqual({ success: true });
    expect(await transactionController.listTransactions(ANA)).toHaveLength(0);
  });

  it('não permite excluir transação de outro usuário', async () => {
    const { transaction } = await transactionController.addTransaction(txPayload());

    const result = await transactionController.deleteTransaction({ id: transaction.id, userEmail: BRUNO });
    expect(result).toEqual({ success: false });
    expect(await transactionController.listTransactions(ANA)).toHaveLength(1);
  });
});

describe('updateTransactionStatus', () => {
  it('altera o status da transação do próprio usuário', async () => {
    const { transaction } = await transactionController.addTransaction(txPayload({ status: 1 }));

    const result = await transactionController.updateTransactionStatus(transaction.id, ANA, 0);
    expect(result).toEqual({ success: true });
    expect((await transactionController.listTransactions(ANA))[0].status).toBe(0);
  });

  it('não altera transação de outro usuário', async () => {
    const { transaction } = await transactionController.addTransaction(txPayload({ status: 1 }));

    const result = await transactionController.updateTransactionStatus(transaction.id, BRUNO, 0);
    expect(result).toEqual({ success: false });
    expect((await transactionController.listTransactions(ANA))[0].status).toBe(1);
  });
});

describe('updateTransaction', () => {
  it('atualiza descrição, valor, data, categoria e banco', async () => {
    const bank = await createBank('Inter');
    const { transaction } = await transactionController.addTransaction(txPayload());

    const result = await transactionController.updateTransaction(transaction.id, ANA, {
      description: 'Feira',
      amount: 80.5,
      occurredOn: '2026-01-20',
      categoryId: 6,
      bankId: bank.id
    });
    expect(result.success).toBe(true);

    const [tx] = await transactionController.listTransactions(ANA);
    expect(tx).toMatchObject({
      description: 'Feira',
      amount: 80.5,
      occurredOn: '2026-01-20',
      categoryId: 6,
      bankId: bank.id
    });
  });

  it('mantém os campos que não foram enviados', async () => {
    const { transaction } = await transactionController.addTransaction(txPayload());
    await transactionController.updateTransaction(transaction.id, ANA, { description: 'Só a descrição' });

    const [tx] = await transactionController.listTransactions(ANA);
    expect(tx).toMatchObject({ description: 'Só a descrição', amount: 50, occurredOn: '2026-01-10' });
  });

  it('não altera transação de outro usuário', async () => {
    const { transaction } = await transactionController.addTransaction(txPayload());

    const result = await transactionController.updateTransaction(transaction.id, BRUNO, { description: 'invasão' });
    expect(result.success).toBe(false);
    expect((await transactionController.listTransactions(ANA))[0].description).toBe('Mercado');
  });

  // BUG conhecido (auditoria): `bankId || undefined` ignora o null, então não dá para desvincular o banco.
  it.fails('permite remover o banco da transação', async () => {
    const bank = await createBank('Inter');
    const { transaction } = await transactionController.addTransaction(txPayload({ bankId: bank.id }));

    await transactionController.updateTransaction(transaction.id, ANA, { bankId: null });
    const [tx] = await transactionController.listTransactions(ANA);
    expect(tx.bankId).toBeNull();
  });
});
