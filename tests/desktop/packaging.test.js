import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { setupAutoUpdates } = require('../../src/desktop/updater');
const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

function fakeUpdater() {
  const updater = new EventEmitter();
  updater.checkForUpdates = vi.fn(async () => ({}));
  updater.quitAndInstall = vi.fn();
  return updater;
}
const silent = { warn: vi.fn(), info: vi.fn() };

describe('atualização automática', () => {
  it('fica desligada fora do app instalado e quando desligada por variável', () => {
    const updater = fakeUpdater();
    expect(setupAutoUpdates({ autoUpdater: updater, dialog: {}, getWindow: () => null, isPackaged: false })).toEqual({ enabled: false });
    expect(setupAutoUpdates({ autoUpdater: updater, dialog: {}, getWindow: () => null, isPackaged: true, disabled: true })).toEqual({ enabled: false });
    expect(updater.listenerCount('update-downloaded')).toBe(0);
  });

  it('no app instalado, baixa sozinha e instala ao fechar', async () => {
    const updater = fakeUpdater();
    const result = setupAutoUpdates({ autoUpdater: updater, dialog: {}, getWindow: () => null, isPackaged: true, logger: silent });
    expect(result.enabled).toBe(true);
    expect(updater).toMatchObject({ autoDownload: true, autoInstallOnAppQuit: true });
    await result.check();
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(1);
  });

  it.each([
    [0, 1],
    [1, 0]
  ])('ao terminar o download, pergunta; resposta %i → reinicia %i vez(es)', async (response, restarts) => {
    const updater = fakeUpdater();
    const dialog = { showMessageBox: vi.fn(async () => ({ response })) };
    setupAutoUpdates({ autoUpdater: updater, dialog, getWindow: () => ({ id: 1 }), isPackaged: true, logger: silent });
    updater.emit('update-downloaded', { version: '1.0.1' });
    await new Promise((r) => setTimeout(r, 0));
    expect(dialog.showMessageBox.mock.calls[0][1]).toMatchObject({ buttons: ['Reiniciar agora', 'Depois'], message: expect.stringContaining('1.0.1') });
    expect(updater.quitAndInstall).toHaveBeenCalledTimes(restarts);
  });

  it('sem internet, só registra o aviso (o app não quebra)', async () => {
    const updater = fakeUpdater();
    updater.checkForUpdates = vi.fn(async () => {
      throw new Error('net::ERR_INTERNET_DISCONNECTED');
    });
    const logger = { warn: vi.fn() };
    const { check } = setupAutoUpdates({ autoUpdater: updater, dialog: {}, getWindow: () => null, isPackaged: true, logger });
    await expect(check()).resolves.toBeUndefined();
    updater.emit('error', new Error('falha de rede'));
    expect(logger.warn).toHaveBeenCalledTimes(2);
  });
});

describe('main.js', () => {
  const main = read('main.js');

  it('fixa a pasta userData em "gerencia-financas" (a chave do banco depende dela)', () => {
    expect(main).toMatch(/const USER_DATA_FOLDER = 'gerencia-financas';/);
    expect(main).toMatch(/app\.setPath\('userData', path\.join\(app\.getPath\('appData'\), USER_DATA_FOLDER\)\)/);
    // Precisa vir antes da trava de instância única, que também usa essa pasta.
    expect(main.indexOf("app.setPath('userData'")).toBeLessThan(main.indexOf('requestSingleInstanceLock'));
  });

  it('a pasta de dados do banco continua a mesma', () => {
    expect(read('src/server/database/location.js')).toMatch(/gerencia-financas/);
  });
});

describe('configuração do instalador (electron-builder.yml)', () => {
  const config = read('electron-builder.yml');
  const pkg = JSON.parse(read('package.json'));

  it('identidade fixa do app (mudar quebra a atualização de quem já instalou)', () => {
    expect(config).toMatch(/^appId: io\.github\.teogenes18\.gerenciadorfinancas$/m);
    expect(config).toMatch(/provider: github/);
    expect(config).toMatch(/releaseType: draft/);
  });

  it('Electron Fuses que fecham as brechas', () => {
    for (const fuse of ['runAsNode: false', 'enableNodeOptionsEnvironmentVariable: false', 'enableNodeCliInspectArguments: false', 'enableEmbeddedAsarIntegrityValidation: true', 'onlyLoadAppFromAsar: true']) {
      expect(config).toContain(fuse);
    }
  });

  it('não recompila nada e não apaga os dados ao desinstalar', () => {
    expect(config).toMatch(/npmRebuild: false/);
    expect(config).toMatch(/deleteAppDataOnUninstall: false/);
  });

  it('fora do pacote: testes, telas-fonte, mapas de código e fontes em C', () => {
    expect(config).not.toMatch(/^\s+- tests/m);
    expect(config).not.toMatch(/^\s+- src\/pages/m);
    expect(config).toContain('"!**/*.map"');
    expect(config).toContain('"!node_modules/better-sqlite3-multiple-ciphers/deps/**"');
  });

  it('só o que o processo principal usa fica em dependencies (as telas vão compiladas no dist)', () => {
    // @supabase/supabase-js: a sincronização com a nuvem roda no processo principal (src/desktop/cloud.js).
    expect(Object.keys(pkg.dependencies).sort()).toEqual(['@supabase/supabase-js', 'bcryptjs', 'better-sqlite3-multiple-ciphers', 'electron-updater', 'sequelize']);
  });

  it('o build limpa a pasta dist e não gera mapas de código', () => {
    expect(pkg.scripts.build).toMatch(/rmSync\('dist'/);
    expect(pkg.scripts.build).toMatch(/--no-source-maps/);
    expect(pkg.scripts.dist).toMatch(/--publish never/);
  });

  it('o electron-builder roda pelo npx com versão fixa, e não fica instalado no projeto', () => {
    expect(pkg.scripts.dist).toMatch(/npx --yes electron-builder@\d+\.\d+\.\d+ /);
    expect(pkg.scripts.release).toMatch(/npx --yes electron-builder@\d+\.\d+\.\d+ /);
    expect(pkg.devDependencies).not.toHaveProperty('electron-builder');
  });
});
