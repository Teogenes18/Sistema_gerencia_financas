import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { bankBalance, totalBalance } = require('../../src/core/balance');
const { expensesByCategory, sumValues, dailyTotals, cumulativeTotals, nextDay } = require('../../src/core/reports');

const tx = (overrides) => ({
  transactionType: 'despesa',
  amount: 10,
  occurredOn: '2026-01-10',
  status: 1,
  bankId: 'b1',
  bank: { id: 'b1', isActive: true },
  category: { id: 'c1', name: 'Alimentação' },
  ...overrides
});

describe('bankBalance', () => {
  it('soma ao saldo inicial só as transações efetuadas do próprio banco', () => {
    const bank = { id: 'b1', balance: 100 };
    const transactions = [
      tx({ transactionType: 'receita', amount: 50 }),
      tx({ amount: 30 }),
      tx({ amount: 999, status: 0 }), // pendente
      tx({ amount: 999, bankId: 'b2' }) // outro banco
    ];
    expect(bankBalance(bank, transactions)).toBe(120);
  });

  it('soma em centavos: 0,10 + 0,20 dá exatamente 0,30', () => {
    const bank = { id: 'b1', balance: 0 };
    const transactions = [tx({ transactionType: 'receita', amount: 0.1 }), tx({ transactionType: 'receita', amount: 0.2 })];
    expect(bankBalance(bank, transactions)).toBe(0.3);
  });
});

describe('totalBalance', () => {
  it('soma os saldos iniciais dos bancos ativos e as transações efetuadas', () => {
    const banks = [
      { id: 'b1', balance: 1000, isActive: true },
      { id: 'b2', balance: 500, isActive: false }
    ];
    const transactions = [
      tx({ amount: 100 }),
      tx({ transactionType: 'receita', amount: 40, bankId: null, bank: null }), // sem banco: entra
      tx({ amount: 999, bankId: 'b2', bank: { id: 'b2', isActive: false } }), // banco inativo: não entra
      tx({ amount: 999, status: 0 }) // pendente: não entra
    ];
    expect(totalBalance(banks, transactions)).toBe(940);
  });

  it('dez lançamentos de 0,10 somam exatamente 1,00', () => {
    const transactions = Array.from({ length: 10 }, () => tx({ transactionType: 'receita', amount: 0.1, bankId: null, bank: null }));
    expect(totalBalance([], transactions)).toBe(1);
  });
});

describe('relatórios dos gráficos', () => {
  const period = { start: '2026-01-01', end: '2026-01-31' };

  it('despesas por categoria, só efetuadas e no período', () => {
    const transactions = [
      tx({ amount: 100 }),
      tx({ amount: 50, category: { name: 'Lazer' } }),
      tx({ amount: 25 }),
      tx({ amount: 999, status: 0 }),
      tx({ amount: 999, occurredOn: '2026-02-01' }),
      tx({ amount: 999, transactionType: 'receita' }),
      tx({ amount: 7, category: null })
    ];
    const result = expensesByCategory(transactions, period);
    expect(result).toEqual([
      { name: 'Alimentação', value: 125 },
      { name: 'Lazer', value: 50 },
      { name: 'Sem categoria', value: 7 }
    ]);
    expect(sumValues(result)).toBe(182);
  });

  it('totais diários em ordem de data, só nos dias com movimento', () => {
    const transactions = [
      tx({ occurredOn: '2026-01-15', amount: 30 }),
      tx({ occurredOn: '2026-01-03', transactionType: 'receita', amount: 200 }),
      tx({ occurredOn: '2026-01-15', transactionType: 'receita', amount: 5 })
    ];
    expect(dailyTotals(transactions, period)).toEqual([
      { date: '2026-01-03', receita: 200, despesa: 0 },
      { date: '2026-01-15', receita: 5, despesa: 30 }
    ]);
  });

  it('acumulado dia a dia, já começando com o que veio antes do período', () => {
    const transactions = [
      tx({ occurredOn: '2025-12-20', transactionType: 'receita', amount: 1000 }),
      tx({ occurredOn: '2026-01-02', amount: 100 })
    ];
    const series = cumulativeTotals(transactions, { start: '2026-01-01', end: '2026-01-03' });
    expect(series).toEqual([
      { date: '2026-01-01', receita: 1000, despesa: 0 },
      { date: '2026-01-02', receita: 1000, despesa: 100 },
      { date: '2026-01-03', receita: 1000, despesa: 100 }
    ]);
  });

  it('período inválido ou invertido devolve listas vazias', () => {
    const transactions = [tx({})];
    for (const p of [{ start: '2026-02-01', end: '2026-01-01' }, { start: '', end: '2026-01-01' }]) {
      expect(expensesByCategory(transactions, p)).toEqual([]);
      expect(dailyTotals(transactions, p)).toEqual([]);
      expect(cumulativeTotals(transactions, p)).toEqual([]);
    }
  });

  it('avança os dias corretamente na virada de mês, de ano e no fim do horário de verão', () => {
    expect(nextDay('2026-01-31')).toBe('2026-02-01');
    expect(nextDay('2024-02-28')).toBe('2024-02-29');
    expect(nextDay('2026-12-31')).toBe('2027-01-01');
    expect(nextDay('2018-11-03')).toBe('2018-11-04'); // início do horário de verão no Brasil em 2018
  });
});

