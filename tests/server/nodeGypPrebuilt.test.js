import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

// scripts/node-gyp-prebuilt: substitui o node-gyp no npm install (bug npm/cli#9837).
const shim = path.resolve(__dirname, '../../scripts/node-gyp-prebuilt/index.js');
const dirs = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function fakePackage({ gypfile, prebuilt }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'financas-gyp-'));
  dirs.push(dir);
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'pacote-teste', ...(gypfile === undefined ? {} : { gypfile }) }));
  fs.writeFileSync(path.join(dir, 'binding.gyp'), '{}');
  if (prebuilt) {
    fs.mkdirSync(path.join(dir, 'prebuilds'));
    fs.writeFileSync(path.join(dir, 'prebuilds', `${process.platform}-${process.arch}.node`), '');
  }
  // node-gyp "de verdade" falso: registra que foi chamado e sai com 7.
  const realGyp = path.join(dir, 'real-node-gyp.js');
  fs.writeFileSync(realGyp, "require('fs').writeFileSync(require('path').join(process.cwd(), 'chamou-o-real'), process.argv.slice(2).join(' ')); process.exit(7);");
  return { dir, realGyp };
}

// Ambiente sem o node-gyp do npm que roda os testes (no Windows, a variável pode vir
// com outra combinação de maiúsculas), apontando para o node-gyp falso do teste.
const envWith = (realGyp) => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^npm_config_node_gyp$/i.test(k)));
  return { ...env, npm_config_node_gyp: realGyp };
};
const run = (dir, realGyp, args = ['rebuild']) =>
  spawnSync(process.execPath, [shim, ...args], { cwd: dir, env: envWith(realGyp), encoding: 'utf8' });

describe('node-gyp-prebuilt', () => {
  it('não compila pacote com "gypfile": false que traz o binário pronto deste sistema', () => {
    const { dir, realGyp } = fakePackage({ gypfile: false, prebuilt: true });
    const result = run(dir, realGyp);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/usando o binário pronto/);
    expect(fs.existsSync(path.join(dir, 'chamou-o-real'))).toBe(false);
  });

  it.each([
    ['sem "gypfile": false', { prebuilt: true }],
    ['sem o binário pronto deste sistema', { gypfile: false, prebuilt: false }]
  ])('repassa para o node-gyp de verdade quando o pacote está %s', (_caso, options) => {
    const { dir, realGyp } = fakePackage(options);
    const result = run(dir, realGyp);
    expect(result.status).toBe(7);
    expect(fs.readFileSync(path.join(dir, 'chamou-o-real'), 'utf8')).toBe('rebuild');
  });

  it('repassa outros comandos do node-gyp sem mexer', () => {
    const { dir, realGyp } = fakePackage({ gypfile: false, prebuilt: true });
    expect(run(dir, realGyp, ['configure', '--release']).status).toBe(7);
    expect(fs.readFileSync(path.join(dir, 'chamou-o-real'), 'utf8')).toBe('configure --release');
  });

  it('falha com mensagem clara se o npm não informar o node-gyp de verdade', () => {
    const { dir } = fakePackage({ prebuilt: true });
    const result = spawnSync(process.execPath, [shim, 'rebuild'], { cwd: dir, env: envWith(''), encoding: 'utf8' });
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/node-gyp do npm não encontrado/);
  });

  it('o better-sqlite3-multiple-ciphers instalado tem "gypfile": false e o binário pronto deste sistema', () => {
    const pkgDir = path.dirname(require.resolve('better-sqlite3-multiple-ciphers/package.json'));
    expect(JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8')).gypfile).toBe(false);
    expect(fs.existsSync(path.join(pkgDir, 'prebuilds', `${process.platform}-${process.arch}.node`))).toBe(true);
  });
});

describe('node_modules/.bin/node-gyp', () => {
  it('é o do projeto, e não um node-gyp de verdade trazido por alguma dependência', () => {
    // Se alguma devDependency trouxer o pacote node-gyp (como o electron-builder faz), o
    // comando dele toma o lugar deste em node_modules/.bin e o npm install volta a falhar
    // no Windows. Por isso o electron-builder roda pelo npx nos scripts dist e release.
    const bin = fs.readFileSync(path.resolve(__dirname, '../../node_modules/.bin/node-gyp'), 'utf8');
    expect(bin).toMatch(/node-gyp-prebuilt/);
    expect(fs.existsSync(path.resolve(__dirname, '../../node_modules/node-gyp'))).toBe(false);
  });
});
