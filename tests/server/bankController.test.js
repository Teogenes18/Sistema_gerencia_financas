import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { setupDatabase, resetData, controllers, models, createBank, createUser, txPayload } from '../helpers/db.js';

const { bankController } = controllers;

let ana;
let bruno;

beforeAll(setupDatabase);
beforeEach(async () => {
  await resetData();
  ana = await createUser('ana@exemplo.com');
  bruno = await createUser('bruno@exemplo.com');
});

describe('addBank', () => {
  it('cadastra um banco ativo, removendo espaços do nome', async () => {
    const result = await bankController.addBank(ana, { nome: '  Nubank  ', saldo: 150.75 });
    expect(result.success).toBe(true);

    const [bank] = await bankController.listBanks(ana);
    expect(bank).toMatchObject({ name: 'Nubank', balance: 150.75, isActive: true });
  });

  it('aceita saldo inicial zero e saldo enviado como texto', async () => {
    expect((await bankController.addBank(ana, { nome: 'Carteira', saldo: 0 })).success).toBe(true);
    expect((await bankController.addBank(ana, { nome: 'Poupança', saldo: '200.5' })).success).toBe(true);

    const banks = await bankController.listBanks(ana);
    expect(banks.find((b) => b.name === 'Poupança').balance).toBe(200.5);
  });

  it('rejeita nome com mais de 255 caracteres (o limite da nuvem), ao cadastrar e ao renomear', async () => {
    const message = 'O nome do banco deve ter no máximo 255 caracteres.';
    expect(await bankController.addBank(ana, { nome: 'x'.repeat(256), saldo: 0 })).toEqual({ success: false, message });
    expect((await bankController.addBank(ana, { nome: 'x'.repeat(255), saldo: 0 })).success).toBe(true);
    const [bank] = await bankController.listBanks(ana);
    expect(await bankController.updateBank(ana, bank.id, { nome: 'y'.repeat(256) })).toEqual({ success: false, message });
  });

  it.each([
    ['vazio', ''],
    ['só com espaços', '   '],
    ['ausente', undefined]
  ])('rejeita nome %s', async (_caso, nome) => {
    const result = await bankController.addBank(ana, { nome, saldo: 10 });
    expect(result).toEqual({ success: false, message: 'O nome do banco é obrigatório.' });
  });

  it('rejeita saldo que não é número', async () => {
    const result = await bankController.addBank(ana, { nome: 'Itaú', saldo: 'abc' });
    expect(result.success).toBe(false);
    expect(await bankController.listBanks(ana)).toHaveLength(0);
  });

  it('exige uma sessão', async () => {
    await expect(bankController.addBank(null, { nome: 'Itaú', saldo: 1 })).rejects.toThrow(/Faça login/);
  });
});

describe('listBanks', () => {
  it('lista em ordem alfabética apenas os campos públicos', async () => {
    await createBank(ana, 'Santander');
    await createBank(ana, 'Caixa');
    await createBank(ana, 'Inter');

    const banks = await bankController.listBanks(ana);
    expect(banks.map((b) => b.name)).toEqual(['Caixa', 'Inter', 'Santander']);
    expect(Object.keys(banks[0]).sort()).toEqual(['balance', 'id', 'isActive', 'name']);
  });

  it('lista somente os bancos do próprio usuário', async () => {
    await createBank(ana, 'Nubank da Ana');
    await createBank(bruno, 'Itaú do Bruno');

    expect((await bankController.listBanks(ana)).map((b) => b.name)).toEqual(['Nubank da Ana']);
    expect((await bankController.listBanks(bruno)).map((b) => b.name)).toEqual(['Itaú do Bruno']);
  });
});

