// Grava a Content Security Policy (CSP) no dist/index.html, depois do build.
//
// Por que depois do build: o Parcel coloca no HTML um <script type="importmap">
// embutido cujo conteúdo muda a cada build. A CSP só o permite pelo hash
// SHA-256 do conteúdo, calculado aqui. Assim não é preciso liberar scripts
// embutidos em geral ('unsafe-inline'), que é o que permitiria injeção de código.
//
// Em desenvolvimento (npm run dev, servidor do Parcel) o HTML é outro e não
// recebe a CSP: o recarregamento automático do Parcel precisa de liberdades que
// o app compilado não deve ter.
//
// Uso: node scripts/csp.mjs [um ou mais arquivos .html] [--web | --site]   (roda sozinho no npm run build e build:web)
//
// --web: versão web (dist-web). Além do próprio site, as telas só podem se conectar ao
// projeto do Supabase (src/core/cloudProject.js). O desktop não se conecta a nada:
// quem fala com a nuvem é o processo principal.
// --site: site oficial (dist-pages/index.html). É só HTML e CSS: nenhum script, nenhum
// estilo embutido e nenhuma conexão.
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

export function buildPolicy(inlineScriptHashes, { connect = [], site = false } = {}) {
  const hashes = inlineScriptHashes.map((h) => `'sha256-${h}'`).join(' ');
  if (site) {
    return [
      "default-src 'none'",
      "script-src 'none'",
      "style-src 'self'",
      "img-src 'self'",
      "font-src 'self'",
      "connect-src 'none'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
      "frame-src 'none'"
    ].join('; ');
  }
  return [
    "default-src 'none'",
    `script-src 'self'${hashes ? ` ${hashes}` : ''}`,
    // O MUI (Emotion) injeta os estilos em <style> na hora; sem isso as telas ficam sem estilo.
    "style-src 'self' 'unsafe-inline'",
    // Logo, gráficos e PDF (imagens geradas como data: e blob:).
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' blob: data:${connect.length ? ` ${connect.join(' ')}` : ''}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-src 'none'",
    "worker-src 'none'"
  ].join('; ');
}

/** Insere (ou substitui) a CSP no HTML. Devolve o HTML novo e os hashes. */
export function applyCsp(html, options = {}) {
  const withoutOld = html.replace(/<meta http-equiv="?Content-Security-Policy"?[^>]*>/gi, '');
  const hashes = [...withoutOld.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map((m) =>
    createHash('sha256').update(m[1], 'utf8').digest('base64')
  );
  const meta = `<meta http-equiv="Content-Security-Policy" content="${buildPolicy(hashes, options)}">`;
  // A CSP só vale para o que vem depois dela: precisa ficar antes de qualquer script.
  const out = /<html[^>]*>/i.test(withoutOld) ? withoutOld.replace(/<html[^>]*>/i, (tag) => `${tag}${meta}`) : meta + withoutOld;
  return { html: out, hashes };
}

const isCli = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname.replace(/^\/([a-zA-Z]:)/, '$1'));
if (isCli) {
  const args = process.argv.slice(2);
  const files = args.filter((a) => !a.startsWith('--'));
  const connect = [];
  if (args.includes('--web')) {
    const { CLOUD_PROJECT } = createRequire(import.meta.url)('../src/core/cloudProject.js');
    connect.push(new URL(CLOUD_PROJECT.url).origin);
  }
  const site = args.includes('--site');
  for (const file of (files.length ? files : ['dist/index.html']).map((f) => resolve(f))) {
    const { html, hashes } = applyCsp(readFileSync(file, 'utf8'), { connect, site });
    if (site && hashes.length) throw new Error('O site oficial não deve ter scripts embutidos.');
    writeFileSync(file, html);
    console.log(`CSP gravada em ${file} (${hashes.length} script(s) embutido(s) permitido(s) por hash).`);
  }
}
