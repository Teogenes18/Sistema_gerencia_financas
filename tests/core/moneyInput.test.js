import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { parseMoneyInput, formatMoneyInput, parseMoneyText } = require('../../src/core/money');
const { parseAmount } = require('../../src/core/importing');
const { contar } = require('../../src/core/text');

/**
 * Os campos de valor das telas (src/components/MoneyField.jsx). No teste simulado com
 * pessoas, "1.250,00" num campo numérico do navegador virava R$ 1,25 sem nenhum aviso.
 */
describe('valor digitado num campo do app', () => {
  it('entende o jeito brasileiro, com ponto de milhar e vírgula', () => {
    expect(parseMoneyInput('1.250,00')).toBe(1250);
    expect(parseMoneyInput('3.500,00')).toBe(3500);
    expect(parseMoneyInput('1.234.567,89')).toBe(1234567.89);
    expect(parseMoneyInput('45,90')).toBe(45.9);
    expect(parseMoneyInput('1250,5')).toBe(1250.5);
    expect(parseMoneyInput('R$ 1.250,00')).toBe(1250);
    expect(parseMoneyInput(' 12 ')).toBe(12);
  });

  it('também aceita o ponto como decimal, como num teclado em inglês', () => {
    expect(parseMoneyInput('45.90')).toBe(45.9);
    expect(parseMoneyInput('1250.50')).toBe(1250.5);
    expect(parseMoneyInput('1,250.00')).toBe(1250);
    // Só com ponto e grupos de três, é milhar: "1.250" é mil duzentos e cinquenta.
    expect(parseMoneyInput('1.250')).toBe(1250);
  });

  it('saldo pode ser zero ou negativo', () => {
    expect(parseMoneyInput('0')).toBe(0);
    expect(parseMoneyInput('0,00')).toBe(0);
    expect(parseMoneyInput('-50,00')).toBe(-50);
    expect(parseMoneyInput('-1.250,00')).toBe(-1250);
  });

  it('recusa o que não é um valor, em vez de adivinhar', () => {
    for (const text of ['', '   ', 'abc', '12,345', '1,2,3', '1.25.0', '10,999', null, undefined]) {
      expect(parseMoneyInput(text)).toBeNull();
    }
  });

  it('mostra o valor para editar do jeito que a pessoa digitaria', () => {
    expect(formatMoneyInput(1250.5)).toBe('1250,50');
    expect(formatMoneyInput(45.9)).toBe('45,90');
    expect(formatMoneyInput(0)).toBe('0,00');
    expect(formatMoneyInput(-3.07)).toBe('-3,07');
    expect(formatMoneyInput(null)).toBe('');
    // Ida e volta sem perder centavos.
    for (const value of [0.01, 0.1, 19.99, 1234.56, 1000000]) expect(parseMoneyInput(formatMoneyInput(value))).toBe(value);
  });

  it('a importação usa a mesma leitura, mas recusa o zero (linhas de saldo do extrato)', () => {
    expect(parseMoneyText('0,00')).toEqual({ cents: 0, negative: false });
    expect(parseAmount('0,00')).toBeNull();
    expect(parseAmount('-45.90')).toEqual({ cents: 4590, negative: true });
    expect(parseAmount('1.234,56')).toEqual({ cents: 123456, negative: false });
  });
});

describe('quantidades nas mensagens', () => {
  it('singular só para 1; 0 vai no plural, como em português', () => {
    expect(contar(1, 'transação', 'transações')).toBe('1 transação');
    expect(contar(2, 'transação', 'transações')).toBe('2 transações');
    expect(contar(0, 'banco', 'bancos')).toBe('0 bancos');
  });
});
