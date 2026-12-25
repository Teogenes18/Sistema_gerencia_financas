import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * O workflow que publica a versão web no GitHub Pages (.github/workflows/web.yml) só
 * roda no GitHub. Este teste confere, no próprio arquivo, o que não pode se perder.
 */
const root = path.resolve(__dirname, '../..');
const workflow = fs.readFileSync(path.join(root, '.github/workflows/web.yml'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

describe('publicação da versão web (GitHub Pages)', () => {
  it('publica a cada mudança na main (e sob demanda), nunca de outra branch', () => {
    expect(workflow).toMatch(/push:\s*\n\s*branches: \[main\]/);
    expect(workflow).toMatch(/workflow_dispatch:/);
    expect(workflow).not.toMatch(/pull_request/);
  });

  it('só roda no repositório do projeto, e só a publicação escreve no Pages', () => {
    expect(workflow).toMatch(/if: github\.repository == 'Teogenes18\/Sistema_gerencia_financas'/);
    expect(workflow).toMatch(/^permissions:\s*\n\s*contents: read/m);
    const deploy = workflow.slice(workflow.indexOf('  deploy:'));
    const build = workflow.slice(workflow.indexOf('  build:'), workflow.indexOf('  deploy:'));
    expect(deploy).toMatch(/pages: write/);
    expect(deploy).toMatch(/id-token: write/);
    expect(build).not.toMatch(/pages: write|id-token: write/);
    expect(deploy).toMatch(/needs: build/);
  });

  it('instala exatamente o package-lock e roda os testes antes de publicar', () => {
    const steps = ['run: npm ci', 'run: npm test', 'run: npm run build:pages', 'upload-pages-artifact'];
    const positions = steps.map((step) => workflow.indexOf(step));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(workflow).toMatch(/path: dist-pages/);
  });

  it('não usa o cache de dependências num workflow que publica o site', () => {
    expect(workflow).not.toMatch(/cache: npm|actions\/cache/);
  });

  it('nenhuma chave secreta no workflow', () => {
    expect(workflow).not.toMatch(/sb_secret_|service_role|secrets\./);
  });

  it('o build da web grava a CSP da web e o config.json do site', () => {
    expect(pkg.scripts['build:web']).toMatch(/csp\.mjs dist-web\/index\.html --web/);
    expect(pkg.scripts['build:web']).toMatch(/web-config\.mjs/);
    // O site oficial na raiz e o app em app/ (scripts/pages.mjs).
    expect(pkg.scripts['build:pages']).toMatch(/build:site.*build:web.*pages\.mjs/);
    expect(pkg.scripts['build:site']).toMatch(/csp\.mjs dist-pages\/index\.html .*--site/);
  });
});
