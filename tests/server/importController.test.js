import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { setupDatabase, resetData, controllers, createBank, createUser, CATEGORY } from '../helpers/db.js';

const { importController, transactionController } = controllers;

// Sessão da usuária de teste ({ userId, workspaceId }), recriada antes de cada teste.
let ANA;

const row = (overrides = {}) => ({
  amount: '100.00',
  description: 'Linha importada',
  transactionType: 'despesa',
  occurredOn: '2026-02-01',
  categoryId: 3, // número antigo (Alimentação): CSVs feitos antes do UUID continuam válidos
  ...overrides
});

beforeAll(setupDatabase);
beforeEach(async () => {
  await resetData();
  ANA = await createUser('ana@exemplo.com');
});

describe('validateImportFile', () => {
  it('rejeita lista vazia ou que não é lista', async () => {
    expect((await importController.validateImportFile([])).valid).toBe(false);
    expect((await importController.validateImportFile(null)).valid).toBe(false);
  });

  it('aponta o campo obrigatório ausente', async () => {
    const result = await importController.validateImportFile([row({ occurredOn: '' })]);
    expect(result.valid).toBe(false);
    expect(result.message).toMatch(/occurredOn/);
  });

  it('aceita arquivo válido e informa a quantidade', async () => {
    const result = await importController.validateImportFile([row(), row()]);
    expect(result).toMatchObject({ valid: true, count: 2 });
  });
});

describe('importTransactions', () => {
  it('importa linhas válidas para o usuário', async () => {
    const result = await importController.importTransactions(ANA, [row(), row({ description: 'Outra' })]);

    expect(result.success).toBe(true);
    expect(result.results).toMatchObject({ imported: 2, failed: 0 });
    expect(await transactionController.listTransactions(ANA)).toHaveLength(2);
  });

  it.each([
    ['income', 'receita'],
    ['entrada', 'receita'],
    ['Receita', 'receita'],
    ['expense', 'despesa'],
    ['saída', 'despesa'],
    ['gasto', 'despesa']
  ])('normaliza o tipo "%s" para "%s"', async (tipo, esperado) => {
    await importController.importTransactions(ANA, [row({ transactionType: tipo })]);
    const [tx] = await transactionController.listTransactions(ANA);
    expect(tx.transactionType).toBe(esperado);
  });

  it('aceita vírgula como separador decimal simples ("12,50")', async () => {
    await importController.importTransactions(ANA, [row({ amount: '12,50' })]);
    const [tx] = await transactionController.listTransactions(ANA);
    expect(tx.amount).toBe(12.5);
  });

  it('vincula as transações ao banco escolhido', async () => {
    const bank = await createBank(ANA, 'Nubank');
    await importController.importTransactions(ANA, [row()], bank.id);

    const [tx] = await transactionController.listTransactions(ANA);
    expect(tx.bankId).toBe(bank.id);
  });

  it('recusa a importação para o banco de outro usuário', async () => {
    const bruno = await createUser('bruno@exemplo.com');
    const bancoDoBruno = await createBank(bruno, 'Itaú');

    const result = await importController.importTransactions(ANA, [row()], bancoDoBruno.id);

    expect(result.success).toBe(false);
    expect(await transactionController.listTransactions(ANA)).toHaveLength(0);
    expect(await transactionController.listTransactions(bruno)).toHaveLength(0);
  });

  it('grava as transações importadas no workspace da sessão, com o autor', async () => {
    await importController.importTransactions(ANA, [row()]);
    const [tx] = await transactionController.listTransactions(ANA);
    expect(tx).toMatchObject({ workspaceId: ANA.workspaceId, userId: ANA.userId });
  });

  it('recusa a importação inteira se o banco não existe', async () => {
    const result = await importController.importTransactions(ANA, [row()], 9999);

    expect(result.success).toBe(false);
    expect(await transactionController.listTransactions(ANA)).toHaveLength(0);
  });

  it('importa as linhas boas e relata as ruins com o número da linha', async () => {
    const result = await importController.importTransactions(ANA, [
      row({ description: 'ok' }),
      row({ transactionType: 'transferência' }),
      row({ amount: '0' }),
      row({ occurredOn: '15/02/2026' }),
      row({ categoryId: 999 })
    ]);

    expect(result.results.imported).toBe(1);
    expect(result.results.failed).toBe(4);
    expect(result.results.errors).toEqual([
      expect.stringMatching(/^Linha 2: Tipo de transação inválido/),
      expect.stringMatching(/^Linha 3:/),
      expect.stringMatching(/^Linha 4: Data em formato inválido/),
      expect.stringMatching(/^Linha 5: Categoria não encontrada/)
    ]);
  });

  it('aceita a categoria pelo número antigo ou pelo UUID', async () => {
    await importController.importTransactions(ANA, [
      row({ description: 'por número', categoryId: '3' }),
      row({ description: 'por UUID', categoryId: CATEGORY[6] })
    ]);

    const list = await transactionController.listTransactions(ANA);
    const byDesc = Object.fromEntries(list.map((tx) => [tx.description, tx.category.name]));
    expect(byDesc).toEqual({ 'por número': 'Alimentação', 'por UUID': 'Lazer' });
  });

  it('recusa datas que não existem no calendário', async () => {
    const result = await importController.importTransactions(ANA, [row({ occurredOn: '2026-02-30' })]);
    expect(result.results.imported).toBe(0);
    expect(result.results.errors[0]).toMatch(/^Linha 1: Data em formato inválido/);
  });

  it('corta descrições maiores que 255 caracteres', async () => {
    await importController.importTransactions(ANA, [row({ description: 'x'.repeat(300) })]);
    const [tx] = await transactionController.listTransactions(ANA);
    expect(tx.description).toHaveLength(255);
  });

  it('rejeita lista vazia', async () => {
    const result = await importController.importTransactions(ANA, []);
    expect(result.success).toBe(false);
  });

  // BUG conhecido (auditoria C5): "1.234,56" é gravado como 1,234 (corrupção silenciosa do valor).
  it.fails('entende valores no formato brasileiro com milhar ("1.234,56")', async () => {
    await importController.importTransactions(ANA, [row({ amount: '1.234,56' })]);
    const [tx] = await transactionController.listTransactions(ANA);
    expect(tx.amount).toBe(1234.56);
  });

  // BUG conhecido (auditoria): datas no padrão brasileiro dos extratos são recusadas.
  it.fails('aceita datas no formato DD/MM/AAAA', async () => {
    const result = await importController.importTransactions(ANA, [row({ occurredOn: '15/02/2026' })]);
    expect(result.results.imported).toBe(1);
  });
});
