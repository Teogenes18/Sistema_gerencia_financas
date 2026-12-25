// Prepara o site oficial para o build (npm run build:site): copia site/ para .site-build/ e
// troca os blocos marcados nas páginas por conteúdo gerado na hora:
// - <!-- downloads:inicio/fim -->: os downloads da última versão publicada (site-release.mjs);
// - <!-- equipe:inicio/fim --> e <!-- equipe-menu:inicio/fim -->: a seção "Equipe", só com
//   quem autorizou (site/equipe.json). Sem ninguém, a seção e o item do menu não aparecem;
// - <!-- contato:inicio/fim -->: o contato do projeto (site/projeto.json), na Política de
//   Privacidade e nos Termos de Uso.
//
// O site não tem scripts (a CSP proíbe): todo o conteúdo entra no HTML aqui, no build.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fetchLatest, parseSums, renderComingSoon, renderDownloads } from './site-release.mjs';

export const CONTRIBUTORS = 'https://github.com/Teogenes18/Sistema_gerencia_financas/graphs/contributors';

const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** Troca o bloco entre <!-- nome:inicio --> e <!-- nome:fim --> (os marcadores saem junto). */
export function replaceBlock(html, name, content) {
  const start = `<!-- ${name}:inicio -->`;
  const end = `<!-- ${name}:fim -->`;
  const a = html.indexOf(start);
  const b = html.indexOf(end);
  if (a < 0 || b < a) throw new Error(`Marcadores "${name}" não encontrados.`);
  return html.slice(0, a) + content + html.slice(b + end.length);
}

/**
 * Confere os integrantes de site/equipe.json. Só entra quem tem autorizacao: true.
 * @returns {{ nome: string, funcao?: string, github?: string, linkedin?: string, foto?: string }[]}
 */
export function validateTeam(data, { photoExists = () => true } = {}) {
  const list = Array.isArray(data && data.integrantes) ? data.integrantes : [];
  return list.map((p, i) => {
    const where = `site/equipe.json, integrante ${i + 1}`;
    if (!p || typeof p.nome !== 'string' || !p.nome.trim()) throw new Error(`${where}: falta o nome.`);
    if (p.autorizacao !== true) throw new Error(`${where} (${p.nome}): sem a autorização ("autorizacao": true), a pessoa não pode aparecer no site.`);
    if (p.github && !/^[A-Za-z0-9-]{1,39}$/.test(p.github)) throw new Error(`${where}: usuário do GitHub inválido.`);
    if (p.linkedin && !/^https:\/\/(www\.)?linkedin\.com\/in\/[A-Za-z0-9_-]+\/?$/.test(p.linkedin)) throw new Error(`${where}: o LinkedIn precisa ser um endereço https://www.linkedin.com/in/...`);
    if (p.foto && (!/^[a-z0-9-]+\.(png|jpg|jpeg|webp)$/.test(p.foto) || !photoExists(p.foto))) throw new Error(`${where}: a foto precisa estar em site/img/equipe/ com um nome simples (ex.: maria.jpg).`);
    if (p.foto && p.autorizacaoFoto !== true) throw new Error(`${where}: a foto só entra com "autorizacaoFoto": true.`);
    return { nome: p.nome.trim(), funcao: p.funcao, github: p.github, linkedin: p.linkedin, foto: p.foto };
  });
}

const initials = (name) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .filter((_, i, all) => i === 0 || i === all.length - 1)
    .join('')
    .toUpperCase();

