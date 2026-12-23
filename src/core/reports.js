/**
 * Dados dos gráficos (despesas por categoria, totais diários e acumulados).
 *
 * - Somas em centavos inteiros, convertidas para reais só no fim.
 * - Datas comparadas como texto AAAA-MM-DD: como o formato tem largura fixa, a
 *   ordem alfabética é a ordem cronológica, sem nenhuma conversão de fuso horário.
 * - Só transações efetuadas (status 1) entram.
 *
 * Faz parte do core: JavaScript puro, usado pelas telas.
 */
const { toCents, fromCents } = require('./money');
const { isValidDate } = require('./validation');

const isEffective = (tx) => tx.status === 1;
const cents = (tx) => toCents(tx.amount) || 0;

function validPeriod(start, end) {
  return isValidDate(start) && isValidDate(end) && start <= end;
}

const inPeriod = (tx, start, end) => isValidDate(tx.occurredOn) && tx.occurredOn >= start && tx.occurredOn <= end;

/** Próximo dia, em AAAA-MM-DD (calculado em UTC, sem horário de verão). */
function nextDay(date) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

/**
 * Despesas efetuadas no período, somadas por nome de categoria, na ordem em que
 * cada categoria aparece nas transações.
 * @returns {{ name: string, value: number }[]} valores em reais
 */
function expensesByCategory(transactions, { start, end }) {
  if (!validPeriod(start, end)) return [];
  const totals = new Map();
  for (const tx of transactions) {
    if (tx.transactionType !== 'despesa' || !isEffective(tx) || !inPeriod(tx, start, end)) continue;
    const name = (tx.category && tx.category.name) || 'Sem categoria';
    totals.set(name, (totals.get(name) || 0) + cents(tx));
  }
  return [...totals].map(([name, total]) => ({ name, value: fromCents(total) }));
}

/**
 * Fatias do gráfico de pizza: da maior para a menor. Com mais de `max` itens, os
 * menores se juntam em "Outros" (as primeiras `max - 1` continuam separadas), para
 * que cada fatia tenha uma cor própria da paleta. Somas em centavos.
 * @returns {{ name: string, value: number, isOther?: true }[]}
 */
function pieSlices(items, max = 8) {
  const sorted = [...items].sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, 'pt-BR'));
  if (sorted.length <= max) return sorted;
  const kept = sorted.slice(0, max - 1);
  const rest = sorted.slice(max - 1);
  const otherCents = rest.reduce((total, item) => total + (toCents(item.value) || 0), 0);
  return [...kept, { name: 'Outros', value: fromCents(otherCents), isOther: true }];
}

/** Soma dos valores de uma lista como a de expensesByCategory, em reais. */
function sumValues(items) {
  return fromCents(items.reduce((total, item) => total + (toCents(item.value) || 0), 0));
}

/**
 * Receitas e despesas efetuadas por dia, só nos dias com movimento, em ordem de data.
 * @returns {{ date: string, receita: number, despesa: number }[]} valores em reais
 */
function dailyTotals(transactions, { start, end }) {
  if (!validPeriod(start, end)) return [];
  const days = new Map();
  for (const tx of transactions) {
    if (!isEffective(tx) || !inPeriod(tx, start, end)) continue;
    const day = days.get(tx.occurredOn) || { receita: 0, despesa: 0 };
    day[tx.transactionType === 'receita' ? 'receita' : 'despesa'] += cents(tx);
    days.set(tx.occurredOn, day);
  }
  return [...days.keys()].sort().map((date) => ({
    date,
    receita: fromCents(days.get(date).receita),
    despesa: fromCents(days.get(date).despesa)
  }));
}

/**
 * Receitas e despesas efetuadas acumuladas, dia a dia, do início ao fim do período.
 * O acumulado já começa com tudo o que foi efetuado antes do início do período.
 * @returns {{ date: string, receita: number, despesa: number }[]} valores em reais
 */
function cumulativeTotals(transactions, { start, end }) {
  if (!validPeriod(start, end)) return [];
  const daily = new Map();
  let receita = 0;
  let despesa = 0;

  for (const tx of transactions) {
    if (!isEffective(tx) || !isValidDate(tx.occurredOn) || tx.occurredOn > end) continue;
    const isIncome = tx.transactionType === 'receita';
    if (tx.occurredOn < start) {
      if (isIncome) receita += cents(tx);
      else despesa += cents(tx);
      continue;
    }
    const day = daily.get(tx.occurredOn) || { receita: 0, despesa: 0 };
    day[isIncome ? 'receita' : 'despesa'] += cents(tx);
    daily.set(tx.occurredOn, day);
  }

  const series = [];
  for (let date = start; date <= end; date = nextDay(date)) {
    const day = daily.get(date);
    if (day) {
      receita += day.receita;
      despesa += day.despesa;
    }
    series.push({ date, receita: fromCents(receita), despesa: fromCents(despesa) });
  }
  return series;
}

module.exports = { expensesByCategory, pieSlices, sumValues, dailyTotals, cumulativeTotals, nextDay };
