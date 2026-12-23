import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// Os serviços são criados quando os módulos carregam, então cada teste monta o
// "window" que quer e importa os módulos de novo.
async function loadRenderer(windowObject) {
  vi.resetModules();
  if (windowObject === undefined) delete globalThis.window;
  else globalThis.window = windowObject;
  return {
    api: await import('../../src/api/index.js'),
    factory: await import('../../src/platform/RepositoryFactory.js'),
    user: (await import('../../src/services/UserService.js')).userService,
    bank: (await import('../../src/services/BankService.js')).bankService,
    category: (await import('../../src/services/CategoryService.js')).categoryService,
    transaction: (await import('../../src/services/TransactionService.js')).transactionService,
    backup: (await import('../../src/services/BackupService.js')).backupService
  };
}

function fakeElectronApi() {
  const names = [
    'registerUser', 'loginUser', 'logoutUser', 'checkUserExists', 'listCategories', 'addCategory', 'renameCategory',
    'deleteCategory', 'listBanks', 'addBank', 'setBankStatus', 'updateBank', 'deleteBank', 'listTransactions', 'addTransaction', 'updateTransaction', 'updateTransactionStatus',
    'deleteTransaction', 'validateImportFile', 'checkImportDuplicates', 'importTransactions',
    'createBackup', 'chooseBackupToRestore', 'restoreBackup'
  ];
  return Object.fromEntries(names.map((name) => [name, vi.fn(async () => ({ success: true, from: name }))]));
}

afterEach(() => {
  delete globalThis.window;
});

describe('fora do Electron (navegador)', () => {
  it('carrega os serviços sem erro (antes: o adaptador web lançava erro e a tela ficava em branco)', async () => {
    const r = await loadRenderer({});
    expect(r.factory.isDesktopPlatform()).toBe(false);
    expect(r.transaction).toBeDefined();
  });

  it('não cria um window.api falso (antes: window.api = apiClient causava recursão infinita)', async () => {
    const win = {};
    await loadRenderer(win);
    expect(win.api).toBeUndefined();
    expect(win.__ELECTRON__).toBeUndefined();
  });

  it('cada chamada falha com uma mensagem clara, sem recursão', async () => {
    const r = await loadRenderer({});
    const calls = [
      () => r.user.loginUser({ email: 'a@b.com', senha: 'x' }),
      () => r.user.checkUserExists(),
      () => r.bank.listBanks(),
      () => r.category.listCategories(),
      () => r.transaction.listTransactions(),
      () => r.transaction.importTransactions([], null),
      () => r.backup.createBackup(),
      () => r.backup.restoreBackup('token')
    ];
    for (const call of calls) {
      await expect(call()).rejects.toMatchObject({ name: 'PlatformUnavailableError' });
    }
    await expect(r.api.apiClient.listBanks()).rejects.toThrow(/só está disponível no aplicativo desktop/);
  });

  it('sem window (Node), também não quebra ao carregar', async () => {
    const r = await loadRenderer(undefined);
    expect(r.factory.isDesktopPlatform()).toBe(false);
    await expect(r.transaction.listTransactions()).rejects.toMatchObject({ name: 'PlatformUnavailableError' });
  });

  it('só aceita a API do preload quando __ELECTRON__ também está presente', async () => {
    const r = await loadRenderer({ api: fakeElectronApi() });
    expect(r.factory.isDesktopPlatform()).toBe(false);
  });
});

