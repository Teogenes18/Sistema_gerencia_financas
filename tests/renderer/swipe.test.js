import { describe, it, expect } from 'vitest';
import { swipeDirection, swipeOffset, swipeOutcome, SWIPE_DECIDE_PX, SWIPE_DELETE_PX, SWIPE_MAX_PX } from '../../src/components/swipe.js';

/** O gesto de deslizar uma transação para a esquerda (excluir) no extrato do celular. */
describe('deslizar para excluir', () => {
  it('só decide a direção depois de o dedo andar um pouco', () => {
    expect(swipeDirection(3, 2)).toBeNull();
    expect(swipeDirection(-(SWIPE_DECIDE_PX + 1), 2)).toBe('horizontal');
    expect(swipeDirection(4, SWIPE_DECIDE_PX + 5)).toBe('vertical');
  });

  it('rolar a lista na vertical nunca exclui', () => {
    expect(swipeOutcome(-200, 300, 'vertical')).toBe('cancel');
  });

  it('a linha só anda para a esquerda, e até um limite', () => {
    expect(swipeOffset(50)).toBe(0);
    expect(swipeOffset(-40)).toBe(-40);
    expect(swipeOffset(-500)).toBe(-SWIPE_MAX_PX);
  });

  it('deslizar bastante para a esquerda pede a exclusão; pouco, volta ao lugar', () => {
    expect(swipeOutcome(-SWIPE_DELETE_PX, 3, 'horizontal')).toBe('delete');
    expect(swipeOutcome(-(SWIPE_DELETE_PX - 1), 3, 'horizontal')).toBe('cancel');
    expect(swipeOutcome(SWIPE_DELETE_PX * 2, 3, 'horizontal')).toBe('cancel');
  });

  it('um toque sem arrastar abre a transação', () => {
    expect(swipeOutcome(2, 1, null)).toBe('tap');
    expect(swipeOutcome(0, 0, null)).toBe('tap');
  });
});