/**
 * Equivalência com os cálculos que ficavam nas telas: cópia fiel do código antigo de
 * Home.jsx, Bank.jsx e Charts.jsx, comparada com o core em centenas de cenários
 * aleatórios. Prova que a mudança não altera o resultado, só o arredondamento.
 */
describe('equivalência com os cálculos antigos das telas', () => {
  const old = {
    totalBalance(banks, transactions) {
      const transactionBalance = transactions.reduce((total, t) => {
        if (typeof t.status !== 'undefined' && Number(t.status) !== 1) return total;
        if (t.bank && !t.bank.isActive) return total;
        const amount = Number(t.amount) || 0;
        const signal = t.transactionType === 'receita' ? 1 : -1;
        return total + amount * signal;
      }, 0);
      const bankBalance = banks.reduce((total, b) => (!b.isActive ? total : total + (Number(b.balance) || 0)), 0);
      return transactionBalance + bankBalance;
    },
    bankBalance(bank, transactions) {
      const initial = Number(bank.balance) || 0;
      return (
        initial +
        transactions
          .filter((t) => t.bankId === bank.id && Number(t.status) === 1)
          .reduce((acc, t) => (t.transactionType === 'receita' ? acc + (Number(t.amount) || 0) : acc - (Number(t.amount) || 0)), 0)
      );
    },
    pie(transactions, startDate, endDate) {
      const start = new Date(startDate);
      const end = new Date(endDate);
      if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) return [];
      const byCategory = {};
      transactions
        .filter((t) => {
          const d = new Date(t.occurredOn);
          return !isNaN(d.getTime()) && d >= start && d <= end && t.transactionType === 'despesa' && t.status === 1;
        })
        .forEach((t) => {
          const name = t.category?.name || 'Sem categoria';
          byCategory[name] = (byCategory[name] || 0) + (Number(t.amount) || 0);
        });
      return Object.entries(byCategory).map(([name, value]) => ({ name, value: parseFloat((Number(value) || 0).toFixed(2)) }));
    },
    bar(transactions, startDate, endDate) {
      const start = new Date(startDate);
      const end = new Date(endDate);
      const grouped = {};
      transactions
        .filter((t) => {
          const d = new Date(t.occurredOn);
          return d >= start && d <= end && t.status === 1;
        })
        .forEach((t) => {
          if (!grouped[t.occurredOn]) grouped[t.occurredOn] = { date: t.occurredOn, receita: 0, despesa: 0 };
          if (t.transactionType === 'receita') grouped[t.occurredOn].receita += Number(t.amount);
          else grouped[t.occurredOn].despesa += Number(t.amount);
        });
      return Object.values(grouped)
        .sort((a, b) => new Date(a.date) - new Date(b.date))
        .map((i) => ({ ...i, receita: parseFloat(i.receita.toFixed(2)), despesa: parseFloat(i.despesa.toFixed(2)) }));
    },
    line(transactions, startDate, endDate) {
      const parse = (s) => {
        const [y, m, d] = (s || '').split('-').map(Number);
        return !y || !m || !d ? null : new Date(y, m - 1, d);
      };
      const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const start = parse(startDate);
      const end = parse(endDate);
      if (!start || !end || start > end) return [];
      const valid = transactions
        .filter((t) => t.status === 1 && t.occurredOn)
        .map((t) => ({ ...t, txDate: parse(t.occurredOn) }))
        .filter((t) => t.txDate && t.txDate <= end);
      let r = valid.filter((t) => t.txDate < start && t.transactionType === 'receita').reduce((s, t) => s + Number(t.amount), 0);
      let dsp = valid.filter((t) => t.txDate < start && t.transactionType === 'despesa').reduce((s, t) => s + Number(t.amount), 0);
      const data = [];
      for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        const day = fmt(new Date(d));
        const daily = valid.filter((t) => fmt(t.txDate) === day);
        r += daily.filter((t) => t.transactionType === 'receita').reduce((s, t) => s + Number(t.amount), 0);
        dsp += daily.filter((t) => t.transactionType === 'despesa').reduce((s, t) => s + Number(t.amount), 0);
        data.push({ date: day, receita: parseFloat(r.toFixed(2)), despesa: parseFloat(dsp.toFixed(2)) });
      }
      return data;
    }
  };

  // Gerador pseudoaleatório com semente: os cenários são sempre os mesmos.
  function random(seed) {
    let s = seed;
    return () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
  }

  function scenario(seed) {
    const rnd = random(seed);
    const pick = (list) => list[Math.floor(rnd() * list.length)];
    const banks = ['b1', 'b2', 'b3'].map((id) => ({ id, balance: Math.round(rnd() * 500000) / 100, isActive: rnd() > 0.3 }));
    const transactions = Array.from({ length: 40 }, () => {
      const bank = rnd() > 0.2 ? pick(banks) : null;
      const day = 1 + Math.floor(rnd() * 59); // janeiro e fevereiro
      const date = new Date(Date.UTC(2026, 0, day)).toISOString().slice(0, 10);
      return {
        transactionType: rnd() > 0.4 ? 'despesa' : 'receita',
        amount: Math.round(rnd() * 200000) / 100,
        occurredOn: date,
        status: rnd() > 0.2 ? 1 : 0,
        bankId: bank ? bank.id : null,
        bank: bank ? { id: bank.id, isActive: bank.isActive } : null,
        category: rnd() > 0.1 ? { name: pick(['Alimentação', 'Lazer', 'Conta', 'Saúde']) } : null
      };
    });
    return { banks, transactions };
  }

  it('saldos e gráficos iguais aos de antes em 300 cenários aleatórios', () => {
    const period = { start: '2026-01-10', end: '2026-02-15' };
    for (let seed = 1; seed <= 300; seed++) {
      const { banks, transactions } = scenario(seed);

      // Os cálculos antigos somavam reais em ponto flutuante (erro na 12ª casa decimal);
      // a tela sempre arredondou para centavos ao exibir.
      expect(totalBalance(banks, transactions)).toBeCloseTo(old.totalBalance(banks, transactions), 6);
      for (const bank of banks) {
        expect(bankBalance(bank, transactions)).toBeCloseTo(old.bankBalance(bank, transactions), 6);
      }

      expect(expensesByCategory(transactions, period)).toEqual(old.pie(transactions, period.start, period.end));
      expect(dailyTotals(transactions, period)).toEqual(old.bar(transactions, period.start, period.end));
      expect(cumulativeTotals(transactions, period)).toEqual(old.line(transactions, period.start, period.end));
    }
  });
});

