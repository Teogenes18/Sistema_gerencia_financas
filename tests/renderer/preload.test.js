import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

const root = join(__dirname, '..', '..');

// Executa o preload.js com um "electron" falso e registra o que ele expõe e envia.
function loadPreload() {
  const exposed = {};
  const invoked = [];
  const electron = {
    contextBridge: { exposeInMainWorld: (key, value) => (exposed[key] = value) },
    ipcRenderer: { invoke: (channel, ...args) => (invoked.push({ channel, args }), Promise.resolve()) }
  };
  const code = readFileSync(join(root, 'preload.js'), 'utf8');
  runInNewContext(code, { require: (name) => (name === 'electron' ? electron : undefined) });
  return { exposed, invoked };
}

const mainChannels = () =>
  [...readFileSync(join(root, 'main.js'), 'utf8').matchAll(/(?:ipcMain\.)?\bhandle\('([^']+)'/g)].map((m) => m[1]);

describe('preload.js', () => {
  it('marca o ambiente como Electron', () => {
    expect(loadPreload().exposed.__ELECTRON__).toBe(true);
  });

  it('cada canal usado pelo preload existe no processo principal', () => {
    const { exposed, invoked } = loadPreload();
    for (const fn of Object.values(exposed.api)) fn('a', 'b', 'c');
    const missing = invoked.map((i) => i.channel).filter((c) => !mainChannels().includes(c));
    expect(missing).toEqual([]);
  });

  it('envia os dados no formato que o processo principal espera, sem o usuário', () => {
    const { exposed: { api }, invoked } = loadPreload();
    api.listTransactions('ana@exemplo.com');
    api.deleteTransaction('tx-1', 'ana@exemplo.com');
    api.updateTransaction('tx-1', { amount: 5 }, 'ana@exemplo.com');
    api.updateTransactionStatus('tx-1', 0, 'ana@exemplo.com');
    api.importTransactions([{ x: 1 }], 'banco-1', { importDuplicates: true }, 'ana@exemplo.com');
    api.checkImportDuplicates([{ x: 1 }], 'banco-1', 'ana@exemplo.com');
    api.renameCategory('cat-1', 'Animais', 'ana@exemplo.com');
    api.deleteCategory('cat-1', 'cat-2', 'ana@exemplo.com');
    api.updateBank('banco-1', { nome: 'Nu' }, 'ana@exemplo.com');
    api.deleteBank('banco-1', { transactions: 'unlink' }, 'ana@exemplo.com');
    api.createBackup('C:/qualquer/caminho.json');
    api.chooseBackupToRestore('C:/qualquer/caminho.json');
    api.restoreBackup('token-1', 'C:/qualquer/caminho.json');

    expect(invoked).toEqual([
      { channel: 'listTransactions', args: [] },
      { channel: 'delete-transaction', args: [{ id: 'tx-1' }] },
      { channel: 'updateTransaction', args: [{ id: 'tx-1', updates: { amount: 5 } }] },
      { channel: 'updateTransactionStatus', args: [{ id: 'tx-1', status: 0 }] },
      { channel: 'importTransactions', args: [{ transactions: [{ x: 1 }], bankId: 'banco-1', options: { importDuplicates: true } }] },
      { channel: 'checkImportDuplicates', args: [{ transactions: [{ x: 1 }], bankId: 'banco-1' }] },
      { channel: 'renameCategory', args: [{ id: 'cat-1', name: 'Animais' }] },
      { channel: 'deleteCategory', args: [{ id: 'cat-1', replacementId: 'cat-2' }] },
      { channel: 'updateBank', args: [{ id: 'banco-1', changes: { nome: 'Nu' } }] },
      { channel: 'deleteBank', args: [{ id: 'banco-1', options: { transactions: 'unlink' } }] },
      // A tela não consegue mandar caminhos de arquivo: o processo principal abre as janelas.
      { channel: 'createBackup', args: [] },
      { channel: 'chooseBackupToRestore', args: [] },
      { channel: 'restoreBackup', args: ['token-1'] }
    ]);
    expect(JSON.stringify(invoked)).not.toContain('ana@exemplo.com');
  });
});
