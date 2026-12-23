import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import Papa from 'papaparse';

const require = createRequire(import.meta.url);
const { filterByPeriod, fullPeriod, sortChronologically, statementSummary, formatDateBR, formatAmountBR, toCsv } = require('../../src/core/statement');

const tx = (over) => ({
  occurredOn: '2026-12-10',
  transactionType: 'despesa',
  amount: 10,
  description: 'Mercado',
  category: { name: 'Alimentação' },
  bank: { name: 'Nubank' },
  status: 1,
  ...over
});

describe('filterByPeriod', () => {
  const list = [tx({ occurredOn: '2026-11-30' }), tx({ occurredOn: '2026-12-01' }), tx({ occurredOn: '2026-12-31' }), tx({ occurredOn: '2027-01-01' })];

  it('inclui o primeiro e o último dia do período', () => {
    expect(filterByPeriod(list, { start: '2026-12-01', end: '2026-12-31' }).map((t) => t.occurredOn)).toEqual(['2026-12-01', '2026-12-31']);
  });

  it('período invertido ou inválido não devolve nada', () => {
    expect(filterByPeriod(list, { start: '2026-12-31', end: '2026-12-01' })).toEqual([]);
    expect(filterByPeriod(list, { start: '', end: '2026-12-31' })).toEqual([]);
    expect(filterByPeriod(list, { start: '2026-02-30', end: '2026-12-31' })).toEqual([]);
  });

  it('ignora transações com data inválida', () => {
    expect(filterByPeriod([tx({ occurredOn: 'ontem' })], { start: '2026-01-01', end: '2026-12-31' })).toEqual([]);
  });
});

describe('fullPeriod', () => {
  it('vai da data mais antiga à mais recente, em qualquer ordem', () => {
    const list = [tx({ occurredOn: '2026-12-10' }), tx({ occurredOn: '2025-01-31' }), tx({ occurredOn: '2027-03-01' })];
    expect(fullPeriod(list)).toEqual({ start: '2025-01-31', end: '2027-03-01' });
  });

  it('cobre todas as transações quando usado no filtro', () => {
    const list = [tx({ occurredOn: '2026-12-10' }), tx({ occurredOn: '2025-01-31' }), tx({ occurredOn: '2027-03-01' })];
    expect(filterByPeriod(list, fullPeriod(list))).toHaveLength(3);
  });

  it('sem datas válidas, devolve null', () => {
    expect(fullPeriod([])).toBeNull();
    expect(fullPeriod([tx({ occurredOn: 'ontem' })])).toBeNull();
  });
});

describe('sortChronologically', () => {
  it('ordena da mais antiga para a mais recente, desempatando pela hora do lançamento', () => {
    const list = [
      tx({ description: 'c', occurredOn: '2026-12-10', createdAt: '2026-12-10T15:00:00Z' }),
      tx({ description: 'a', occurredOn: '2026-12-01' }),
      tx({ description: 'b', occurredOn: '2026-12-10', createdAt: '2026-12-10T09:00:00Z' })
    ];
    expect(sortChronologically(list).map((t) => t.description)).toEqual(['a', 'b', 'c']);
  });

  it('não altera a lista original (antes, o PDF reordenava a lista da tela)', () => {
    const list = [tx({ occurredOn: '2026-12-10' }), tx({ occurredOn: '2026-12-01' })];
    sortChronologically(list);
    expect(list.map((t) => t.occurredOn)).toEqual(['2026-12-10', '2026-12-01']);
  });
});

describe('statementSummary', () => {
  it('soma em centavos e deixa as pendentes fora dos totais', () => {
    const s = statementSummary([
      tx({ transactionType: 'receita', amount: 0.1 }),
      tx({ transactionType: 'receita', amount: 0.2 }),
      tx({ amount: 0.3 }),
      tx({ amount: 999, status: 0 })
    ]);
    expect(s).toEqual({ income: 0.3, expense: 0.3, result: 0, count: 4, pendingCount: 1 });
  });

  it('resultado negativo quando as despesas superam as receitas', () => {
    expect(statementSummary([tx({ transactionType: 'receita', amount: 100 }), tx({ amount: 150.5 })]).result).toBe(-50.5);
  });
});

describe('formatação', () => {
  it('datas em DD/MM/AAAA', () => {
    expect(formatDateBR('2026-12-05')).toBe('05/12/2026');
    expect(formatDateBR('texto')).toBe('texto');
  });

  it('valores com vírgula decimal, sem separador de milhar', () => {
    expect(formatAmountBR(1234.5)).toBe('1234,50');
    expect(formatAmountBR(0.07)).toBe('0,07');
    expect(formatAmountBR(45.9)).toBe('45,90');
    expect(formatAmountBR(-3)).toBe('-3,00');
  });
});