describe('pieSlices', () => {
  const { pieSlices } = require('../../src/core/reports');
  const items = (n) => Array.from({ length: n }, (_, i) => ({ name: `Cat ${String(i + 1).padStart(2, '0')}`, value: (n - i) * 10 + 0.1 }));

  it('ordena da maior para a menor e mantém até 8 fatias como estão', () => {
    const slices = pieSlices([{ name: 'B', value: 5 }, { name: 'A', value: 50 }, { name: 'C', value: 5 }]);
    expect(slices.map((s) => s.name)).toEqual(['A', 'B', 'C']);
    expect(pieSlices(items(8))).toHaveLength(8);
    expect(pieSlices(items(8)).some((s) => s.isOther)).toBe(false);
  });

  it('com mais de 8, junta as menores em "Outros" (7 + Outros), somando em centavos', () => {
    const slices = pieSlices(items(12));
    expect(slices).toHaveLength(8);
    expect(slices.slice(0, 7).map((s) => s.name)).toEqual(['Cat 01', 'Cat 02', 'Cat 03', 'Cat 04', 'Cat 05', 'Cat 06', 'Cat 07']);
    // 50,1 + 40,1 + 30,1 + 20,1 + 10,1 = 150,5 (sem erro de ponto flutuante)
    expect(slices[7]).toEqual({ name: 'Outros', value: 150.5, isOther: true });
  });

  it('o total continua o mesmo depois de agrupar', () => {
    const { sumValues } = require('../../src/core/reports');
    expect(sumValues(pieSlices(items(12)))).toBe(sumValues(items(12)));
  });
});