describe('setBankStatus', () => {
  it('alterna entre ativo e inativo', async () => {
    const bank = await createBank(ana, 'Nubank');

    const off = await bankController.setBankStatus(ana, bank.id);
    expect(off).toEqual({ success: true, message: 'Banco desativado com sucesso.' });
    expect((await bankController.listBanks(ana))[0].isActive).toBe(false);

    const on = await bankController.setBankStatus(ana, bank.id);
    expect(on.message).toBe('Banco ativado com sucesso.');
    expect((await bankController.listBanks(ana))[0].isActive).toBe(true);
  });

  it('informa quando o banco não existe', async () => {
    const result = await bankController.setBankStatus(ana, 9999);
    expect(result).toEqual({ success: false, message: 'Banco não encontrado.' });
  });

  it('não permite alterar o banco de outro usuário', async () => {
    const bank = await createBank(ana, 'Nubank');

    const result = await bankController.setBankStatus(bruno, bank.id);
    expect(result).toEqual({ success: false, message: 'Banco não encontrado.' });
    expect((await bankController.listBanks(ana))[0].isActive).toBe(true);
  });
});

describe('nomes repetidos', () => {
  it('recusa outro banco com o mesmo nome na mesma conta, sem diferenciar acentos e maiúsculas', async () => {
    await createBank(ana, 'Itaú');
    const result = await bankController.addBank(ana, { nome: 'itau', saldo: 0 });
    expect(result).toEqual({ success: false, message: 'Já existe o banco "Itaú".' });
  });

  it('outra pessoa pode ter um banco com o mesmo nome', async () => {
    await createBank(ana, 'Nubank');
    expect((await bankController.addBank(bruno, { nome: 'Nubank', saldo: 0 })).success).toBe(true);
  });
});

describe('updateBank', () => {
  it('muda o nome e o saldo inicial', async () => {
    const bank = await createBank(ana, 'Nubank', 100);
    const result = await bankController.updateBank(ana, bank.id, { nome: ' Nu Pagamentos ', saldo: '250.5' });
    expect(result).toMatchObject({ success: true, bank: { id: bank.id, name: 'Nu Pagamentos', balance: 250.5, isActive: true } });
  });

  it('muda só o que foi enviado', async () => {
    const bank = await createBank(ana, 'Nubank', 100);
    await bankController.updateBank(ana, bank.id, { saldo: 0 });
    expect((await bankController.listBanks(ana))[0]).toMatchObject({ name: 'Nubank', balance: 0 });
  });

  it.each([
    ['nome vazio', { nome: '  ' }],
    ['saldo inválido', { saldo: 'abc' }],
    ['nada para atualizar', {}]
  ])('recusa %s e não altera nada', async (_caso, changes) => {
    const bank = await createBank(ana, 'Nubank', 100);
    expect((await bankController.updateBank(ana, bank.id, changes)).success).toBe(false);
    expect((await bankController.listBanks(ana))[0]).toMatchObject({ name: 'Nubank', balance: 100 });
  });

  it('recusa nome de outro banco da conta, mas aceita mudar só as maiúsculas do próprio', async () => {
    await createBank(ana, 'Itaú');
    const nubank = await createBank(ana, 'Nubank');
    expect((await bankController.updateBank(ana, nubank.id, { nome: 'ITAU' })).success).toBe(false);
    expect((await bankController.updateBank(ana, nubank.id, { nome: 'NUBANK' })).success).toBe(true);
  });

  it('não altera o banco de outra pessoa', async () => {
    const bank = await createBank(bruno, 'Itaú', 10);
    expect(await bankController.updateBank(ana, bank.id, { nome: 'Meu' })).toEqual({ success: false, message: 'Banco não encontrado.' });
    expect((await bankController.listBanks(bruno))[0].name).toBe('Itaú');
  });
});

