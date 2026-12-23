import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// A paleta do gráfico de pizza fica em src/pages/Charts.jsx. Antes, ela repetia cores
// (#FF6384 três vezes, #4BC0C0 duas) e categorias diferentes saíam com a mesma cor.
const source = readFileSync(join(__dirname, '..', '..', 'src', 'pages', 'Charts.jsx'), 'utf8');
const colorsOf = (name) => {
  const match = source.match(new RegExp(`const ${name} = \\[([^\\]]*)\\]`));
  return match ? [...match[1].matchAll(/'(#[0-9a-fA-F]{6})'/g)].map((m) => m[1].toLowerCase()) : null;
};

describe('cores dos gráficos', () => {
  it('a paleta da pizza tem 8 cores, todas diferentes', () => {
    const colors = colorsOf('PIE_COLORS');
    expect(colors).toHaveLength(8);
    expect(new Set(colors).size).toBe(8);
  });

  it('a cor de "Outros" não é nenhuma das 8', () => {
    const other = (source.match(/const OTHER_COLOR = '(#[0-9a-fA-F]{6})'/) || [])[1];
    expect(other).toBeDefined();
    expect(colorsOf('PIE_COLORS')).not.toContain(other.toLowerCase());
  });

  it('o gráfico usa no máximo 8 fatias (o resto vai para "Outros")', () => {
    expect(source).toMatch(/pieSlices\(expensesByCategory\(/);
  });

  it('a data do PDF dos gráficos não passa por new Date() (fuso horário)', () => {
    expect(source).not.toMatch(/new Date\(startDate\)|new Date\(endDate\)/);
    expect(source).toMatch(/formatDateBR\(startDate\)/);
  });
});
