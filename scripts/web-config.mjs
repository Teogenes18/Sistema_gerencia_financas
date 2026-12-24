// Grava o config.json da versão web (dist-web/config.json): o projeto da nuvem que o
// site usa. Roda sozinho no npm run build:web.
//
// O site lê esse arquivo ao abrir (src/platform/web/runtime.js). Com ele no lugar, o
// navegador não registra um erro 404, e quem publica o site pode trocar o projeto sem
// recompilar (os testes usam isso para apontar para um Supabase falso).
//
// Uso: node scripts/web-config.mjs [pasta]   (padrão: dist-web)
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const { CLOUD_PROJECT } = createRequire(import.meta.url)('../src/core/cloudProject.js');
const dir = resolve(process.argv[2] || 'dist-web');
const file = join(dir, 'config.json');
writeFileSync(file, `${JSON.stringify({ url: CLOUD_PROJECT.url, publishableKey: CLOUD_PROJECT.publishableKey }, null, 2)}\n`);
console.log(`Projeto da nuvem gravado em ${file}.`);
