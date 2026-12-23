import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { isValidDate, validateTransaction } = require('../../src/core/validation');

const valid = {
  transactionType: 'despesa',
  amount: 45.9,
  occurredOn: '2026-01-10',
  description: 'Mercado',
  categoryId: 'cb64ec7d-51fc-4204-b1bd-1fc0312f4103'
};

describe('isValidDate', () => {
  it.each(['2026-01-10', '2024-02-29', '2026-12-31'])('aceita %s', (date) => {
    expect(isValidDate(date)).toBe(true);
  });

  it.each(['2026-02-30', '2025-02-29', '2026-13-01', '2026-00-10', '10/01/2026', '2026-1-10', '', null, 20260110])(
    'recusa %s',
    (date) => {
      expect(isValidDate(date)).toBe(false);
    }
  );
});

describe('validateTransaction', () => {
  it('aceita uma transação completa', () => {
    expect(validateTransaction(valid)).toEqual({ valid: true, errors: {}, message: null });
  });

  it.each([
    ['tipo inválido', { transactionType: 'xyz' }, 'transactionType'],
    ['valor negativo', { amount: -10 }, 'amount'],
    ['valor zero', { amount: 0 }, 'amount'],
    ['valor menor que um centavo', { amount: 0.004 }, 'amount'],
    ['valor não numérico', { amount: 'abc' }, 'amount'],
    ['data inexistente', { occurredOn: '2026-02-30' }, 'occurredOn'],
    ['data no formato brasileiro', { occurredOn: '10/01/2026' }, 'occurredOn'],
    ['descrição vazia', { description: '   ' }, 'description'],
    ['descrição longa demais', { description: 'x'.repeat(256) }, 'description'],
    ['sem categoria', { categoryId: '' }, 'categoryId'],
    ['status inválido', { status: 2 }, 'status']
  ])('recusa %s', (_caso, override, field) => {
    const result = validateTransaction({ ...valid, ...override });
    expect(result.valid).toBe(false);
    expect(Object.keys(result.errors)).toEqual([field]);
    expect(result.message).toBe(result.errors[field]);
  });

  it('exige todos os campos obrigatórios na criação', () => {
    const result = validateTransaction({});
    expect(Object.keys(result.errors).sort()).toEqual(
      ['amount', 'categoryId', 'description', 'occurredOn', 'transactionType'].sort()
    );
  });

  it('aceita status 0 (pendente) e 1 (efetuada)', () => {
    expect(validateTransaction({ ...valid, status: 0 }).valid).toBe(true);
    expect(validateTransaction({ ...valid, status: 1 }).valid).toBe(true);
  });

  it('na edição (partial), valida só os campos enviados', () => {
    expect(validateTransaction({ description: 'Feira' }, { partial: true }).valid).toBe(true);
    expect(validateTransaction({ amount: -1 }, { partial: true }).errors).toHaveProperty('amount');
    expect(validateTransaction({}, { partial: true }).valid).toBe(true);
  });
});
