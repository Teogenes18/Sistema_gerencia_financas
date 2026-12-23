import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * O core roda no desktop, no navegador e no celular. Por isso só pode usar
 * JavaScript puro e os próprios arquivos: nada de Sequelize, Node (fs, crypto...),
 * Electron ou bibliotecas instaladas.
 */
const coreDir = path.resolve(__dirname, '../../src/core');

function jsFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return jsFiles(full);
    return entry.name.endsWith('.js') ? [full] : [];
  });
}

describe('src/core não depende de plataforma', () => {
  const files = jsFiles(coreDir);

  it('encontra os arquivos do core, inclusive as regras', () => {
    expect(files.some((f) => f.includes(`${path.sep}rules${path.sep}`))).toBe(true);
  });

  it.each(files.map((f) => [path.relative(coreDir, f), f]))('%s só importa arquivos do próprio core', (_name, file) => {
    const source = fs.readFileSync(file, 'utf8');
    const imports = [...source.matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)|from\s+['"]([^'"]+)['"]/g)].map((m) => m[1] || m[2]);
    for (const spec of imports) {
      expect(spec.startsWith('.'), `${spec} não é um arquivo do core`).toBe(true);
      const target = path.resolve(path.dirname(file), spec);
      expect(target.startsWith(coreDir), `${spec} sai de src/core`).toBe(true);
    }
  });
});
