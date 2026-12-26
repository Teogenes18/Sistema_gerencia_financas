import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { TOKENS } from '../../src/theme/tokens';
import { buildPolicy } from '../../scripts/csp.mjs';

// O site oficial (site/): a página publicada na raiz do GitHub Pages, com o app em app/.
const root = path.join(__dirname, '..', '..');
const html = fs.readFileSync(path.join(root, 'site', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'site', 'site.css'), 'utf8');
const cssVar = (name) => (css.match(new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{6})`)) || [])[1]?.toUpperCase();

describe('site oficial', () => {
  it('tem idioma, título, descrição, viewport e ícone', () => {
    expect(html).toMatch(/<html lang="pt-br">/);
    expect(html).toMatch(/<title>Gerenciador de Finanças[^<]*<\/title>/);
    expect(html).toMatch(/<meta name="description" content="[^"]{50,}">/);
    expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">');
    expect(html).toContain('<link rel="icon" type="image/svg+xml" href="../assets/logo.svg">');
  });

  it('é só HTML e CSS: nenhum script', () => {
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/\son[a-z]+="/i); // nada de onclick=...
  });

  it('um único h1, e os títulos não pulam níveis', () => {
    const levels = [...html.matchAll(/<h([1-6])\b/g)].map((m) => Number(m[1]));
    expect(levels.filter((l) => l === 1)).toHaveLength(1);
    levels.reduce((prev, level) => {
      expect(level - prev).toBeLessThanOrEqual(1);
      return level;
    });
  });

  it('toda imagem tem texto alternativo (vazio só nas decorativas, como a logo ao lado do nome)', () => {
    const images = [...html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
    expect(images.length).toBeGreaterThan(3);
    for (const img of images) expect(img).toMatch(/\balt="[^"]*"/);
    const screenshots = images.filter((img) => img.includes('./img/'));
    for (const img of screenshots) expect(img).toMatch(/alt="[^"]{30,}"/);
  });

  it('os links do app apontam para app/ e as seções do menu existem', () => {
    expect(html).toContain('href="./app/"');
    for (const [, id] of html.matchAll(/<a href="#([a-z-]+)">/g)) expect(html).toContain(`id="${id}"`);
  });

  it('"Colaboradores" abre o GitHub com o período inteiro, e não só os últimos 3 meses', () => {
    // Sem o ?all=1, o GitHub mostra só quem fez commit nos últimos 3 meses, e quem ajudou
    // antes some da lista.
    const links = [...html.matchAll(/href="([^"]*graphs\/contributors[^"]*)"/g)].map((m) => m[1]);
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(link).toBe('https://github.com/Teogenes18/Sistema_gerencia_financas/graphs/contributors?all=1');
  });

  it('as imagens das capturas existem', () => {
    for (const [, src] of html.matchAll(/src="\.\/img\/([^"]+)"/g)) {
      expect(fs.existsSync(path.join(root, 'site', 'img', src)), src).toBe(true);
    }
  });

  it('as cores do site são as do app (src/theme/tokens.js)', () => {
    const t = TOKENS.light;
    expect(cssVar('fundo')).toBe(t.background);
    expect(cssVar('destaque')).toBe(t.hero);
    expect(cssVar('destaque-suave')).toBe(t.heroMuted);
    expect(cssVar('principal')).toBe(t.primary);
    expect(cssVar('texto')).toBe(t.text);
    expect(cssVar('texto-2')).toBe(t.muted);
    expect(cssVar('tinta')).toBe(t.accentInk);
    expect(cssVar('suave')).toBe(t.accentSoft);
  });

  it('a CSP do site não permite script nem conexão', () => {
    const policy = buildPolicy([], { site: true });
    expect(policy).toContain("script-src 'none'");
    expect(policy).toContain("connect-src 'none'");
    expect(policy).not.toContain('unsafe-inline');
  });
});
