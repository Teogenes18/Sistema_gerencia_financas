import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  parseAmount, parseDate, parseTransactionType, parseStatus, findCategory, cleanDescription,
  mapImportColumns, normalizeImportRow, findDuplicates
} = require('../../src/core/importing');

const CATEGORIES = [
  { id: '87c56339-51ca-43c7-a7b3-beb6d4e127b7', legacyId: 1, name: 'Salário' },
  { id: 'cb64ec7d-51fc-4204-b1bd-1fc0312f4103', legacyId: 3, name: 'Alimentação' }
];

describe('parseAmount', () => {
  it.each([
    ['1.234,56', 123456, false],
    ['1234,56', 123456, false],
    ['1234.56', 123456, false],
    ['1,234.56', 123456, false],
    ['1.234.567,89', 123456789, false],
    ['R$ 1.234,56', 123456, false],
    ['R$ 50', 5000, false],
    ['-50,00', 5000, true],
    ['R$ -50,00', 5000, true],
    ['-R$ 50,00', 5000, true],
    ['50,00-', 5000, true],
    ['(50,00)', 5000, true],
    ['+50', 5000, false],
    ['1.234', 123400, false],
    ['12.5', 1250, false],
    [45.9, 4590, false],
    [-3, 300, true]
  ])('"%s" → %i centavos (negativo: %s)', (value, cents, negative) => {
    expect(parseAmount(value)).toEqual({ cents, negative });
  });

  it.each(['', '0', '0,00', '10,555', '1,2,3', '12.34,56', '1.2345,00', 'abc', '1.23.4', '--5', null, undefined, 0.001, NaN])(
    'recusa %s',
    (value) => {
      expect(parseAmount(value)).toBeNull();
    }
  );
});

describe('parseDate', () => {
  it.each([
    ['15/02/2026', '2026-02-15'],
    ['5/2/2026', '2026-02-05'],
    ['15-02-2026', '2026-02-15'],
    ['15.02.2026', '2026-02-15'],
    ['15/02/26', '2026-02-15'],
    ['2026-02-15', '2026-02-15'],
    ['2026-02-15T10:30:00', '2026-02-15'],
    [' 15/02/2026 ', '2026-02-15']
  ])('"%s" → %s', (value, expected) => {
    expect(parseDate(value)).toBe(expected);
  });

  it.each(['30/02/2026', '2026-02-30', '32/13/2026', '2026/02/15', '02/15/2026', 'ontem', '', null])('recusa %s', (value) => {
    expect(parseDate(value)).toBeNull();
  });
});

describe('tipo, status, categoria e descrição', () => {
  it('tipos em português, inglês e dos extratos', () => {
    expect(['Receita', 'income', 'Crédito', 'C'].map(parseTransactionType)).toEqual(['receita', 'receita', 'receita', 'receita']);
    expect(['DESPESA', 'saída', 'Débito', 'd'].map(parseTransactionType)).toEqual(['despesa', 'despesa', 'despesa', 'despesa']);
    expect(parseTransactionType('transferência')).toBeNull();
  });

  it('status', () => {
    expect(['Efetuada', 'pago', 1].map(parseStatus)).toEqual([1, 1, 1]);
    expect(['Pendente', 'agendada', 0].map(parseStatus)).toEqual([0, 0, 0]);
    expect(parseStatus('')).toBeNull();
  });

  it('categoria pelo número antigo, UUID ou nome sem acento', () => {
    expect(findCategory('3', CATEGORIES).name).toBe('Alimentação');
    expect(findCategory('87C56339-51CA-43C7-A7B3-BEB6D4E127B7', CATEGORIES).name).toBe('Salário');
    expect(findCategory(' salario ', CATEGORIES).name).toBe('Salário');
    expect(findCategory('Viagem', CATEGORIES)).toBeNull();
    expect(findCategory('', CATEGORIES)).toBeNull();
  });

  it('desfaz só a proteção contra fórmulas', () => {
    expect(cleanDescription("'=1+1")).toBe('=1+1');
    expect(cleanDescription("'-Desconto")).toBe('-Desconto');
    expect(cleanDescription("D'Ávila")).toBe("D'Ávila");
    expect(cleanDescription("'aspas")).toBe("'aspas");
  });
});

describe('mapImportColumns', () => {
  it('reconhece as colunas do CSV exportado pelo app', () => {
    const mapped = mapImportColumns({ Data: '01/12/2026', Tipo: 'Despesa', Valor: '1,00', 'Descrição': 'x', Categoria: 'Lazer', Banco: 'Nubank', Status: 'Efetuada' });
    expect(mapped).toEqual({ amount: '1,00', description: 'x', transactionType: 'Despesa', occurredOn: '01/12/2026', categoryId: 'Lazer', status: 'Efetuada' });
  });

  it('reconhece nomes em inglês e de extratos de banco, sem acento', () => {
    const mapped = mapImportColumns({ date: '2026-12-01', Historico: 'Padaria', amount: '-5', category: '3' });
    expect(mapped).toMatchObject({ occurredOn: '2026-12-01', description: 'Padaria', amount: '-5', categoryId: '3', transactionType: '' });
  });
});

describe('normalizeImportRow', () => {
  const raw = { amount: '1.234,56', transactionType: 'receita', occurredOn: '15/02/2026', description: ' Salário ', categoryId: 'salario', status: '' };

  it('devolve a transação pronta quando tudo é válido', () => {
    expect(normalizeImportRow(raw, CATEGORIES)).toEqual({
      transaction: { transactionType: 'receita', amount: 1234.56, occurredOn: '2026-02-15', description: 'Salário', categoryId: CATEGORIES[0].id, status: 1 },
      errors: {}
    });
  });

  it('é idempotente: a transação já lida passa de novo sem mudar', () => {
    const { transaction } = normalizeImportRow(raw, CATEGORIES);
    expect(normalizeImportRow(transaction, CATEGORIES).transaction).toEqual(transaction);
  });

  it('aponta cada campo com problema', () => {
    const { errors } = normalizeImportRow({ amount: 'x', transactionType: 'troca', occurredOn: '31/02/2026', description: '', categoryId: 'Viagem' }, CATEGORIES);
    expect(Object.keys(errors).sort()).toEqual(['amount', 'categoryId', 'description', 'occurredOn', 'transactionType']);
    expect(errors.categoryId).toBe('Categoria não encontrada.');
  });
});

describe('findDuplicates', () => {
  const tx = (description, over = {}) => ({ occurredOn: '2026-02-01', amount: 10, transactionType: 'despesa', bankId: 'b1', description, ...over });

  it('compara sem maiúsculas, acentos e espaços repetidos', () => {
    expect(findDuplicates([tx('Pão  de Açúcar')], [tx('pao de acucar')])).toEqual([0]);
  });

  it('valor, data, tipo ou banco diferentes não são repetidos', () => {
    const existing = [tx('Café')];
    expect(findDuplicates([tx('Café', { amount: 10.01 }), tx('Café', { occurredOn: '2026-02-02' }), tx('Café', { transactionType: 'receita' }), tx('Café', { bankId: 'b2' })], existing)).toEqual([]);
  });

  it('conta as ocorrências', () => {
    expect(findDuplicates([tx('Café'), tx('Café'), tx('Café')], [tx('Café'), tx('Café')])).toEqual([0, 1]);
  });
});