describe('no Electron', () => {
  it('os serviços repassam ao preload exatamente os argumentos, sem o usuário', async () => {
    const api = fakeElectronApi();
    const r = await loadRenderer({ __ELECTRON__: true, api });
    expect(r.factory.isDesktopPlatform()).toBe(true);

    const rows = [{ description: 'x' }];
    await r.user.loginUser({ email: 'a@b.com', senha: 'x' });
    await r.user.logoutUser();
    await r.bank.addBank({ nome: 'Nubank', saldo: 10 });
    await r.bank.setBankStatus('banco-1');
    await r.bank.updateBank('banco-1', { nome: 'Nu' });
    await r.bank.deleteBank('banco-1', { transactions: 'unlink' });
    await r.category.addCategory({ name: 'Pets' });
    await r.category.renameCategory('cat-1', 'Animais');
    await r.category.deleteCategory('cat-1', 'cat-2');
    await r.category.listCategories();
    await r.transaction.listTransactions();
    await r.transaction.addTransaction({ amount: 10 });
    await r.transaction.updateTransaction('tx-1', { amount: 20 });
    await r.transaction.updateTransactionStatus('tx-1', 0);
    await r.transaction.deleteTransaction('tx-1');
    await r.transaction.importTransactions(rows, 'banco-1', { importDuplicates: true });
    await r.transaction.checkImportDuplicates(rows, 'banco-1');
    await r.backup.createBackup();
    await r.backup.chooseBackupToRestore();
    await r.backup.restoreBackup('token-1');

    expect(api.loginUser).toHaveBeenCalledWith({ email: 'a@b.com', senha: 'x' });
    expect(api.logoutUser).toHaveBeenCalledWith();
    expect(api.addBank).toHaveBeenCalledWith({ nome: 'Nubank', saldo: 10 });
    expect(api.setBankStatus).toHaveBeenCalledWith('banco-1');
    expect(api.updateBank).toHaveBeenCalledWith('banco-1', { nome: 'Nu' });
    expect(api.deleteBank).toHaveBeenCalledWith('banco-1', { transactions: 'unlink' });
    expect(api.addCategory).toHaveBeenCalledWith({ name: 'Pets' });
    expect(api.renameCategory).toHaveBeenCalledWith('cat-1', 'Animais');
    expect(api.deleteCategory).toHaveBeenCalledWith('cat-1', 'cat-2');
    expect(api.listCategories).toHaveBeenCalledWith();
    expect(api.listTransactions).toHaveBeenCalledWith();
    expect(api.addTransaction).toHaveBeenCalledWith({ amount: 10 });
    expect(api.updateTransaction).toHaveBeenCalledWith('tx-1', { amount: 20 });
    expect(api.updateTransactionStatus).toHaveBeenCalledWith('tx-1', 0);
    expect(api.deleteTransaction).toHaveBeenCalledWith('tx-1');
    expect(api.importTransactions).toHaveBeenCalledWith(rows, 'banco-1', { importDuplicates: true });
    expect(api.checkImportDuplicates).toHaveBeenCalledWith(rows, 'banco-1');
    expect(api.createBackup).toHaveBeenCalledWith();
    expect(api.chooseBackupToRestore).toHaveBeenCalledWith();
    expect(api.restoreBackup).toHaveBeenCalledWith('token-1');
  });

  it('devolve a resposta do processo principal sem alterar', async () => {
    const r = await loadRenderer({ __ELECTRON__: true, api: fakeElectronApi() });
    await expect(r.transaction.deleteTransaction('tx-1')).resolves.toEqual({ success: true, from: 'deleteTransaction' });
  });
});

describe('telas', () => {
  const root = join(__dirname, '..', '..', 'src');
  const files = (dir) => readdirSync(join(root, dir)).map((f) => [`${dir}/${f}`, readFileSync(join(root, dir, f), 'utf8')]);
  const screens = [...files('pages'), ...files('context'), ...files('services')];

  it('não chamam window.api direto: passam pelos serviços', () => {
    const offenders = screens.filter(([, code]) => /window\.api/.test(code)).map(([name]) => name);
    expect(offenders).toEqual([]);
  });

  it('não enviam o usuário (userEmail) ao back-end', () => {
    const offenders = screens.filter(([, code]) => /userEmail/.test(code)).map(([name]) => name);
    expect(offenders).toEqual([]);
  });
});
