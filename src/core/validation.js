/**
 * Validação das transações, usada pelo back-end (que é quem decide) e disponível
 * para as telas. Faz parte do core: JavaScript puro, sem dependências.
 */
const { toCents } = require('./money');

const TRANSACTION_TYPES = ['receita', 'despesa'];
const TRANSACTION_STATUSES = [0, 1]; // 0 = pendente, 1 = efetuada
const DESCRIPTION_MAX_LENGTH = 255;

/** Data no formato AAAA-MM-DD que existe no calendário (recusa 2026-02-30). */
function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

const isBlank = (value) => value === null || value === undefined || String(value).trim() === '';

const RULES = {
  transactionType: (v) => (TRANSACTION_TYPES.includes(v) ? null : 'Tipo de transação inválido (use "receita" ou "despesa").'),
  amount: (v) => {
    const cents = toCents(v);
    if (cents === null) return 'Informe um valor numérico.';
    if (cents <= 0) return 'O valor deve ser maior que zero.';
    return null;
  },
  occurredOn: (v) => (isValidDate(v) ? null : 'Data inválida (use o formato AAAA-MM-DD).'),
  description: (v) => {
    if (isBlank(v)) return 'A descrição é obrigatória.';
    if (String(v).trim().length > DESCRIPTION_MAX_LENGTH) {
      return `A descrição deve ter no máximo ${DESCRIPTION_MAX_LENGTH} caracteres.`;
    }
    return null;
  },
  categoryId: (v) => (isBlank(v) ? 'A categoria é obrigatória.' : null),
  status: (v) => (TRANSACTION_STATUSES.includes(v) ? null : 'Status inválido (use 1 para efetuada ou 0 para pendente).')
};

const REQUIRED = ['transactionType', 'amount', 'occurredOn', 'description', 'categoryId'];

/**
 * Valida os dados de uma transação.
 *
 * - Na criação, todos os campos de REQUIRED são obrigatórios; status é opcional.
 * - Com { partial: true } (edição), só os campos enviados são validados.
 *
 * @returns {{ valid: boolean, errors: Record<string, string>, message: string | null }}
 *   `message` é o primeiro erro, pronto para mostrar na tela.
 */
function validateTransaction(input, { partial = false } = {}) {
  const data = input || {};
  const errors = {};

  for (const [field, rule] of Object.entries(RULES)) {
    const present = data[field] !== undefined;
    if (!present && (partial || !REQUIRED.includes(field))) continue;
    const error = rule(data[field]);
    if (error) errors[field] = error;
  }

  const messages = Object.values(errors);
  return { valid: messages.length === 0, errors, message: messages[0] || null };
}

module.exports = {
  TRANSACTION_TYPES,
  TRANSACTION_STATUSES,
  DESCRIPTION_MAX_LENGTH,
  isValidDate,
  validateTransaction
};
