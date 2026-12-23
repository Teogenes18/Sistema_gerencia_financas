import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { createRequire } from 'node:module';
import Papa from 'papaparse';
import { setupDatabase, resetData, controllers, createBank, createUser, CATEGORY } from '../helpers/db.js';

const require = createRequire(import.meta.url);
const { toCsv } = require('../../src/core/statement');
const { mapImportColumns, IMPORT_MAX_ROWS } = require('../../src/core/importing');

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

  it('não grava nada se alguma linha tiver problema, e lista as linhas (tudo ou nada)', async () => {
    const result = await importController.importTransactions(ANA, [
      row({ description: 'ok' }),
      row({ transactionType: 'transferência' }),
      row({ amount: '0' }),
      row({ occurredOn: '31/02/2026' }),
      row({ categoryId: 999 })
    ]);

    expect(result.success).toBe(false);
    expect(result.message).toMatch(/Nada foi importado: 4 linhas têm problema/);
    expect(result.results).toMatchObject({ imported: 0, failed: 4 });
    expect(result.results.errors).toEqual([
      expect.stringMatching(/^Linha 2: Tipo inválido/),
      expect.stringMatching(/^Linha 3: Valor inválido/),
      expect.stringMatching(/^Linha 4: Data inválida/),
      expect.stringMatching(/^Linha 5: Categoria não encontrada/)
    ]);
    expect(await transactionController.listTransactions(ANA)).toHaveLength(0);
  });

  it('usa nas mensagens o número da linha no arquivo, quando a tela o envia', async () => {
    const result = await importController.importTransactions(ANA, [row({ line: 7, amount: 'abc' })]);
    expect(result.results.errors).toEqual(['Linha 7: Valor inválido.']);
  });

  it('se a gravação falhar no meio, nenhuma linha fica gravada', async () => {
    const { Transaction } = require('../../src/server/models');
    let used;
    const spy = vi.spyOn(Transaction, 'bulkCreate').mockImplementation(async (rows, options) => {
      used = options && options.transaction;
      await Transaction.create({ ...rows[0] }, { transaction: used });
      throw new Error('falha simulada no disco');
    });
    try {
      const result = await importController.importTransactions(ANA, [row(), row({ description: 'Outra' })]);
      expect(result).toMatchObject({ success: false, message: expect.stringMatching(/Nada foi gravado/) });
    } finally {
      spy.mockRestore();
    }
    // Com o banco em memória dos testes, o Sequelize usa uma só conexão, e até uma
    // gravação fora da transação seria desfeita. Por isso o teste confere também
    // que a gravação usou uma transação do banco e que ela foi desfeita.
    expect(used && used.finished).toBe('rollback');
    expect(await transactionController.listTransactions(ANA)).toHaveLength(0);
  });

  it('aceita a categoria pelo número antigo, pelo UUID ou pelo nome (sem acento nem maiúsculas)', async () => {
    await importController.importTransactions(ANA, [
      row({ description: 'por número', categoryId: '3' }),
      row({ description: 'por UUID', categoryId: CATEGORY[6] }),
      row({ description: 'por nome', categoryId: 'alimentacao' }),
      row({ description: 'por nome em maiúsculas', categoryId: 'LAZER' })
    ]);

    const list = await transactionController.listTransactions(ANA);
    const byDesc = Object.fromEntries(list.map((tx) => [tx.description, tx.category.name]));
    expect(byDesc).toEqual({
      'por número': 'Alimentação',
      'por UUID': 'Lazer',
      'por nome': 'Alimentação',
      'por nome em maiúsculas': 'Lazer'
    });
  });

  it('recusa datas que não existem no calendário', async () => {
    const result = await importController.importTransactions(ANA, [row({ occurredOn: '2026-02-30' })]);
    expect(result.results.imported).toBe(0);
    expect(result.results.errors[0]).toMatch(/^Linha 1: Data inválida/);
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

  it('recusa arquivos acima do limite de linhas, sem gravar nada', async () => {
    const result = await importController.importTransactions(ANA, Array.from({ length: IMPORT_MAX_ROWS + 1 }, () => row()));
    expect(result).toMatchObject({ success: false, message: expect.stringMatching(/mais de 10000 linhas/) });
    expect(await transactionController.listTransactions(ANA)).toHaveLength(0);
  });
});

