import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { setupDatabase, resetData, controllers, createBank, createUser } from '../helpers/db.js';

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
