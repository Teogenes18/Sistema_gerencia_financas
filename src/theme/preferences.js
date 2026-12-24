/**
 * Preferências de aparência guardadas neste aparelho (não vão para a nuvem): modo
 * claro ou escuro e "esconder valores". Ficam no armazenamento local do navegador
 * (no desktop, o do Electron), por isso valem para todas as contas deste aparelho.
 */
export const PREFERENCE_KEYS = {
  mode: 'financas.aparencia.modo',
  hideValues: 'financas.aparencia.esconderValores'
};

/** Valor que aparece no lugar do dinheiro quando "esconder valores" está ligado. */
export const HIDDEN_MONEY = 'R$ •••••';

function safeGet(storage, key) {
  try {
    return storage ? storage.getItem(key) : null;
  } catch {
    return null; // armazenamento bloqueado: usa o padrão
  }
}

function safeSet(storage, key, value) {
  try {
    if (storage) storage.setItem(key, value);
  } catch {
    // sem armazenamento, a escolha vale só até fechar o app
  }
}

/** @returns {{ mode: 'light'|'dark', hideValues: boolean }} começa no modo claro e com os valores à mostra */
export function readPreferences(storage) {
  const mode = safeGet(storage, PREFERENCE_KEYS.mode) === 'dark' ? 'dark' : 'light';
  const hideValues = safeGet(storage, PREFERENCE_KEYS.hideValues) === '1';
  return { mode, hideValues };
}

export function savePreferences(storage, { mode, hideValues }) {
  safeSet(storage, PREFERENCE_KEYS.mode, mode === 'dark' ? 'dark' : 'light');
  safeSet(storage, PREFERENCE_KEYS.hideValues, hideValues ? '1' : '0');
}

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/**
 * Formata um valor em reais, ou o esconde.
 * @param {number} value
 * @param {{ hidden?: boolean, sign?: 'none'|'always'|'receita'|'despesa' }} options
 *   sign 'receita'/'despesa' põe "+" ou "-" na frente (como no extrato); 'always' usa o sinal do valor.
 */
export function formatMoney(value, { hidden = false, sign = 'none' } = {}) {
  if (hidden) return HIDDEN_MONEY;
  const amount = Number(value) || 0;
  if (sign === 'receita') return `+ ${currency.format(Math.abs(amount))}`;
  if (sign === 'despesa') return `- ${currency.format(Math.abs(amount))}`;
  if (sign === 'always') return `${amount < 0 ? '-' : '+'} ${currency.format(Math.abs(amount))}`;
  return currency.format(amount);
}
