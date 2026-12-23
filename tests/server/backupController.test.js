import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { setupDatabase, resetData, controllers, models, createUser, createBank, txPayload, CATEGORY } from '../helpers/db.js';

const require = createRequire(import.meta.url);
const { writeBackupFile, readBackupFile, suggestedBackupName, MAX_BACKUP_BYTES } = require('../../src/server/backupFile');
const migrations = require('../../src/server/database/migrations');
// O backup registra a última migração do banco.
const LATEST_SCHEMA = migrations[migrations.length - 1].name;

const { backupController, transactionController, categoryController, bankController } = controllers;

let ana;
let bruno;

beforeAll(setupDatabase);
beforeEach(async () => {
  await resetData();
  ana = await createUser('ana@exemplo.com');
  bruno = await createUser('bruno@exemplo.com');
});

// Dados da Ana: uma categoria própria, dois bancos (um inativo) e três transações.
async function seedAna() {
  const pets = (await categoryController.addCategory(ana, { name: 'Pets' })).category;
  const nubank = await createBank(ana, 'Nubank', 1500);
  const carteira = await createBank(ana, 'Carteira', 50.25);
  await bankController.setBankStatus(ana, carteira.id);
  await transactionController.addTransaction(ana, txPayload({ description: 'Ração', categoryId: pets.id, bankId: nubank.id, amount: 89.9 }));
  await transactionController.addTransaction(ana, txPayload({ description: 'Salário', transactionType: 'receita', categoryId: CATEGORY[1], bankId: nubank.id, amount: 4200, occurredOn: '2026-01-05' }));
  await transactionController.addTransaction(ana, txPayload({ description: 'Dentista', categoryId: CATEGORY[4], bankId: null, amount: 150, status: 0 }));
  return { pets, nubank, carteira };
}

// O que importa para a pessoa: os dados, sem os identificadores.
async function snapshot(session) {
  const banks = await bankController.listBanks(session);
  const cats = (await categoryController.listCategories(session)).filter((c) => !c.isDefault).map((c) => c.name);
  const bankName = Object.fromEntries(banks.map((b) => [b.id, b.name]));
  const txs = (await transactionController.listTransactions(session)).map((t) => ({
    description: t.description,
    transactionType: t.transactionType,
    amount: t.amount,
    occurredOn: t.occurredOn,
    status: t.status,
    category: t.category && t.category.name,
    bank: t.bankId ? bankName[t.bankId] : null
  }));
  return { categories: cats, banks: banks.map(({ name, balance, isActive }) => ({ name, balance, isActive })), transactions: txs };
}

const backupOf = async (session) => JSON.parse(JSON.stringify(await backupController.exportWorkspace(session)));

describe('exportWorkspace', () => {
  it('leva só os dados da conta conectada, com valores em centavos e sem senhas', async () => {
    await seedAna();
    await createBank(bruno, 'Banco do Bruno');
    const backup = await backupOf(ana);

    expect(backup).toMatchObject({ format: 'gerenciador-financas-backup', version: 1, schema: LATEST_SCHEMA });
    expect(backup.data.categories.map((c) => c.name)).toEqual(['Pets']);
    expect(backup.data.banks.map((b) => [b.name, b.balanceCents, b.isActive])).toEqual([
      ['Carteira', 5025, false],
      ['Nubank', 150000, true]
    ]);
    expect(backup.data.transactions.map((t) => t.amountCents).sort((a, b) => a - b)).toEqual([8990, 15000, 420000]);
    const text = JSON.stringify(backup);
    expect(text).not.toMatch(/passwordHash|hash-de-teste|Banco do Bruno|bruno@/);
  });

  it('não leva o que foi excluído', async () => {
    const { pets } = await seedAna();
    const [tx] = await transactionController.listTransactions(ana);
    await transactionController.deleteTransaction(ana, tx.id);
    await categoryController.deleteCategory(ana, pets.id, { replacementId: CATEGORY[6] });
    const backup = await backupOf(ana);
    expect(backup.data.transactions).toHaveLength(2);
    expect(backup.data.categories).toEqual([]);
  });
});

