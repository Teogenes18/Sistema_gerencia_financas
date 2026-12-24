import { describe, it, expect } from 'vitest';
import { TOKENS, CHART_COLORS } from '../../src/theme/tokens';
import { createAppTheme } from '../../src/theme/createAppTheme';
import { HIDDEN_MONEY, PREFERENCE_KEYS, formatMoney, readPreferences, savePreferences } from '../../src/theme/preferences';

// Contraste WCAG 2.x entre duas cores #RRGGBB.
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
// Cor de 'rgba(255, 255, 255, 0.10)' sobre um fundo opaco (as caixas do resumo).
function over(rgba, base) {
  const [r, g, b, a] = rgba.match(/[\d.]+/g).map(Number);
  const mix = (c, i) => Math.round(c * a + parseInt(base.slice(i, i + 2), 16) * (1 - a));
  return `#${[mix(r, 1), mix(g, 3), mix(b, 5)].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}

describe.each(['light', 'dark'])('cores do modo %s', (mode) => {
  const t = TOKENS[mode];
  const theme = createAppTheme(mode);
  const tile = over(t.heroTile, t.hero);

  // Texto: pelo menos 4,5:1 (WCAG AA) sobre o fundo em que aparece.
  it.each([
    ['texto sobre o fundo', t.text, t.background],
    ['texto sobre os cartões', t.text, t.surface],
    ['texto secundário sobre os cartões', t.muted, t.surface],
    ['texto secundário sobre o fundo', t.muted, t.background],
    ['texto do resumo', t.heroText, t.hero],
    ['rótulos do resumo', t.heroMuted, t.hero],
    ['valores nas caixas do resumo', t.heroText, tile],
    ['rótulos nas caixas do resumo', t.heroMuted, tile],
    ['botão principal', t.onPrimary, t.primary],
    ['cor principal como texto (botões de texto)', t.primary, t.surface],
    ['item ativo do menu', t.accentInk, t.accentSoft],
    ['links', t.accentInk, t.surface],
    ['receitas', t.income, t.surface],
    ['despesas', t.expense, t.surface],
    ['aviso "Pendente"', t.pendingInk, t.pendingBg],
    ['botão de aviso (ex.: Restaurar e substituir)', theme.palette.warning.contrastText, t.warning],
    ['chip de saldo positivo', theme.palette.success.contrastText, t.income],
    ['chip de saldo negativo', theme.palette.error.contrastText, t.expense],
    ['botão de informação', theme.palette.info.contrastText, t.info]
  ])('%s: contraste de pelo menos 4,5:1', (_, fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  // Bordas dos campos e cores dos gráficos: pelo menos 3:1 (componentes gráficos).
  it('borda dos campos: pelo menos 3:1 sobre o cartão e sobre o fundo do campo', () => {
    expect(contrast(t.inputBorder, t.surface)).toBeGreaterThanOrEqual(3);
    expect(contrast(t.inputBorder, t.surfaceAlt)).toBeGreaterThanOrEqual(3);
  });

  it('receitas e despesas dos gráficos: pelo menos 3:1 sobre o cartão', () => {
    expect(contrast(CHART_COLORS[mode].income, t.surface)).toBeGreaterThanOrEqual(3);
    expect(contrast(CHART_COLORS[mode].expense, t.surface)).toBeGreaterThanOrEqual(3);
  });

  it('o tema do MUI usa as cores do modo', () => {
    expect(theme.palette.mode).toBe(mode);
    expect(theme.palette.background.default).toBe(t.background);
    expect(theme.palette.primary.main).toBe(t.primary);
    expect(theme.palette.app.hero).toBe(t.hero);
  });
});

describe('paleta dos gráficos', () => {
  it.each(['light', 'dark'])('modo %s: 8 cores diferentes na pizza, e "Outros" fora delas', (mode) => {
    const { pie, other } = CHART_COLORS[mode];
    expect(pie).toHaveLength(8);
    expect(new Set(pie.map((c) => c.toLowerCase())).size).toBe(8);
    expect(pie.map((c) => c.toLowerCase())).not.toContain(other.toLowerCase());
  });

  it('as cores da pizza no escuro têm pelo menos 3:1 sobre o cartão escuro', () => {
    for (const color of CHART_COLORS.dark.pie) expect(contrast(color, TOKENS.dark.surface)).toBeGreaterThanOrEqual(3);
  });
});

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = String(v);
    },
    data
  };
}

describe('preferências de aparência', () => {
  it('começa no modo claro, com os valores à mostra', () => {
    expect(readPreferences(memoryStorage())).toEqual({ mode: 'light', hideValues: false });
    expect(readPreferences(null)).toEqual({ mode: 'light', hideValues: false });
  });

  it('guarda e lê o modo escuro e o "esconder valores"', () => {
    const storage = memoryStorage();
    savePreferences(storage, { mode: 'dark', hideValues: true });
    expect(storage.data[PREFERENCE_KEYS.mode]).toBe('dark');
    expect(readPreferences(storage)).toEqual({ mode: 'dark', hideValues: true });
    savePreferences(storage, { mode: 'light', hideValues: false });
    expect(readPreferences(storage)).toEqual({ mode: 'light', hideValues: false });
  });

  it('um valor estranho guardado volta ao padrão', () => {
    expect(readPreferences(memoryStorage({ [PREFERENCE_KEYS.mode]: 'roxo', [PREFERENCE_KEYS.hideValues]: 'sim' }))).toEqual({
      mode: 'light',
      hideValues: false
    });
  });

  it('armazenamento bloqueado não derruba o app', () => {
    const blocked = {
      getItem: () => {
        throw new Error('bloqueado');
      },
      setItem: () => {
        throw new Error('bloqueado');
      }
    };
    expect(readPreferences(blocked)).toEqual({ mode: 'light', hideValues: false });
    expect(() => savePreferences(blocked, { mode: 'dark', hideValues: true })).not.toThrow();
  });
});

describe('valores em reais', () => {
  const plain = (text) => text.replace(/\s/g, ' ');

  it('formata como no extrato, com o sinal da receita ou da despesa', () => {
    expect(plain(formatMoney(1234.5))).toBe('R$ 1.234,50');
    expect(plain(formatMoney(50, { sign: 'receita' }))).toBe('+ R$ 50,00');
    expect(plain(formatMoney(50, { sign: 'despesa' }))).toBe('- R$ 50,00');
    expect(plain(formatMoney(-20, { sign: 'always' }))).toBe('- R$ 20,00');
  });

  it('com "esconder valores", nenhum número aparece', () => {
    for (const sign of ['none', 'receita', 'despesa', 'always']) {
      const text = formatMoney(4413.18, { hidden: true, sign });
      expect(text).toBe(HIDDEN_MONEY);
      expect(text).not.toMatch(/\d/);
    }
  });
});