/** A seção "Equipe" (vazia se ninguém autorizou). */
export function renderTeam(people) {
  if (!people.length) return '';
  const cards = people
    .map((p) => {
      const photo = p.foto
        ? `<img class="pessoa__foto" src="./img/equipe/${escape(p.foto)}" alt="Foto de ${escape(p.nome)}" width="96" height="96">`
        : `<span class="pessoa__iniciais" aria-hidden="true">${escape(initials(p.nome))}</span>`;
      const links = [
        p.github ? `<li><a href="https://github.com/${escape(p.github)}">GitHub<span class="so-leitor"> de ${escape(p.nome)}</span></a></li>` : '',
        p.linkedin ? `<li><a href="${escape(p.linkedin)}">LinkedIn<span class="so-leitor"> de ${escape(p.nome)}</span></a></li>` : ''
      ].join('');
      return `<li class="cartao pessoa">
              ${photo}
              <h3>${escape(p.nome)}</h3>
              ${p.funcao ? `<p>${escape(p.funcao)}</p>` : ''}
              ${links ? `<ul class="pessoa__links">${links}</ul>` : ''}
            </li>`;
    })
    .join('\n            ');
  return `<section id="equipe" class="secao secao--clara" aria-labelledby="equipe-titulo">
        <div class="largura">
          <h2 id="equipe-titulo">Quem faz o app</h2>
          <ul class="cartoes cartoes--equipe">
            ${cards}
          </ul>
          <p class="equipe__mais"><a href="${CONTRIBUTORS}">Veja todos os colaboradores no GitHub</a></p>
        </div>
      </section>`;
}

/** O contato do projeto (ou o aviso de que ele ainda vai ser publicado). */
export function renderContact(email, { kind }) {
  const lead = kind === 'termos' ? 'Dúvidas sobre estes termos' : 'Para os pedidos acima e para dúvidas';
  if (!email) return `<p>${lead}: o e-mail de contato do projeto será publicado aqui antes do lançamento do app.</p>`;
  if (!/^[^@\s"<>]+@[^@\s"<>]+\.[a-z]{2,}$/i.test(email)) throw new Error('site/projeto.json: o contato precisa ser um e-mail.');
  return `<p>${lead}: escreva para <a href="mailto:${escape(email)}">${escape(email)}</a>. A equipe responde em até 15 dias, como manda a LGPD.</p>`;
}

const isCli = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname.replace(/^\/([a-zA-Z]:)/, '$1'));
if (isCli) {
  const out = resolve('.site-build');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  cpSync(resolve('site'), out, { recursive: true });
  const readJson = (file) => JSON.parse(readFileSync(resolve('site', file), 'utf8'));
  const page = (name) => resolve(out, name);
  const edit = (name, fn) => writeFileSync(page(name), fn(readFileSync(page(name), 'utf8')));

  // Downloads.
  let downloads = renderComingSoon();
  let message = 'nenhuma versão publicada: downloads "Em breve"';
  try {
    const latest = await fetchLatest();
    if (latest) {
      downloads = renderDownloads(latest.release, parseSums(latest.sums));
      message = `downloads da versão ${latest.release.tag_name}`;
    }
  } catch (error) {
    // Sem internet ou com a API fora do ar, o build continua, com "Em breve".
    if (process.env.CI) throw error; // no GitHub, melhor falhar do que publicar o site sem os downloads
    message = `não foi possível consultar as versões (${error.message}): downloads "Em breve"`;
  }

  // Equipe.
  const team = validateTeam(readJson('equipe.json'), { photoExists: (f) => existsSync(resolve('site', 'img', 'equipe', f)) });
  const menuItem = team.length ? '<li><a href="#equipe">Equipe</a></li>' : '';

  edit('index.html', (html) =>
    replaceBlock(replaceBlock(replaceBlock(html, 'downloads', downloads), 'equipe', renderTeam(team)), 'equipe-menu', menuItem)
  );

  // Contato.
  const { contato } = readJson('projeto.json');
  edit('privacidade.html', (html) => replaceBlock(html, 'contato', renderContact(contato, { kind: 'privacidade' })));
  edit('termos.html', (html) => replaceBlock(html, 'contato', renderContact(contato, { kind: 'termos' })));

  console.log(`Site preparado em .site-build/: ${message}; equipe: ${team.length} pessoa(s); contato: ${contato || 'ainda não definido'}.`);
}
