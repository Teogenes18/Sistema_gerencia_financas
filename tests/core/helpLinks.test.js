import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { CONTACT_EMAIL, HELP_LINKS, helpLink } = require('../../src/core/helpLinks');
const root = path.join(__dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

describe('links de ajuda', () => {
  it('só abrem o e-mail do projeto, o repositório e o site', () => {
    for (const url of Object.values(HELP_LINKS)) {
      expect(
        url.startsWith(`mailto:${CONTACT_EMAIL}`) ||
          url.startsWith('https://github.com/Teogenes18/Sistema_gerencia_financas/') ||
          url.startsWith('https://teogenes18.github.io/Sistema_gerencia_financas/'),
        url
      ).toBe(true);
    }
  });

  it('um nome desconhecido não vira endereço (nem os nomes herdados de objetos)', () => {
    expect(helpLink('contato')).toBe(HELP_LINKS.contato);
    for (const name of ['https://exemplo.com', 'constructor', 'toString', '__proto__', '', undefined]) expect(helpLink(name)).toBeNull();
  });

  it('o e-mail é o mesmo do site (site/projeto.json)', () => {
    expect(JSON.parse(read('site/projeto.json')).contato).toBe(CONTACT_EMAIL);
  });

  it('os formulários de problema e de sugestão existem no GitHub', () => {
    for (const name of ['problema', 'sugestao']) {
      const template = HELP_LINKS[name].match(/template=([a-z]+\.yml)$/)[1];
      expect(fs.existsSync(path.join(root, '.github/ISSUE_TEMPLATE', template)), template).toBe(true);
    }
  });

  it('no desktop, o processo principal só abre links da lista (shell.openExternal só no canal de ajuda)', () => {
    const main = read('main.js');
    expect(main.match(/shell\.openExternal\(/g)).toHaveLength(1);
    const handler = main.slice(main.indexOf("handle('openHelpLink'"), main.indexOf("handle('registerUser'"));
    expect(handler).toMatch(/const url = helpLink\(name\);\s*\n\s*if \(!url\) return/);
    expect(handler).toContain('shell.openExternal(url)');
  });
});