describe('restoreWorkspace', () => {
  it('ida e volta: depois de mudar tudo, restaurar devolve os dados exatamente como estavam', async () => {
    await seedAna();
    const before = await snapshot(ana);
    const backup = await backupOf(ana);

    // Mudanças depois do backup.
    const [first] = await transactionController.listTransactions(ana);
    await transactionController.deleteTransaction(ana, first.id);
    await transactionController.addTransaction(ana, txPayload({ description: 'Depois do backup' }));
    await categoryController.addCategory(ana, { name: 'Viagem' });
    await createBank(ana, 'Inter');

    const result = await backupController.restoreWorkspace(ana, backup);
    expect(result).toMatchObject({ success: true, restored: { categories: 1, banks: 2, transactions: 3 } });
    expect(await snapshot(ana)).toEqual(before);
  });

  it('restaurar o mesmo backup duas vezes não duplica nada', async () => {
    await seedAna();
    const backup = await backupOf(ana);
    await backupController.restoreWorkspace(ana, backup);
    await backupController.restoreWorkspace(ana, backup);
    expect((await snapshot(ana)).transactions).toHaveLength(3);
  });

  it('não mexe nos dados de outra pessoa do mesmo computador', async () => {
    await seedAna();
    const bancoBruno = await createBank(bruno, 'Itaú', 10);
    await transactionController.addTransaction(bruno, txPayload({ description: 'Do Bruno', bankId: bancoBruno.id }));
    const doBruno = await snapshot(bruno);

    await backupController.restoreWorkspace(ana, await backupOf(ana));
    expect(await snapshot(bruno)).toEqual(doBruno);
  });

  it('o backup de uma conta pode ser restaurado em outra, sem colidir com a original', async () => {
    await seedAna();
    const backup = await backupOf(ana);
    const result = await backupController.restoreWorkspace(bruno, backup);
    expect(result.success).toBe(true);
    expect(await snapshot(bruno)).toEqual(await snapshot(ana));
    // A original continua intacta e cada uma tem seus próprios registros.
    const idsAna = (await transactionController.listTransactions(ana)).map((t) => t.id);
    const idsBruno = (await transactionController.listTransactions(bruno)).map((t) => t.id);
    expect(idsBruno.some((id) => idsAna.includes(id))).toBe(false);
  });

  it('as transações restauradas ficam com o autor da sessão e mantêm a ordem de lançamento', async () => {
    await seedAna();
    const order = (await transactionController.listTransactions(ana)).map((t) => t.description);
    await backupController.restoreWorkspace(bruno, await backupOf(ana));
    const list = await transactionController.listTransactions(bruno);
    expect(list.map((t) => t.description)).toEqual(order);
    expect(list.every((t) => t.userId === bruno.userId && t.workspaceId === bruno.workspaceId)).toBe(true);
  });

  it('se a gravação falhar no meio, nada muda (tudo ou nada)', async () => {
    await seedAna();
    const before = await snapshot(ana);
    const backup = await backupOf(ana);
    const { Transaction } = models;
    const original = Transaction.bulkCreate.bind(Transaction);
    let used;
    Transaction.bulkCreate = async (rows, options) => {
      used = options.transaction;
      throw new Error('falha simulada');
    };
    try {
      await expect(backupController.restoreWorkspace(ana, backup)).rejects.toThrow('falha simulada');
    } finally {
      Transaction.bulkCreate = original;
    }
    expect(used && used.finished).toBe('rollback');
    expect(await snapshot(ana)).toEqual(before);
  });

  it('exige uma sessão', async () => {
    await expect(backupController.restoreWorkspace(null, {})).rejects.toThrow();
    await expect(backupController.exportWorkspace(null)).rejects.toThrow();
  });
});

