/**
 * Valores monetários.
 *
 * No banco, os valores ficam em centavos inteiros (amountCents, balanceCents).
 * Números de ponto flutuante não representam centavos com exatidão
 * (0.1 + 0.2 = 0.30000000000000004), e o erro se acumula em somas: toda soma de
 * dinheiro deve ser feita em centavos, convertendo só no fim.
 *
 * Este módulo faz parte do core: JavaScript puro, usado pelo back-end e pelas telas.
 */

/**
 * Converte reais em centavos inteiros. Arredonda para o centavo mais próximo,
 * afastando-se do zero nos empates, como o ROUND do SQLite usado na migração 0003.
 *
 * @param {number|string} value valor em reais (string aceita apenas com ponto decimal, ex.: "12.50")
 * @returns {number|null} centavos, ou null se o valor não for um número finito
 */
function toCents(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = typeof value === 'string' ? Number(value) : value;
  if (typeof number !== 'number' || !Number.isFinite(number)) return null;

  const cents = Math.sign(number) * Math.round(Math.abs(number) * 100);
  return cents === 0 ? 0 : cents; // evita -0
}

/**
 * Converte centavos inteiros em reais.
 * @param {number|null} cents
 * @returns {number|null}
 */
function fromCents(cents) {
  if (cents === null || cents === undefined) return null;
  return cents / 100;
}

module.exports = { toCents, fromCents };
