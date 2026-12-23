/**
 * Leitura das linhas de um CSV de importação, no formato dos bancos e planilhas
 * brasileiros. Usada pela tela (pré-visualização e conciliação) e pelo back-end
 * (que é quem decide). Faz parte do core: JavaScript puro, sem dependências.
 */
const { isValidDate, validateTransaction, DESCRIPTION_MAX_LENGTH } = require('./validation');
const { toCents, fromCents } = require('./money');

/** Máximo de linhas por importação, para a tela e o banco não travarem. */
const IMPORT_MAX_ROWS = 10000;

/** Minúsculas, sem acentos e sem espaços nas pontas: "Saída " → "saida". */
const simplify = (text) =>
  String(text === null || text === undefined ? '' : text)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

/**
 * Valor monetário escrito por uma pessoa, um banco ou uma planilha.
 *
 * Aceita "1.234,56", "1234,56", "1234.56", "1,234.56", "R$ 50", "-50,00",
 * "50,00-" e "(50,00)" (negativo, como em extratos contábeis). Números também.
 * Com vírgula e ponto, o que aparece por último é o separador decimal. Só com
 * ponto, "1.234" (grupos de três) é milhar; "12.5" é decimal.
 *
 * @returns {{ cents: number, negative: boolean } | null} cents sempre positivo;
 *   null se não for um valor válido, se for zero ou se tiver mais de 2 casas decimais
 */