describe('deleteBank', () => {
  const { transactionController } = controllers;

  it('exclui banco sem transações', async () => {
    const bank = await createBank(ana, 'Nubank');
    expect(await bankController.deleteBank(ana, bank.id)).toEqual({ success: true, moved: 0, message: 'Banco excluído.' });
    expect(await bankController.listBanks(ana)).toEqual([]);
  });

  it('com transações, pergunta o que fazer e não exclui nada', async () => {
    const bank = await createBank(ana, 'Nubank');
    await transactionController.addTransaction(ana, txPayload({ bankId: bank.id }));
    expect(await bankController.deleteBank(ana, bank.id)).toMatchObject({ success: false, inUse: 1 });
    expect(await bankController.listBanks(ana)).toHaveLength(1);
  });

  it('move as transações para outro banco', async () => {
    const nubank = await createBank(ana, 'Nubank');
    const itau = await createBank(ana, 'Itaú');
    await transactionController.addTransaction(ana, txPayload({ bankId: nubank.id }));
    const result = await bankController.deleteBank(ana, nubank.id, { transactions: 'move', targetBankId: itau.id });
    expect(result).toMatchObject({ success: true, moved: 1, message: 'Banco excluído. 1 transação(ões) movida(s).' });
    expect((await transactionController.listTransactions(ana))[0].bankId).toBe(itau.id);
  });

  it('ou deixa as transações sem banco', async () => {
    const nubank = await createBank(ana, 'Nubank');
    await transactionController.addTransaction(ana, txPayload({ bankId: nubank.id }));
    expect((await bankController.deleteBank(ana, nubank.id, { transactions: 'unlink' })).success).toBe(true);
    expect((await transactionController.listTransactions(ana))[0].bankId).toBeNull();
  });

  it.each([
    ['o próprio banco', (b) => b.id],
    ['um que não existe', () => '00000000-0000-4000-8000-000000000000']
  ])('recusa mover para %s', async (_caso, target) => {
    const nubank = await createBank(ana, 'Nubank');
    await transactionController.addTransaction(ana, txPayload({ bankId: nubank.id }));
    expect((await bankController.deleteBank(ana, nubank.id, { transactions: 'move', targetBankId: target(nubank) })).success).toBe(false);
    expect(await bankController.listBanks(ana)).toHaveLength(1);
  });

  it('recusa mover para o banco de outra pessoa', async () => {
    const nubank = await createBank(ana, 'Nubank');
    const doBruno = await createBank(bruno, 'Itaú');
    await transactionController.addTransaction(ana, txPayload({ bankId: nubank.id }));
    expect((await bankController.deleteBank(ana, nubank.id, { transactions: 'move', targetBankId: doBruno.id })).success).toBe(false);
  });

  it('não exclui o banco de outra pessoa', async () => {
    const doBruno = await createBank(bruno, 'Itaú');
    expect((await bankController.deleteBank(ana, doBruno.id)).success).toBe(false);
    expect(await bankController.listBanks(bruno)).toHaveLength(1);
  });

  it('se a troca falhar no meio, nada muda (tudo ou nada)', async () => {
    const { Transaction } = models;
    const nubank = await createBank(ana, 'Nubank');
    await transactionController.addTransaction(ana, txPayload({ bankId: nubank.id }));
    let used;
    const original = Transaction.update.bind(Transaction);
    Transaction.update = async (values, options) => {
      used = options.transaction;
      await original(values, options);
      throw new Error('falha simulada');
    };
    try {
      await expect(bankController.deleteBank(ana, nubank.id, { transactions: 'unlink' })).rejects.toThrow('falha simulada');
    } finally {
      Transaction.update = original;
    }
    expect(used && used.finished).toBe('rollback');
    expect(await bankController.listBanks(ana)).toHaveLength(1);
    expect((await transactionController.listTransactions(ana))[0].bankId).toBe(nubank.id);
  });

  it('o nome de um banco excluído pode ser usado de novo', async () => {
    const bank = await createBank(ana, 'Nubank');
    await bankController.deleteBank(ana, bank.id);
    expect((await bankController.addBank(ana, { nome: 'Nubank', saldo: 0 })).success).toBe(true);
  });
});
