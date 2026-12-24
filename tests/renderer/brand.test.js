import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { TOKENS } from '../../src/theme/tokens';

// A logo (assets/logo*.svg) e os ícones gerados dela por scripts/brand-assets.cjs.
const root = path.join(__dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(root, file));
const text = (file) => read(file).toString('utf8');
const HERO = TOKENS.light.hero;

/** Largura e altura de um PNG (cabeçalho IHDR). */
function pngSize(buffer) {
  expect(buffer.subarray(1, 4).toString('ascii')).toBe('PNG');
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

describe('logo', () => {
  it.each(['assets/logo.svg', 'assets/logo-marca.svg', 'assets/logo-uma-cor.svg'])('%s: SVG com tamanho próprio e nome para leitores de tela', (file) => {
    const svg = text(file);
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="512" height="512" viewBox="0 0 100 100"/);
    expect(svg).toContain('aria-label="Gerenciador de Finanças"');
    expect(svg.trim().endsWith('</svg>')).toBe(true);
  });

  it('a logo usa o azul-petróleo do tema e a moeda como a de R$ 1: anel dourado e centro prateado', () => {
    const svg = text('assets/logo.svg');
    expect(svg).toContain(`fill="${HERO}"`);
    // A face da moeda: a elipse de fora (anel) é dourada, e a de dentro (onde fica o valor), prateada.
    const faces = [...svg.matchAll(/<ellipse [^>]*fill="(#[0-9A-Fa-f]{6})"/g)].map((m) => m[1].toUpperCase());
    expect(faces).toEqual(['#E8B83A', '#D7DDE3']);
    expect(text('assets/logo-marca.svg')).not.toContain('<rect width="100" height="100"'); // sem o fundo
  });

  it('o script dos ícones usa o mesmo azul-petróleo do tema', () => {
    expect(text('scripts/brand-assets.cjs')).toContain(`const BACKGROUND = '${HERO}'`);
  });

  it('a logo antiga saiu do projeto', () => {
    expect(fs.existsSync(path.join(root, 'assets/logo.png'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'assets/logo.ico'))).toBe(false);
    const sources = ['src/components/BrandMark.jsx', 'index.html', 'electron-builder.yml', 'main.js'].map(text).join('\n');
    expect(sources).not.toMatch(/logo\.png|logo\.ico/);
  });
});

describe('ícones gerados da logo', () => {
  it('ícone do Windows (icon.ico) com as imagens de 16 a 256 px', () => {
    const ico = read('assets/icon.ico');
    expect(ico.readUInt16LE(2)).toBe(1);
    const count = ico.readUInt16LE(4);
    const sizes = [];
    for (let i = 0; i < count; i++) sizes.push(ico.readUInt8(6 + i * 16) || 256);
    expect(sizes).toEqual([16, 24, 32, 48, 64, 128, 256]);
  });

  it('icon.png de 512 px e o atalho do celular de 180 px', () => {
    expect(pngSize(read('assets/icon.png'))).toEqual({ width: 512, height: 512 });
    expect(pngSize(read('assets/apple-touch-icon.png'))).toEqual({ width: 180, height: 180 });
  });

  it('Android: fundo do ícone adaptativo em azul-petróleo e ícones em todas as densidades', () => {
    expect(text('android/app/src/main/res/values/ic_launcher_background.xml')).toContain(`>${HERO}</color>`);
    const sizes = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
    for (const [density, size] of Object.entries(sizes)) {
      const dir = `android/app/src/main/res/mipmap-${density}`;
      expect(pngSize(read(`${dir}/ic_launcher.png`))).toEqual({ width: size, height: size });
      expect(pngSize(read(`${dir}/ic_launcher_round.png`))).toEqual({ width: size, height: size });
      expect(pngSize(read(`${dir}/ic_launcher_foreground.png`)).width).toBe(Math.round((size / 48) * 108));
    }
  });

  it('o site tem o ícone da aba e o nome certo na aba', () => {
    const html = text('index.html');
    expect(html).toContain('<link rel="icon" type="image/svg+xml" href="./assets/logo.svg">');
    expect(html).toContain('<link rel="apple-touch-icon" href="./assets/apple-touch-icon.png">');
    expect(html).toContain('<title>Gerenciador de Finanças</title>');
  });
});
