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

/**
 * Valor monetário escrito por uma pessoa, um banco ou uma planilha.
 *
 * Aceita "1.234,56", "1234,56", "1234.56", "1,234.56", "R$ 50", "-50,00",
 * "50,00-" e "(50,00)" (negativo, como em extratos contábeis). Números também.
 * Com vírgula e ponto, o que aparece por último é o separador decimal. Só com
 * ponto, "1.234" (grupos de três) é milhar; "12.5" é decimal.
 *
 * Usado pela importação e pelos campos de valor das telas: quem digita "1.250,00"
 * quer mil duzentos e cinquenta reais, não R$ 1,25.
 *
 * @returns {{ cents: number, negative: boolean } | null} cents sempre positivo (zero vale);
 *   null se não for um valor válido ou se tiver mais de 2 casas decimais
 */
function parseMoneyText(value) {
  if (typeof value === 'number') {
    const cents = toCents(value);
    if (cents === null || Math.abs(value * 100 - cents) > 1e-6) return null;
    return { cents: Math.abs(cents), negative: cents < 0 };
  }
  if (typeof value !== 'string') return null;

  let text = value.replace(/[\s\u00a0]/g, '').replace(/^R\$/i, '');
  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1);
  }
  if (/^[-−]/.test(text)) {
    negative = !negative;
    text = text.slice(1);
  } else if (/[-−]$/.test(text)) {
    negative = !negative;
    text = text.slice(0, -1);
  } else if (/^\+/.test(text)) {
    text = text.slice(1);
  }
  text = text.replace(/^R\$/i, '');
  if (!/^[\d.,]+$/.test(text) || !/\d/.test(text)) return null;

  const lastComma = text.lastIndexOf(',');
  const lastDot = text.lastIndexOf('.');
  let integer;
  let decimals = '';
  if (lastComma >= 0 && lastDot >= 0) {
    const decimalSep = lastComma > lastDot ? ',' : '.';
    const thousandSep = decimalSep === ',' ? '.' : ',';
    const [int, dec, extra] = text.split(decimalSep);
    // A parte inteira usa o outro separador só entre grupos de três: "1.234.567".
    const grouped = thousandSep === '.' ? /^\d{1,3}(\.\d{3})+$/ : /^\d{1,3}(,\d{3})+$/;
    if (extra !== undefined || !grouped.test(int)) return null;
    integer = int.split(thousandSep).join('');
    decimals = dec;
  } else if (lastComma >= 0) {
    const parts = text.split(',');
    if (parts.length !== 2) return null;
    [integer, decimals] = parts;
  } else if (lastDot >= 0) {
    if (/^\d{1,3}(\.\d{3})+$/.test(text)) {
      integer = text.split('.').join('');
    } else {
      const parts = text.split('.');
      if (parts.length !== 2) return null;
      [integer, decimals] = parts;
    }
  } else {
    integer = text;
  }

  if (!/^\d+$/.test(integer || '0') || !/^\d{0,2}$/.test(decimals)) return null;
  const cents = Number(integer || '0') * 100 + Number((decimals + '00').slice(0, 2));
  if (!Number.isSafeInteger(cents)) return null;
  return { cents, negative };
}

/**
 * Valor digitado num campo do app, em reais (negativo se começar com "-").
 * @returns {number|null} null se o texto estiver vazio ou não for um valor
 */
function parseMoneyInput(value) {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const parsed = parseMoneyText(typeof value === 'number' ? value : String(value));
  if (!parsed) return null;
  return fromCents(parsed.negative ? -parsed.cents : parsed.cents);
}

/** Um valor em reais como a pessoa digitaria no campo: 1250.5 → "1250,50". */
function formatMoneyInput(value) {
  const cents = toCents(value);
  if (cents === null) return '';
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')}`;
}

module.exports = { toCents, fromCents, parseMoneyText, parseMoneyInput, formatMoneyInput };
