// Monta o que vai para o GitHub Pages (dist-pages/).
//
//   node scripts/pages.mjs --site   (no fim do npm run build:site)
//     junta ao site a página 404 (dist-404/, gerada com o endereço completo, porque o GitHub
//     Pages a mostra em qualquer pasta) e os arquivos de site/static/ (a imagem de
//     compartilhamento e o mapa do site), sem trocar os nomes;
//   node scripts/pages.mjs          (no fim do npm run build:pages)
//     põe a versão web do app (dist-web/) em app/.
//
//   https://teogenes18.github.io/Sistema_gerencia_financas/      → o site (site/)
//   https://teogenes18.github.io/Sistema_gerencia_financas/app/  → o app (dist-web/)
import { cpSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const pages = resolve('dist-pages');
const need = (dir, command) => {
  if (!existsSync(resolve(dir, dir.endsWith('dist-404') ? '404.html' : 'index.html'))) throw new Error(`${dir} não existe: rode ${command} antes.`);
};

if (process.argv.includes('--site')) {
  need(pages, 'npm run build:site');
  need(resolve('dist-404'), 'npm run build:site');
  cpSync(resolve('dist-404'), pages, { recursive: true });
  cpSync(resolve('site', 'static'), pages, { recursive: true });
  console.log('Página 404 e arquivos de site/static/ juntados ao site.');
} else {
  need(pages, 'npm run build:site');
  need(resolve('dist-web'), 'npm run build:web');
  cpSync(resolve('dist-web'), resolve(pages, 'app'), { recursive: true });
  console.log('Site em dist-pages/ e app em dist-pages/app/.');
}