describe('toCsv', () => {
  it('usa ; como separador, CRLF e o cabeçalho em português', () => {
    const lines = toCsv([tx()]).split('\r\n');
    expect(lines[0]).toBe('"Data";"Tipo";"Valor";"Descrição";"Categoria";"Banco";"Status"');
    expect(lines[1]).toBe('"10/12/2026";"Despesa";"10,00";"Mercado";"Alimentação";"Nubank";"Efetuada"');
  });

  it('dobra as aspas internas (antes, uma aspa na descrição quebrava a linha)', () => {
    const line = toCsv([tx({ description: 'Presente "surpresa"' })]).split('\r\n')[1];
    expect(line).toContain('"Presente ""surpresa"""');
  });

  it('neutraliza textos que a planilha executaria como fórmula', () => {
    for (const evil of ['=HYPERLINK("http://x")', '+1+1', '-2+3', '@SUM(A1)']) {
      const [row] = Papa.parse(toCsv([tx({ description: evil })]), { header: true }).data;
      expect(row['Descrição']).toBe(`'${evil}`);
    }
  });

  it('não mexe em valores nem em datas, mesmo negativos', () => {
    const [row] = Papa.parse(toCsv([tx({ amount: -5 })]), { header: true }).data;
    expect(row.Valor).toBe('-5,00');
  });

  it('lido de volta, devolve exatamente os mesmos campos, mesmo com ; aspas e quebras de linha', () => {
    const list = [
      tx({ description: 'Almoço; sobremesa' }),
      tx({ description: 'Linha 1\nLinha 2', bank: null, status: 0, transactionType: 'receita', amount: 1234.56 }),
      tx({ description: '"Tudo" entre aspas', category: null })
    ];
    const parsed = Papa.parse(toCsv(list), { header: true, skipEmptyLines: true });
    expect(parsed.errors).toEqual([]);
    expect(parsed.meta.delimiter).toBe(';');
    expect(parsed.data).toEqual([
      { Data: '10/12/2026', Tipo: 'Despesa', Valor: '10,00', 'Descrição': 'Almoço; sobremesa', Categoria: 'Alimentação', Banco: 'Nubank', Status: 'Efetuada' },
      { Data: '10/12/2026', Tipo: 'Receita', Valor: '1234,56', 'Descrição': 'Linha 1\nLinha 2', Categoria: 'Alimentação', Banco: '', Status: 'Pendente' },
      { Data: '10/12/2026', Tipo: 'Despesa', Valor: '10,00', 'Descrição': '"Tudo" entre aspas', Categoria: '', Banco: 'Nubank', Status: 'Efetuada' }
    ]);
  });
});

describe('filterTransactions', () => {
  const { filterTransactions } = require('../../src/core/statement');
  const list = [
    tx({ description: 'Pão de Açúcar', occurredOn: '2026-12-01', categoryId: 'c1', category: { id: 'c1', name: 'Alimentação' }, bankId: 'b1', bank: { id: 'b1', name: 'Nubank' } }),
    tx({ description: 'Uber', occurredOn: '2026-12-10', categoryId: 'c2', category: { id: 'c2', name: 'Transporte' }, bankId: 'b2', bank: { id: 'b2', name: 'Itaú' }, status: 0 }),
    tx({ description: 'Salário', occurredOn: '2026-12-20', transactionType: 'receita', categoryId: 'c3', category: { id: 'c3', name: 'Salário' }, bankId: null, bank: null })
  ];
  const ids = (filters) => filterTransactions(list, filters).map((t) => t.description);

  it('sem filtros, devolve tudo', () => {
    expect(ids({})).toEqual(['Pão de Açúcar', 'Uber', 'Salário']);
    expect(ids({ bankId: null, categoryId: '', status: 'all', search: '  ', start: '', end: undefined })).toHaveLength(3);
  });

  it('busca na descrição, na categoria e no banco, sem acentos nem maiúsculas', () => {
    expect(ids({ search: 'acucar' })).toEqual(['Pão de Açúcar']);
    expect(ids({ search: 'TRANSPORTE' })).toEqual(['Uber']);
    expect(ids({ search: 'itau' })).toEqual(['Uber']);
    expect(ids({ search: 'xyz' })).toEqual([]);
  });

  it('período inclusivo, com início ou fim sozinhos', () => {
    expect(ids({ start: '2026-12-10', end: '2026-12-20' })).toEqual(['Uber', 'Salário']);
    expect(ids({ start: '2026-12-11' })).toEqual(['Salário']);
    expect(ids({ end: '2026-12-01' })).toEqual(['Pão de Açúcar']);
  });

  it('banco, categoria e status, combinados com a busca', () => {
    expect(ids({ bankId: 'b1' })).toEqual(['Pão de Açúcar']);
    expect(ids({ categoryId: 'c3' })).toEqual(['Salário']);
    expect(ids({ status: '0' })).toEqual(['Uber']);
    expect(ids({ status: 1, search: 'a' })).toEqual(['Pão de Açúcar', 'Salário']);
  });
});

describe('matchesSearch e sameName', () => {
  const { matchesSearch, sameName } = require('../../src/core/text');
  it('ignora acentos, maiúsculas e espaços repetidos', () => {
    expect(matchesSearch('Farmácia  São João', 'sao joao')).toBe(true);
    expect(matchesSearch('Farmácia', '')).toBe(true);
    expect(sameName(' Alimentação ', 'alimentacao')).toBe(true);
    expect(sameName('Lazer', 'Lazeres')).toBe(false);
  });
});
