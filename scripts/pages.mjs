// Monta o que vai para o GitHub Pages (dist-pages/): o site oficial na raiz e a versão
// web do app em app/. Roda no fim do npm run build:pages, depois de build:site e build:web.
//
//   https://teogenes18.github.io/Sistema_gerencia_financas/      → o site (site/)
//   https://teogenes18.github.io/Sistema_gerencia_financas/app/  → o app (dist-web/)
import { cpSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const pages = resolve('dist-pages');
const web = resolve('dist-web');
for (const [dir, command] of [[pages, 'npm run build:site'], [web, 'npm run build:web']]) {
  if (!existsSync(resolve(dir, 'index.html'))) throw new Error(`${dir} não existe: rode ${command} antes.`);
}
cpSync(web, resolve(pages, 'app'), { recursive: true });
console.log('Site em dist-pages/ e app em dist-pages/app/.');