describe('importTransactions: formato brasileiro', () => {
  const importOne = async (overrides) => {
    const result = await importController.importTransactions(ANA, [row(overrides)]);
    const [tx] = await transactionController.listTransactions(ANA);
    return { result, tx };
  };

  // Antes (auditoria C5), "1.234,56" era gravado como 1,234: corrupção silenciosa do valor.
  it.each([
    ['1.234,56', 1234.56],
    ['R$ 1.234,56', 1234.56],
    ['1234,56', 1234.56],
    ['1234.56', 1234.56],
    ['1,234.56', 1234.56],
    ['1.234', 1234],
    ['12,5', 12.5]
  ])('entende o valor "%s" como %s', async (amount, expected) => {
    const { tx } = await importOne({ amount });
    expect(tx.amount).toBe(expected);
  });

  it.each(['10,555', '1,2,3', 'abc', '12.34,56'])('recusa o valor ambíguo ou inválido "%s"', async (amount) => {
    const { result } = await importOne({ amount });
    expect(result.success).toBe(false);
  });

  it.each([
    ['15/02/2026', '2026-02-15'],
    ['15-02-2026', '2026-02-15'],
    ['5/2/26', '2026-02-05'],
    ['2026-02-15', '2026-02-15']
  ])('entende a data "%s" como %s', async (occurredOn, expected) => {
    const { tx } = await importOne({ occurredOn });
    expect(tx.occurredOn).toBe(expected);
  });

  it.each(['-50,00', '(50,00)', '50,00-'])('sem coluna de tipo, o valor negativo "%s" vira despesa de 50', async (amount) => {
    const { tx } = await importOne({ amount, transactionType: '' });
    expect(tx).toMatchObject({ transactionType: 'despesa', amount: 50 });
  });

  it('sem coluna de tipo, valor positivo não é adivinhado (em extrato de cartão, positivo é compra)', async () => {
    const { result } = await importOne({ amount: '50,00', transactionType: '' });
    expect(result.success).toBe(false);
    expect(result.results.errors[0]).toMatch(/Informe se é receita ou despesa/);
  });

  it('com a coluna de tipo, ela decide e o sinal é ignorado', async () => {
    const { tx } = await importOne({ amount: '-50,00', transactionType: 'receita' });
    expect(tx).toMatchObject({ transactionType: 'receita', amount: 50 });
  });

  it.each([
    ['Crédito', 'receita'],
    ['débito', 'despesa'],
    ['C', 'receita'],
    ['D', 'despesa']
  ])('entende o tipo "%s" dos extratos como %s', async (transactionType, expected) => {
    const { tx } = await importOne({ transactionType });
    expect(tx.transactionType).toBe(expected);
  });

  it.each([
    ['Pendente', 0],
    ['Efetuada', 1],
    ['', 1]
  ])('status "%s" vira %s', async (status, expected) => {
    const { tx } = await importOne({ status });
    expect(tx.status).toBe(expected);
  });

  it('desfaz a proteção contra fórmulas da exportação ("\'=1+1" volta a ser "=1+1")', async () => {
    const { tx } = await importOne({ description: "'=1+1" });
    expect(tx.description).toBe('=1+1');
  });
});

