/**
 * Cálculo de saldos. As somas são feitas em centavos inteiros e convertidas para
 * reais só no fim, evitando o erro de arredondamento de somar reais em ponto
 * flutuante. Faz parte do core: JavaScript puro, usado pelas telas.
 *
 * As transações e os bancos estão no formato que o back-end devolve às telas
 * (valores em reais: `amount`, `balance`).
 */
const { toCents, fromCents } = require('./money');

const isEffective = (tx) => Number(tx.status) === 1;
const signedCents = (tx) => (toCents(tx.amount) || 0) * (tx.transactionType === 'receita' ? 1 : -1);

/**
 * Saldo atual de um banco: saldo inicial + transações efetuadas vinculadas a ele.
 * @returns {number} em reais
 */
function bankBalance(bank, transactions) {
  let cents = toCents(bank.balance) || 0;
  for (const tx of transactions) {
    if (tx.bankId === bank.id && isEffective(tx)) cents += signedCents(tx);
  }
  return fromCents(cents);
}

/**
 * Saldo total: saldos iniciais dos bancos ativos + transações efetuadas, exceto as
 * vinculadas a bancos inativos (transações sem banco entram).
 * @returns {number} em reais
 */
function totalBalance(banks, transactions) {
  let cents = 0;
  for (const bank of banks) {
    if (bank.isActive) cents += toCents(bank.balance) || 0;
  }
  for (const tx of transactions) {
    if (tx.status !== undefined && !isEffective(tx)) continue;
    if (tx.bank && !tx.bank.isActive) continue;
    cents += signedCents(tx);
  }
  return fromCents(cents);
}

module.exports = { bankBalance, totalBalance };
