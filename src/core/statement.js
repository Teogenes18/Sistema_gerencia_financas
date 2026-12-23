/**
 * Extrato para exportação (PDF e CSV): período, ordem, totais e o arquivo CSV.
 *
 * - Datas comparadas como texto AAAA-MM-DD (sem fuso horário), como em reports.js.
 * - Somas em centavos inteiros.
 * - Totais só com transações efetuadas (status 1), como nos saldos; as
 *   pendentes aparecem na lista, mas ficam fora dos totais.
 *
 * Faz parte do core: JavaScript puro, usado pelas telas.
 */
const { toCents, fromCents } = require('./money');
const { isValidDate } = require('./validation');
const { matchesSearch } = require('./text');

/**
 * Filtros do extrato. Cada critério vazio (null, undefined, '' ou 'all') não filtra.
 * - search: procura na descrição, na categoria e no banco, sem diferenciar acentos
 *   nem maiúsculas.
 * - start/end: período inclusivo (AAAA-MM-DD); pode vir só um dos dois.
 */
function filterTransactions(transactions, { bankId, categoryId, status, search, start, end } = {}) {
  const blank = (v) => v === null || v === undefined || v === '' || v === 'all';
  return transactions.filter((tx) => {
    if (!blank(bankId) && (tx.bankId ?? (tx.bank && tx.bank.id)) !== bankId) return false;
    if (!blank(categoryId) && (tx.categoryId ?? (tx.category && tx.category.id)) !== categoryId) return false;
    if (!blank(status) && Number(tx.status) !== Number(status)) return false;
    if (!blank(start) && !(tx.occurredOn >= start)) return false;
    if (!blank(end) && !(tx.occurredOn <= end)) return false;
    if (!blank(search)) {
      const text = [tx.description, tx.category && tx.category.name, tx.bank && tx.bank.name].filter(Boolean).join(' ');
      if (!matchesSearch(text, search)) return false;
    }
    return true;
  });
}

/** Transações entre start e end, inclusive. Período inválido devolve lista vazia. */
function filterByPeriod(transactions, { start, end }) {
  if (!isValidDate(start) || !isValidDate(end) || start > end) return [];
  return transactions.filter((tx) => isValidDate(tx.occurredOn) && tx.occurredOn >= start && tx.occurredOn <= end);
}

/**
 * Período que cobre todas as transações: da data mais antiga à mais recente.
 * Sem nenhuma data válida, devolve null.
 */
function fullPeriod(transactions) {
  const dates = transactions.map((tx) => tx.occurredOn).filter(isValidDate).sort();
  return dates.length ? { start: dates[0], end: dates[dates.length - 1] } : null;
}

/** Nova lista da mais antiga para a mais recente (no mesmo dia, pela ordem de lançamento). Não altera a original. */
function sortChronologically(transactions) {
  const key = (tx) => `${tx.occurredOn || ''}|${tx.createdAt ? new Date(tx.createdAt).toISOString() : ''}`;
  return [...transactions].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}

/**
 * Totais do extrato, em reais.
 * @returns {{ income: number, expense: number, result: number, count: number, pendingCount: number }}
 */
function statementSummary(transactions) {
  let income = 0;
  let expense = 0;
  let pendingCount = 0;
  for (const tx of transactions) {
    if (tx.status !== 1) {
      pendingCount += 1;
      continue;
    }
    const value = toCents(tx.amount) || 0;
    if (tx.transactionType === 'receita') income += value;
    else expense += value;
  }
  return {
    income: fromCents(income),
    expense: fromCents(expense),
    result: fromCents(income - expense),
    count: transactions.length,
    pendingCount
  };
}

/** '2026-12-05' → '05/12/2026'. Texto que não é data volta como veio. */
function formatDateBR(date) {
  return isValidDate(date) ? date.split('-').reverse().join('/') : String(date || '');
}

/** 1234.5 → '1234,50' (sem separador de milhar, para planilhas e para a importação). */
function formatAmountBR(amount) {
  const cents = toCents(amount) || 0;
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')}`;
}

const CSV_SEPARATOR = ';';
const CSV_HEADERS = ['Data', 'Tipo', 'Valor', 'Descrição', 'Categoria', 'Banco', 'Status'];

/**
 * Um campo do CSV entre aspas, com aspas internas dobradas (RFC 4180).
 * Texto que começa com = + - @ ou tabulação ganha um apóstrofo na frente: sem
 * isso, o Excel e o LibreOffice o executariam como fórmula (injeção de CSV).
 * Descrições podem vir de extratos de banco importados, então não são confiáveis.
 */
function csvField(value, { text = true } = {}) {
  let s = value === null || value === undefined ? '' : String(value);
  if (text && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/**
 * CSV no padrão das planilhas em português: separador ";", vírgula decimal,
 * datas DD/MM/AAAA e quebras de linha CRLF. O BOM (﻿) que faz o Excel
 * reconhecer os acentos é acrescentado por quem grava o arquivo.
 */
function toCsv(transactions) {
  const rows = transactions.map((tx) => [
    csvField(formatDateBR(tx.occurredOn), { text: false }),
    csvField(tx.transactionType === 'receita' ? 'Receita' : 'Despesa'),
    csvField(formatAmountBR(tx.amount), { text: false }),
    csvField(tx.description || ''),
    csvField((tx.category && tx.category.name) || ''),
    csvField((tx.bank && tx.bank.name) || ''),
    csvField(tx.status === 1 ? 'Efetuada' : 'Pendente')
  ]);
  return [CSV_HEADERS.map((h) => csvField(h)), ...rows].map((row) => row.join(CSV_SEPARATOR)).join('\r\n');
}

module.exports = {
  filterTransactions,
  filterByPeriod,
  fullPeriod,
  sortChronologically,
  statementSummary,
  formatDateBR,
  formatAmountBR,
  toCsv,
  CSV_SEPARATOR,
  CSV_HEADERS
};
