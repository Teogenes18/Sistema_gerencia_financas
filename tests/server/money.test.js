import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { toCents, fromCents } = require('../../src/server/money');

describe('toCents', () => {
  it.each([
    [45.9, 4590],
    [0.29, 29],
    [1.15, 115],
    [0.1 + 0.2, 30],
    [1234.56, 123456],
    [-86.92, -8692],
    [100, 10000],
    [0, 0]
  ])('converte %s reais em %s centavos', (reais, cents) => {
    expect(toCents(reais)).toBe(cents);
  });

  it('aceita texto com ponto decimal', () => {
    expect(toCents('12.50')).toBe(1250);
  });

  it('nunca devolve -0', () => {
    expect(Object.is(toCents(-0.001), 0)).toBe(true);
  });

  it.each([[null], [undefined], [''], ['abc'], [NaN], [Infinity]])('devolve null para %s', (value) => {
    expect(toCents(value)).toBeNull();
  });
});

describe('fromCents', () => {
  it('converte centavos em reais', () => {
    expect(fromCents(4590)).toBe(45.9);
    expect(fromCents(-8692)).toBe(-86.92);
    expect(fromCents(0)).toBe(0);
  });

  it('preserva null', () => {
    expect(fromCents(null)).toBeNull();
  });

  it('ida e volta mantém o valor digitado', () => {
    for (const value of [45.9, 387.42, 0.29, 1.15, 1234.56, -86.92]) {
      expect(fromCents(toCents(value))).toBe(value);
    }
  });
});