describe('validação do arquivo (nada é alterado se o backup for inválido)', () => {
  const broken = [
    ['não é backup', () => ({ hello: 'world' }), /não é um backup/],
    ['versão mais nova', (b) => ({ ...b, version: 99 }), /versão mais nova/],
    ['sem os dados', (b) => ({ ...b, data: null }), /incompleto/],
    ['valor que não é inteiro em centavos', (b) => (b.data.transactions[0].amountCents = 10.5, b), /valor inválido/],
    ['tipo inválido', (b) => (b.data.transactions[0].transactionType = 'troca', b), /Tipo de transação inválido/],
    ['data inexistente', (b) => (b.data.transactions[0].occurredOn = '2026-02-30', b), /Data inválida/],
    ['categoria que não existe', (b) => (b.data.transactions[0].categoryId = 'x', b), /categoria não existe no backup/],
    ['banco que não existe', (b) => (b.data.transactions[0].bankId = 'x', b), /banco não existe no backup/],
    ['identificador repetido', (b) => (b.data.transactions[1].id = b.data.transactions[0].id, b), /identificador repetido/],
    ['categoria com nome de uma padrão', (b) => (b.data.categories[0].name = 'lazer', b), /nome de uma categoria padrão/],
    ['categoria com o ID de uma padrão', (b) => (b.data.categories[0].id = CATEGORY[3], b), /identificador de uma categoria padrão/],
    ['banco com saldo inválido', (b) => (b.data.banks[0].balanceCents = 'muito', b), /saldo inicial inválido/]
  ];

  it.each(broken)('recusa backup com %s', async (_caso, breakIt, message) => {
    await seedAna();
    const before = await snapshot(ana);
    const bad = breakIt(await backupOf(ana));

    const inspected = await backupController.inspectBackup(ana, bad);
    expect(inspected.success).toBe(false);
    expect(inspected.errors.join(' ')).toMatch(message);

    const result = await backupController.restoreWorkspace(ana, bad);
    expect(result).toMatchObject({ success: false, message: expect.stringMatching(/Nada foi alterado/) });
    expect(await snapshot(ana)).toEqual(before);
  });

  it('inspectBackup mostra o que o backup tem e o que a conta tem hoje', async () => {
    await seedAna();
    const backup = await backupOf(ana);
    await createBank(ana, 'Inter');
    const result = await backupController.inspectBackup(ana, backup);
    expect(result).toMatchObject({
      success: true,
      summary: { createdAt: backup.createdAt, categories: 1, banks: 2, transactions: 3 },
      current: { categories: 1, banks: 3, transactions: 3 }
    });
  });

  it('lista no máximo 20 problemas', async () => {
    await seedAna();
    const bad = await backupOf(ana);
    bad.data.transactions = Array.from({ length: 50 }, (_, i) => ({ ...bad.data.transactions[0], id: `t${i}`, occurredOn: 'x' }));
    expect((await backupController.inspectBackup(ana, bad)).errors).toHaveLength(20);
  });
});

describe('arquivo de backup', () => {
  const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'financas-backup-test-'));

  it('grava e lê de volta o mesmo conteúdo, sem deixar arquivo temporário', async () => {
    await seedAna();
    const folder = dir();
    const file = path.join(folder, 'backup.json');
    const backup = await backupOf(ana);
    writeBackupFile(file, backup);
    expect(readBackupFile(file)).toEqual(backup);
    expect(fs.readdirSync(folder)).toEqual(['backup.json']);
    fs.rmSync(folder, { recursive: true, force: true });
  });

  it('recusa arquivo que não é JSON e arquivo grande demais', () => {
    const folder = dir();
    const notJson = path.join(folder, 'foto.json');
    fs.writeFileSync(notJson, 'isto não é json');
    expect(() => readBackupFile(notJson)).toThrow(/não é um backup/);
    const big = path.join(folder, 'grande.json');
    fs.writeFileSync(big, Buffer.alloc(MAX_BACKUP_BYTES + 1, 32));
    expect(() => readBackupFile(big)).toThrow(/grande demais/);
    fs.rmSync(folder, { recursive: true, force: true });
  });

  it('sugere um nome com a data', () => {
    expect(suggestedBackupName(new Date(2026, 11, 5))).toBe('financas-backup-2026-12-05.json');
  });
});
