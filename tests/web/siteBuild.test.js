import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { renderContact, renderTeam, replaceBlock, validateTeam } from '../../scripts/site-build.mjs';

const root = path.join(__dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const PAGES = ['site/index.html', 'site/privacidade.html', 'site/termos.html'];

describe('seção "Equipe" do site', () => {
  it('sem ninguém autorizado, a seção não aparece', () => {
    expect(validateTeam({ integrantes: [] })).toEqual([]);
    expect(renderTeam([])).toBe('');
  });

  it('só entra quem marcou a autorização', () => {
    expect(() => validateTeam({ integrantes: [{ nome: 'Maria Souza' }] })).toThrow(/autoriza/);
    expect(validateTeam({ integrantes: [{ nome: ' Maria Souza ', autorizacao: true }] })).toEqual([
      { nome: 'Maria Souza', funcao: undefined, github: undefined, linkedin: undefined, foto: undefined }
    ]);
  });

  it('confere os links e a foto', () => {
    const base = { nome: 'Maria', autorizacao: true };
    expect(() => validateTeam({ integrantes: [{ ...base, github: 'maria souza' }] })).toThrow(/GitHub/);
    expect(() => validateTeam({ integrantes: [{ ...base, linkedin: 'https://exemplo.com/maria' }] })).toThrow(/LinkedIn/);
    expect(() => validateTeam({ integrantes: [{ ...base, foto: 'maria.jpg' }] })).toThrow(/autorizacaoFoto/);
    expect(() => validateTeam({ integrantes: [{ ...base, foto: '../segredo.jpg', autorizacaoFoto: true }] })).toThrow(/foto/);
    expect(() => validateTeam({ integrantes: [{ ...base, foto: 'maria.jpg', autorizacaoFoto: true }] }, { photoExists: () => false })).toThrow(/foto/);
  });

  it('mostra nome, função, links com nome para leitor de tela, e iniciais sem foto', () => {
    const html = renderTeam(
      validateTeam({
        integrantes: [
          { nome: 'Maria Souza', funcao: 'Telas e testes', github: 'mariasouza', linkedin: 'https://www.linkedin.com/in/mariasouza', autorizacao: true },
          { nome: 'João <b>', autorizacao: true }
        ]
      })
    );
    expect(html).toContain('id="equipe"');
    expect(html).toContain('<h3>Maria Souza</h3>');
    expect(html).toContain('<p>Telas e testes</p>');
    expect(html).toContain('href="https://github.com/mariasouza">GitHub<span class="so-leitor"> de Maria Souza</span>');
    expect(html).toContain('>MS<');
    expect(html).toContain('João &lt;b&gt;');
    expect(html).toContain('>Veja todos os colaboradores no GitHub</a>');
    expect(html).not.toContain('<b>');
  });

  it('o site/equipe.json do projeto é válido', () => {
    expect(() => validateTeam(JSON.parse(read('site/equipe.json')), { photoExists: (f) => fs.existsSync(path.join(root, 'site/img/equipe', f)) })).not.toThrow();
  });

  it('o formulário do GitHub pede a autorização (obrigatória) e avisa que fica público', () => {
    const form = read('.github/ISSUE_TEMPLATE/equipe.yml');
    expect(form).toMatch(/Autorizo a publicação, no site oficial[^\n]*\n\s*required: true/);
    expect(form).toMatch(/fica público/);
  });
});

describe('contato do projeto', () => {
  it('sem e-mail definido, avisa que ele será publicado antes do lançamento', () => {
    expect(renderContact(null, { kind: 'privacidade' })).toMatch(/será publicado aqui antes do lançamento/);
  });

  it('com e-mail, mostra o link e o prazo da LGPD', () => {
    const html = renderContact('projeto@exemplo.com', { kind: 'privacidade' });
    expect(html).toContain('<a href="mailto:projeto@exemplo.com">projeto@exemplo.com</a>');
    expect(html).toContain('15 dias');
    expect(() => renderContact('não é e-mail', { kind: 'termos' })).toThrow();
  });

  it('o site/projeto.json tem contato nulo ou um e-mail', () => {
    const { contato } = JSON.parse(read('site/projeto.json'));
    expect(contato === null || /@/.test(contato)).toBe(true);
  });
});

describe('páginas do site', () => {
  it.each(PAGES)('%s: idioma, título, descrição, viewport e sem scripts', (file) => {
    const html = read(file);
    expect(html).toMatch(/<html lang="pt-br">/);
    expect(html).toMatch(/<title>[^<]*Gerenciador de Finanças[^<]*<\/title>/);
    expect(html).toMatch(/<meta name="description" content="[^"]{40,}">/);
    expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">');
    expect(html).not.toMatch(/<script/i);
  });

  it('a página inicial tem os marcadores e os links da privacidade e dos termos', () => {
    const html = read('site/index.html');
    for (const name of ['downloads', 'equipe', 'equipe-menu']) expect(html).toContain(`<!-- ${name}:inicio -->`);
    expect(html).toContain('href="./privacidade.html"');
    expect(html).toContain('href="./termos.html"');
    expect(replaceBlock(html, 'equipe', '<p>X</p>')).toContain('<p>X</p>');
  });

  it('a privacidade cita os dados da nuvem, os fornecedores, as cópias de 30 dias e os direitos da LGPD', () => {
    const html = read('site/privacidade.html');
    for (const text of ['LGPD', 'Supabase', 'GitHub', '30 dias', 'exclusão da conta da nuvem', 'ANPD', '<!-- contato:inicio -->']) expect(html).toContain(text);
  });

  it('os termos dizem que a senha da nuvem não é recuperável e que o app não é banco nem conselho financeiro', () => {
    const html = read('site/termos.html');
    expect(html).toMatch(/senha da nuvem não pode ser recuperada/);
    expect(html).toMatch(/não é um banco/);
    expect(html).toMatch(/não dá conselhos financeiros/);
  });

  it('sem um arquivo de licença, o site e o app não dizem "código aberto"', () => {
    const hasLicense = ['LICENSE', 'LICENSE.md', 'LICENSE.txt'].some((f) => fs.existsSync(path.join(root, f)));
    if (hasLicense) return;
    for (const file of [...PAGES, 'src/components/AuthLayout.jsx']) expect(read(file).toLowerCase(), file).not.toContain('código aberto');
  });
});

describe('compartilhamento, buscadores e página 404', () => {
  const BASE = 'https://teogenes18.github.io/Sistema_gerencia_financas/';
  const pngSize = (buffer) => ({ width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) });

  it.each([
    ['site/index.html', ''],
    ['site/privacidade.html', 'privacidade.html'],
    ['site/termos.html', 'termos.html']
  ])('%s: endereço oficial (canonical) e prévia ao compartilhar (Open Graph)', (file, page) => {
    const html = read(file);
    expect(html).toContain(`<link rel="canonical" href="${BASE}${page}">`);
    expect(html).toContain(`<meta property="og:url" content="${BASE}${page}">`);
    expect(html).toContain(`<meta property="og:image" content="${BASE}compartilhar.png">`);
    expect(html).toMatch(/<meta property="og:title" content="[^"]+">/);
    expect(html).toMatch(/<meta property="og:description" content="[^"]{40,}">/);
    expect(html).toMatch(/<meta property="og:image:alt" content="[^"]{20,}">/);
    expect(html).toContain('<meta property="og:locale" content="pt_BR">');
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image">');
  });

  it('a imagem de compartilhamento tem 1200 x 630 px (o tamanho que as redes usam)', () => {
    const image = fs.readFileSync(path.join(root, 'site/static/compartilhar.png'));
    expect(pngSize(image)).toEqual({ width: 1200, height: 630 });
    expect(image.length).toBeLessThan(600 * 1024);
  });

  it('o mapa do site lista as páginas', () => {
    const sitemap = read('site/static/sitemap.xml');
    for (const page of ['', 'privacidade.html', 'termos.html', 'app/']) expect(sitemap).toContain(`<loc>${BASE}${page}</loc>`);
  });

  it('a página 404 não é indexada, não tem scripts e só usa links absolutos', () => {
    const html = read('site/404.html');
    expect(html).toContain('<meta name="robots" content="noindex">');
    expect(html).not.toMatch(/<script/i);
    for (const [, href] of html.matchAll(/<a [^>]*href="([^"]+)"/g)) expect(href.startsWith(BASE)).toBe(true);
    expect(read('package.json')).toMatch(/"publicUrl": "\/Sistema_gerencia_financas\/"/);
  });

  it('as capturas do site são leves (JPEG, até 150 KB cada)', () => {
    for (const [, src] of read('site/index.html').matchAll(/src="\.\/img\/([^"]+)"/g)) {
      expect(src).toMatch(/\.jpg$/);
      expect(fs.statSync(path.join(root, 'site/img', src)).size).toBeLessThan(150 * 1024);
    }
  });
});