function parseAmount(value) {
  if (typeof value === 'number') {
    const cents = toCents(value);
    if (cents === null || cents === 0 || Math.abs(value * 100 - cents) > 1e-6) return null;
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
  if (!Number.isSafeInteger(cents) || cents === 0) return null;
  return { cents, negative };
}

/**
 * Data de um extrato: "15/02/2026", "15-02-2026", "15.02.2026", "15/02/26" (20xx),
 * "2026-02-15" ou "2026-02-15T10:30:00".
 * @returns {string | null} AAAA-MM-DD, ou null se a data não existir no calendário
 */
function parseDate(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  let match = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/);
  if (match) {
    const iso = `${match[1]}-${match[2]}-${match[3]}`;
    return isValidDate(iso) ? iso : null;
  }
  match = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (!match) return null;
  const [, d, m, y] = match;
  const year = y.length === 2 ? `20${y}` : y;
  const iso = `${year}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  return isValidDate(iso) ? iso : null;
}

/** Nomes de coluna aceitos (comparados sem acentos e sem maiúsculas). */
const COLUMN_ALIASES = {
  amount: ['valor', 'amount', 'value', 'quantia', 'montante'],
  description: ['descricao', 'description', 'descri', 'desc', 'historico', 'title', 'titulo', 'lancamento'],
  transactionType: ['tipo', 'transactiontype', 'type', 'tipotransa', 'natureza'],
  occurredOn: ['data', 'occurredon', 'date', 'dataocorrencia', 'data lancamento', 'data do lancamento'],
  categoryId: ['categoria', 'categoryid', 'category'],
  status: ['status', 'situacao']
};

/**
 * Pega de uma linha lida do CSV (objeto coluna → texto) os campos que a
 * importação usa, reconhecendo as colunas pelo nome em português ou inglês.
 */
function mapImportColumns(record) {
  const columns = Object.keys(record || {});
  const mapped = {};
  for (const [field, aliases] of Object.entries(COLUMN_ALIASES)) {
    const column = columns.find((c) => aliases.includes(simplify(c)));
    mapped[field] = column === undefined ? '' : record[column];
  }
  return mapped;
}

const INCOME = ['receita', 'income', 'entrada', 'renda', 'ganho', 'credito', 'c'];
const EXPENSE = ['despesa', 'expense', 'saida', 'gasto', 'custo', 'debito', 'd'];

/** @returns {'receita' | 'despesa' | null} */
function parseTransactionType(value) {
  const text = simplify(value);
  if (INCOME.includes(text)) return 'receita';
  if (EXPENSE.includes(text)) return 'despesa';
  return null;
}

/** "Efetuada"/"Pendente" (ou 1/0). Vazio devolve null: quem chama usa o padrão (efetuada). */
function parseStatus(value) {
  if (value === 0 || value === 1) return value;
  const text = simplify(value);
  if (['1', 'efetuada', 'efetuado', 'pago', 'paga', 'realizada', 'concluida'].includes(text)) return 1;
  if (['0', 'pendente', 'agendada', 'agendado', 'a pagar', 'previsto', 'prevista'].includes(text)) return 0;
  return null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Categoria pelo UUID, pelo número antigo (1 a 8, via legacyId) ou pelo nome,
 * sem diferenciar maiúsculas nem acentos ("alimentacao" = "Alimentação").
 * @param {{ id: string, legacyId?: number|null, name: string }[]} categories
 */
function findCategory(value, categories) {
  const text = String(value === null || value === undefined ? '' : value).trim();
  if (!text || !Array.isArray(categories)) return null;
  if (/^\d+$/.test(text)) return categories.find((c) => c.legacyId === Number(text)) || null;
  if (UUID.test(text)) return categories.find((c) => c.id.toLowerCase() === text.toLowerCase()) || null;
  const name = simplify(text);
  return categories.find((c) => simplify(c.name) === name) || null;
}

/**
 * Descrição sem espaços nas pontas. Desfaz a proteção contra fórmulas da
 * exportação: "'=1+1" volta a ser "=1+1" (ver csvField em statement.js).
 */
function cleanDescription(value) {
  const text = String(value === null || value === undefined ? '' : value).trim();
  return /^'[=+\-@\t\r]/.test(text) ? text.slice(1) : text;
}

/**
 * Converte uma linha do arquivo (campos já mapeados pelas colunas) numa transação.
 *
 * O tipo vem da coluna de tipo; sem ela, um valor negativo é despesa. Valor
 * positivo sem tipo fica pendente: em extratos de cartão, positivo é compra,
 * e adivinhar "receita" desequilibraria o saldo sem ninguém perceber.
 *
 * @param {{ amount, transactionType, occurredOn, description, categoryId, status }} raw
 * @returns {{ transaction: object, errors: Record<string, string> }} errors vazio = pronta para importar
 */
function normalizeImportRow(raw, categories) {
  const input = raw || {};
  const amount = parseAmount(input.amount);
  const typeGiven = parseTransactionType(input.transactionType);
  const transactionType = typeGiven || (amount && amount.negative ? 'despesa' : null);
  const occurredOn = parseDate(input.occurredOn);
  const description = cleanDescription(input.description).slice(0, DESCRIPTION_MAX_LENGTH);
  const category = findCategory(input.categoryId, categories);
  const status = parseStatus(input.status);

  const transaction = {
    transactionType,
    amount: amount ? fromCents(amount.cents) : null,
    occurredOn,
    description,
    categoryId: category ? category.id : '',
    status: status === null ? 1 : status
  };

  const errors = {};
  if (!amount) errors.amount = 'Valor inválido.';
  if (!transactionType) {
    errors.transactionType = String(input.transactionType || '').trim()
      ? 'Tipo inválido (use receita ou despesa).'
      : 'Informe se é receita ou despesa.';
  }
  if (!occurredOn) errors.occurredOn = 'Data inválida (use DD/MM/AAAA ou AAAA-MM-DD).';
  if (!description) errors.description = 'A descrição é obrigatória.';
  if (!category) errors.categoryId = String(input.categoryId || '').trim() ? 'Categoria não encontrada.' : 'A categoria é obrigatória.';

  // Rede de segurança: o resultado passa também pela validação comum das transações.
  if (Object.keys(errors).length === 0) {
    const check = validateTransaction(transaction);
    Object.assign(errors, check.errors);
  }
  return { transaction, errors };
}

/**
 * Chave para reconhecer a mesma transação: data, valor, tipo, banco e descrição
 * (sem diferenciar maiúsculas, acentos e espaços repetidos).
 */
function duplicateKey(tx) {
  const description = simplify(tx.description).replace(/\s+/g, ' ');
  return [tx.occurredOn, toCents(tx.amount), tx.transactionType, tx.bankId || '', description].join('|');
}

/**
 * Quais linhas novas já existem. Conta as ocorrências: se o arquivo tem dois
 * cafés iguais no mesmo dia e já há um gravado, só o segundo é novo.
 * @returns {number[]} índices (em `incoming`) das linhas que já existem
 */
function findDuplicates(incoming, existing) {
  const available = new Map();
  for (const tx of existing) {
    const key = duplicateKey(tx);
    available.set(key, (available.get(key) || 0) + 1);
  }
  const duplicates = [];
  incoming.forEach((tx, index) => {
    const key = duplicateKey(tx);
    const count = available.get(key) || 0;
    if (count > 0) {
      duplicates.push(index);
      available.set(key, count - 1);
    }
  });
  return duplicates;
}

module.exports = {
  IMPORT_MAX_ROWS,
  COLUMN_ALIASES,
  mapImportColumns,
  parseAmount,
  parseDate,
  parseTransactionType,
  parseStatus,
  findCategory,
  cleanDescription,
  normalizeImportRow,
  duplicateKey,
  findDuplicates
};
