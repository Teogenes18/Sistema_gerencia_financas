import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { setupDatabase, resetData, controllers, createBank } from '../helpers/db.js';

const { bankController } = controllers;

beforeAll(setupDatabase);
beforeEach(resetData);

describe('addBank', () => {
  it('cadastra um banco ativo, removendo espaços do nome', async () => {
    const result = await bankController.addBank({ nome: '  Nubank  ', saldo: 150.75 });
    expect(result.success).toBe(true);

    const [bank] = await bankController.listBanks();
    expect(bank).toMatchObject({ name: 'Nubank', balance: 150.75, isActive: true });
  });

  it('aceita saldo inicial zero e saldo enviado como texto', async () => {
    expect((await bankController.addBank({ nome: 'Carteira', saldo: 0 })).success).toBe(true);
    expect((await bankController.addBank({ nome: 'Poupança', saldo: '200.5' })).success).toBe(true);

    const banks = await bankController.listBanks();
    expect(banks.find((b) => b.name === 'Poupança').balance).toBe(200.5);
  });

  it.each([
    ['vazio', ''],
    ['só com espaços', '   '],
    ['ausente', undefined]
  ])('rejeita nome %s', async (_caso, nome) => {
    const result = await bankController.addBank({ nome, saldo: 10 });
    expect(result).toEqual({ success: false, message: 'O nome do banco é obrigatório.' });
  });

  it('rejeita saldo que não é número', async () => {
    const result = await bankController.addBank({ nome: 'Itaú', saldo: 'abc' });
    expect(result.success).toBe(false);
    expect(await bankController.listBanks()).toHaveLength(0);
  });
});

describe('listBanks', () => {
  it('lista em ordem alfabética apenas os campos públicos', async () => {
    await createBank('Santander');
    await createBank('Caixa');
    await createBank('Inter');

    const banks = await bankController.listBanks();
    expect(banks.map((b) => b.name)).toEqual(['Caixa', 'Inter', 'Santander']);
    expect(Object.keys(banks[0]).sort()).toEqual(['balance', 'id', 'isActive', 'name']);
  });
});

describe('setBankStatus', () => {
  it('alterna entre ativo e inativo', async () => {
    const bank = await createBank('Nubank');

    const off = await bankController.setBankStatus(bank.id);
    expect(off).toEqual({ success: true, message: 'Banco desativado com sucesso.' });
    expect((await bankController.listBanks())[0].isActive).toBe(false);

    const on = await bankController.setBankStatus(bank.id);
    expect(on.message).toBe('Banco ativado com sucesso.');
    expect((await bankController.listBanks())[0].isActive).toBe(true);
  });

  it('informa quando o banco não existe', async () => {
    const result = await bankController.setBankStatus(9999);
    expect(result).toEqual({ success: false, message: 'Banco não encontrado.' });
  });
});
