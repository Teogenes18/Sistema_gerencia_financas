import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Antes, a paleta da pizza repetia cores (#FF6384 três vezes, #4BC0C0 duas) e categorias
// diferentes saíam com a mesma cor. Hoje ela fica em src/theme/tokens.js (theme.test.js).
const source = readFileSync(join(__dirname, '..', '..', 'src', 'pages', 'Charts.jsx'), 'utf8');

describe('cores dos gráficos', () => {
  // As cores (claro e escuro) ficam em src/theme/tokens.js; a paleta é conferida em theme.test.js.
  it('o gráfico usa as cores do tema, e não cores fixas no arquivo', () => {
    expect(source).toMatch(/CHART_COLORS\[mode\]/);
    expect(source).not.toMatch(/const PIE_COLORS = /);
    expect(source).not.toMatch(/'#ffffff'|"#ffffff"|'#fff'/);
  });

  it('o gráfico usa no máximo 8 fatias (o resto vai para "Outros")', () => {
    expect(source).toMatch(/pieSlices\(expensesByCategory\(/);
  });

  it('a data do PDF dos gráficos não passa por new Date() (fuso horário)', () => {
    expect(source).not.toMatch(/new Date\(startDate\)|new Date\(endDate\)/);
    expect(source).toMatch(/formatDateBR\(startDate\)/);
  });
});
