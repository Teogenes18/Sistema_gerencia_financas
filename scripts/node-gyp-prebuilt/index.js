#!/usr/bin/env node
/**
 * Substituto do comando `node-gyp` durante o `npm install` deste projeto.
 *
 * Por que existe: o better-sqlite3-multiple-ciphers (banco de dados com
 * criptografia) já traz o binário pronto para cada sistema e declara
 * "gypfile": false para o npm não compilá-lo. Mas o npm não guarda esse campo
 * no package-lock.json, e numa instalação a partir do lock ele roda
 * `node-gyp rebuild` mesmo assim. Isso exige o Visual Studio no Windows e faz o
 * `npm install` falhar. Bug do npm: https://github.com/npm/cli/issues/9837
 *
 * O que faz: o npm procura os comandos primeiro em node_modules/.bin, e por isso
 * este script é chamado no lugar do node-gyp do npm. Se o pacote declarou
 * "gypfile": false e traz o binário pronto para este sistema, não há nada para
 * compilar. Em qualquer outro caso, repassa para o node-gyp de verdade.
 *
 * Quando o npm corrigir o bug, este script simplesmente deixa de ser chamado.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

function readPackage(dir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  } catch {
    return null;
  }
}

const args = process.argv.slice(2);
const dir = process.cwd();
const pkg = readPackage(dir);
const prebuilt = path.join(dir, 'prebuilds', `${process.platform}-${process.arch}.node`);

if (args[0] === 'rebuild' && pkg && pkg.gypfile === false && fs.existsSync(prebuilt)) {
  console.log(`[node-gyp-prebuilt] ${pkg.name}: usando o binário pronto (${path.basename(prebuilt)}); nada para compilar.`);
  process.exit(0);
}

// Repassa para o node-gyp do npm (o caminho é informado pelo próprio npm).
const realNodeGyp = process.env.npm_config_node_gyp;
if (!realNodeGyp || !fs.existsSync(realNodeGyp) || path.resolve(realNodeGyp) === path.resolve(__filename)) {
  console.error('[node-gyp-prebuilt] node-gyp do npm não encontrado; não é possível compilar este pacote.');
  process.exit(1);
}
const result = spawnSync(process.execPath, [realNodeGyp, ...args], { stdio: 'inherit' });
process.exit(result.status === null ? 1 : result.status);
