/**
 * Regras do gesto de deslizar uma linha para a esquerda (para excluir), separadas da
 * tela para poderem ser testadas.
 */

/** Distância (px) a partir da qual o dedo "decide" se o gesto é horizontal ou vertical. */
export const SWIPE_DECIDE_PX = 10;
/** Quanto a linha precisa ser arrastada para a esquerda para pedir a exclusão. */
export const SWIPE_DELETE_PX = 80;
/** Até onde a linha acompanha o dedo. */
export const SWIPE_MAX_PX = 120;

/**
 * Durante o movimento: o gesto é horizontal (deslizar a linha), vertical (rolar a
 * lista) ou ainda indefinido?
 * @returns {'horizontal'|'vertical'|null}
 */
export function swipeDirection(dx, dy) {
  if (Math.abs(dx) < SWIPE_DECIDE_PX && Math.abs(dy) < SWIPE_DECIDE_PX) return null;
  return Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
}

/** Deslocamento da linha (só para a esquerda, até o máximo). */
export function swipeOffset(dx) {
  return Math.max(-SWIPE_MAX_PX, Math.min(0, dx));
}

/**
 * Ao soltar o dedo: o que fazer?
 * @returns {'delete'|'tap'|'cancel'} delete = pedir a exclusão; tap = toque simples (abrir);
 *   cancel = voltar a linha ao lugar
 */
export function swipeOutcome(dx, dy, direction) {
  if (direction === 'horizontal') return dx <= -SWIPE_DELETE_PX ? 'delete' : 'cancel';
  if (direction === null && Math.abs(dx) < SWIPE_DECIDE_PX && Math.abs(dy) < SWIPE_DECIDE_PX) return 'tap';
  return 'cancel';
}