describe('importTransactions: transações repetidas', () => {
  it('importar o mesmo arquivo de novo não duplica nada', async () => {
    const file = [row({ description: 'Mercado' }), row({ description: 'Farmácia', amount: '30,00' })];
    await importController.importTransactions(ANA, file);
    const again = await importController.importTransactions(ANA, file);

    expect(again).toMatchObject({ success: true, results: { imported: 0, duplicates: 2 } });
    expect(again.message).toMatch(/0 transações importadas; 2 já existiam e foram ignoradas/);
    expect(await transactionController.listTransactions(ANA)).toHaveLength(2);
  });

  it('extratos que se sobrepõem: só entram as transações novas', async () => {
    await importController.importTransactions(ANA, [row({ description: 'A' }), row({ description: 'B' })]);
    const result = await importController.importTransactions(ANA, [row({ description: 'B' }), row({ description: 'C' })]);
    expect(result.results).toMatchObject({ imported: 1, duplicates: 1 });
    expect((await transactionController.listTransactions(ANA)).map((t) => t.description).sort()).toEqual(['A', 'B', 'C']);
  });

  it('conta as ocorrências: dois cafés iguais no arquivo e um já gravado → entra um', async () => {
    await importController.importTransactions(ANA, [row({ description: 'Café' })]);
    const result = await importController.importTransactions(ANA, [row({ description: 'Café' }), row({ description: 'café ' })]);
    expect(result.results).toMatchObject({ imported: 1, duplicates: 1 });
  });

  it('com importDuplicates, grava também as repetidas', async () => {
    await importController.importTransactions(ANA, [row()]);
    const result = await importController.importTransactions(ANA, [row()], null, { importDuplicates: true });
    expect(result.results).toMatchObject({ imported: 1, duplicates: 0 });
    expect(await transactionController.listTransactions(ANA)).toHaveLength(2);
  });

  it('a mesma transação em outro banco não é repetida', async () => {
    const nubank = await createBank(ANA, 'Nubank');
    const itau = await createBank(ANA, 'Itaú');
    await importController.importTransactions(ANA, [row()], nubank.id);
    const result = await importController.importTransactions(ANA, [row()], itau.id);
    expect(result.results).toMatchObject({ imported: 1, duplicates: 0 });
  });

  it('transações de outra pessoa não contam como repetidas', async () => {
    const bruno = await createUser('bruno@exemplo.com');
    await importController.importTransactions(bruno, [row()]);
    const result = await importController.importTransactions(ANA, [row()]);
    expect(result.results).toMatchObject({ imported: 1, duplicates: 0 });
  });

  it('transação lançada à mão também é reconhecida', async () => {
    await transactionController.addTransaction(ANA, {
      transactionType: 'despesa', amount: 100, occurredOn: '2026-02-01', description: 'Linha importada', categoryId: CATEGORY[3], status: 1
    });
    const result = await importController.importTransactions(ANA, [row({ amount: '100,00', occurredOn: '01/02/2026' })]);
    expect(result.results).toMatchObject({ imported: 0, duplicates: 1 });
  });
});

describe('checkImportDuplicates', () => {
  it('aponta as posições, na lista enviada, das linhas que já existem', async () => {
    await importController.importTransactions(ANA, [row({ description: 'B' })]);
    const result = await importController.checkImportDuplicates(ANA, [
      row({ description: 'A' }),
      row({ description: 'inválida', amount: 'abc' }),
      row({ description: 'B' })
    ]);
    expect(result).toEqual({ success: true, duplicates: [2], invalid: 1 });
  });

  it('não grava nada', async () => {
    await importController.checkImportDuplicates(ANA, [row()]);
    expect(await transactionController.listTransactions(ANA)).toHaveLength(0);
  });

  it('exige uma sessão', async () => {
    await expect(importController.checkImportDuplicates(null, [row()])).rejects.toThrow();
  });
});

describe('exportar e importar de volta', () => {
  it('o CSV exportado pelo app volta igual, com aspas, fórmulas, pendentes e acentos', async () => {
    const bank = await createBank(ANA, 'Nubank');
    const originais = [
      { transactionType: 'receita', amount: 1234.56, occurredOn: '2026-02-01', description: 'Salário', categoryId: CATEGORY[1], status: 1 },
      { transactionType: 'despesa', amount: 45.9, occurredOn: '2026-02-03', description: 'Presente "surpresa"; com ponto e vírgula', categoryId: CATEGORY[6], status: 1 },
      { transactionType: 'despesa', amount: 10, occurredOn: '2026-02-05', description: '=1+1', categoryId: CATEGORY[3], status: 0 }
    ];
    for (const tx of originais) await transactionController.addTransaction(ANA, { ...tx, bankId: bank.id });
    const exportadas = await transactionController.listTransactions(ANA);

    // Exporta como a tela faz e lê o arquivo como a tela de importação lê.
    const csv = toCsv(exportadas);
    const { data } = Papa.parse(csv, { header: true, skipEmptyLines: true });
    const linhas = data.map(mapImportColumns);

    // Outra pessoa importa o arquivo no próprio banco.
    const bruno = await createUser('bruno@exemplo.com');
    const bancoBruno = await createBank(bruno, 'Itaú');
    const result = await importController.importTransactions(bruno, linhas, bancoBruno.id);
    expect(result).toMatchObject({ success: true, results: { imported: 3, duplicates: 0 } });

    const pick = ({ transactionType, amount, occurredOn, description, categoryId, status }) => ({ transactionType, amount, occurredOn, description, categoryId, status });
    const sort = (list) => [...list].sort((a, b) => a.occurredOn.localeCompare(b.occurredOn));
    expect(sort((await transactionController.listTransactions(bruno)).map(pick))).toEqual(sort(originais));

    // Importar de novo o mesmo arquivo não duplica.
    const again = await importController.importTransactions(bruno, linhas, bancoBruno.id);
    expect(again.results).toMatchObject({ imported: 0, duplicates: 3 });
  });
});
