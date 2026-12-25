import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { startFakeSupabase } from '../helpers/fakeSupabase.js';
import { createDevice } from '../helpers/devices.js';
import { createWebRuntime } from '../../src/platform/web/webRuntime.js';
import { memoryState } from '../../src/platform/web/webState.js';

const require = createRequire(import.meta.url);
const { createCloudSync } = require('../../src/desktop/cloud');
const { createCloudSessionStore } = require('../../src/desktop/cloudSessionStore');
const { DEFAULT_CATEGORIES } = require('../../src/core/defaultCategories');
const { createMemoryStore } = require('../../src/core/store/memoryStore');

/**
 * A versão web (src/platform/web/webRuntime.js) com a biblioteca oficial do Supabase
 * falando com um Supabase falso, e a "memória do navegador" em memória.
 */
let supabase;
const runtimes = [];
const quiet = { warn: () => {}, info: () => {} };
const FOOD = DEFAULT_CATEGORIES.find((c) => c.name === 'Alimentação').id;

beforeAll(async () => {
  supabase = await startFakeSupabase();
});
afterAll(async () => {
  await supabase.close();
});
beforeEach(async () => {
  await supabase.reset();
  supabase.setOffline(false);
});
afterEach(() => {
  for (const runtime of runtimes.splice(0)) runtime.stop();
});

function browser(persistence = memoryState(), options = {}) {
  const runtime = createWebRuntime({
    createClient,
    config: { url: supabase.url, publishableKey: supabase.publishableKey },
    persistence,
    authStorage: options.authStorage || null,
    isOnline: options.isOnline,
    restoreTimeoutMs: options.restoreTimeoutMs,
    debounceMs: options.debounceMs || 20,
    logger: quiet
  });
  runtimes.push(runtime);
  return { runtime, persistence };
}

const tx = (description) => ({ transactionType: 'despesa', amount: 25, occurredOn: '2026-03-01', description, categoryId: FOOD, bankId: null, status: 1 });
const add = async (runtime, description) => {
  const { rules, session } = runtime.open();
  const result = await rules.transactions.addTransaction(session, tx(description));
  runtime.changed();
  return result;
};
const descriptions = async (runtime) => {
  const { rules, session } = runtime.open();
  return (await rules.transactions.listTransactions(session)).map((t) => t.description).sort();
};
const signUpAndLogin = async (runtime, email = 'ana@exemplo.com') => {
  expect((await runtime.registerUser({ nome: 'Ana', email, senha: 'senha1234' })).success).toBe(true);
  return runtime.loginUser({ email, senha: 'senha1234' });
};
const until = async (check, timeout = 3000) => {
  const start = Date.now();
  while (!(await check())) {
    if (Date.now() - start > timeout) throw new Error('Tempo esgotado.');
    await new Promise((r) => setTimeout(r, 20));
  }
};

describe('cadastro e login na web (a conta do app é a conta da nuvem)', () => {
  it('confere os campos antes de chamar a nuvem', async () => {
    const { runtime } = browser();
    expect(await runtime.registerUser({ nome: '', email: 'a@b.com', senha: 'senha1234' })).toEqual({ success: false, message: 'Preencha todos os campos.' });
    expect(await runtime.registerUser({ nome: 'Ana', email: 'ana', senha: 'senha1234' })).toEqual({ success: false, message: 'E-mail inválido.' });
    expect((await runtime.registerUser({ nome: 'Ana', email: 'a@b.com', senha: 'fraca' })).message).toMatch(/ao menos 8 caracteres/);
    expect(supabase.calls).toEqual([]);
  });

  it('cadastro, e-mail repetido e senha errada têm as mesmas mensagens do desktop', async () => {
    const { runtime } = browser();
    expect(await runtime.registerUser({ nome: 'Ana', email: 'Ana@Exemplo.com', senha: 'senha1234' })).toEqual({ success: true, message: 'Usuário cadastrado com sucesso.' });
    expect(await runtime.registerUser({ nome: 'Ana', email: 'ana@exemplo.com', senha: 'senha1234' })).toEqual({ success: false, message: 'Este e-mail já está cadastrado.' });
    expect(await runtime.loginUser({ email: 'ana@exemplo.com', senha: 'errada123' })).toEqual({ success: false, message: 'E-mail ou senha inválidos.' });
    expect(() => runtime.open()).toThrow(/Nenhum usuário conectado/);
  });

  it('o primeiro login cria o workspace na nuvem e mostra o nome do cadastro', async () => {
    const { runtime } = browser();
    expect(await signUpAndLogin(runtime)).toEqual({ success: true, message: 'Login bem-sucedido.', userId: expect.any(String), nome: 'Ana' });
    const { rows } = await supabase.cloud.db.query('select count(*)::int as n from public.workspaces');
    expect(rows[0].n).toBe(1);
    expect(await runtime.status()).toMatchObject({ available: true, connected: true, web: true, email: 'ana@exemplo.com', pending: 0 });
  });
});

describe('dados na web', () => {
  it('o que é lançado vai para a nuvem sozinho, alguns segundos depois', async () => {
    const { runtime } = browser();
    await signUpAndLogin(runtime);
    await add(runtime, 'Feira');
    await until(async () => (await runtime.status()).pending === 0);
    const { rows } = await supabase.cloud.db.query('select description from public.transactions');
    expect(rows).toEqual([{ description: 'Feira' }]);
  });

  it('a memória do navegador guarda os dados: ao entrar de novo, já estão lá', async () => {
    const persistence = memoryState();
    const first = browser(persistence).runtime;
    await signUpAndLogin(first);
    await add(first, 'Guardada');
    await first.syncNow();
    supabase.setOffline(true);
    await add(first, 'Sem internet');
    // A aba é fechada sem sair (os dados pendentes ficam no navegador).
    await new Promise((r) => setTimeout(r, 50));
    first.stop();
    supabase.setOffline(false);

    const again = browser(persistence).runtime;
    await again.loginUser({ email: 'ana@exemplo.com', senha: 'senha1234' });
    expect(await descriptions(again)).toEqual(['Guardada', 'Sem internet']);
    await until(async () => (await supabase.cloud.db.query('select count(*)::int as n from public.transactions')).rows[0].n === 2);
  });

  it('cada alteração é guardada no navegador na hora, antes da sincronização', async () => {
    const persistence = memoryState();
    const { runtime } = browser(persistence, { debounceMs: 60 * 60 * 1000 });
    await signUpAndLogin(runtime);
    const { rules, session } = runtime.open();
    await rules.transactions.addTransaction(session, tx('Antes de sincronizar'));
    await runtime.changed();
    // A aba fecha agora: quem abrir de novo encontra a alteração guardada.
    const reopened = createMemoryStore();
    reopened.importState([...persistence.values.values()][0].state);
    expect((await reopened.transactions.list(session.workspaceId)).map((t) => t.description)).toEqual(['Antes de sincronizar']);
    expect((await runtime.status()).pending).toBe(1);
  });

  it('sair sem pendências apaga os dados do navegador', async () => {
    const { runtime, persistence } = browser();
    await signUpAndLogin(runtime);
    await add(runtime, 'Feira');
    await runtime.syncNow();
    expect(persistence.values.size).toBe(1);
    expect(await runtime.logoutUser()).toEqual({ success: true, kept: 0 });
    expect(persistence.values.size).toBe(0);
    expect(() => runtime.open()).toThrow();
  });

  it('sair sem internet, com alterações pendentes: guarda-as e avisa', async () => {
    const persistence = memoryState();
    const { runtime } = browser(persistence);
    await signUpAndLogin(runtime);
    supabase.setOffline(true);
    await add(runtime, 'Pendente');
    const result = await runtime.logoutUser();
    expect(result).toMatchObject({ success: true, kept: 1 });
    expect(result.message).toMatch(/^1 alteração ainda não foi enviada e ficou guardada neste navegador\. Entre de novo com internet para enviá-la\.$/);
    expect(persistence.values.size).toBe(1);

    supabase.setOffline(false);
    const again = browser(persistence).runtime;
    await again.loginUser({ email: 'ana@exemplo.com', senha: 'senha1234' });
    expect(await descriptions(again)).toEqual(['Pendente']);
    expect((await again.status()).pending).toBe(0);
  });

  it('sem internet: avisa e envia quando a conexão volta', async () => {
    const { runtime } = browser();
    await signUpAndLogin(runtime);
    supabase.setOffline(true);
    await add(runtime, 'Offline');
    expect((await runtime.syncNow()).message).toMatch(/Sem conexão/);
    expect((await runtime.status()).lastError).toMatch(/Sem conexão/);
    supabase.setOffline(false);
    expect((await runtime.syncNow()).message).toBe('Sincronizado: 1 alteração enviada.');
  });

  it('trocar a senha da nuvem pela web', async () => {
    const { runtime } = browser();
    await signUpAndLogin(runtime);
    expect(await runtime.changePassword({ atual: 'senha1234', nova: 'nova12345' })).toEqual({ success: true, message: 'Senha da nuvem trocada.' });
    const other = browser().runtime;
    expect((await other.loginUser({ email: 'ana@exemplo.com', senha: 'nova12345' })).success).toBe(true);
  });

  it('restaurar um backup guarda antes uma cópia no navegador', async () => {
    const { runtime, persistence } = browser();
    await signUpAndLogin(runtime);
    await add(runtime, 'Antes');
    const { rules, session } = runtime.open();
    const backup = await rules.backup.exportWorkspace(session);
    await add(runtime, 'Depois');
    const result = await rules.backup.restoreWorkspace(session, backup);
    expect(result).toMatchObject({ success: true, safetyCopy: 'uma cópia guardada neste navegador' });
    expect([...persistence.values.keys()].some((key) => key.includes('finance-antes-restaurar-'))).toBe(true);
    expect(await descriptions(runtime)).toEqual(['Antes']);
  });
});

describe('excluir a conta pela web (LGPD)', () => {
  it('senha errada não exclui; a certa apaga a conta, a nuvem e os dados deste navegador, até as cópias', async () => {
    const { runtime, persistence } = browser();
    await signUpAndLogin(runtime);
    await add(runtime, 'Feira');
    await runtime.syncNow();
    // Uma cópia de segurança no navegador (feita antes de restaurar um backup).
    const { rules, session } = runtime.open();
    await rules.backup.restoreWorkspace(session, await rules.backup.exportWorkspace(session));
    expect(persistence.values.size).toBe(2);

    expect(await runtime.deleteAccount({ senha: 'errada123' })).toEqual({ success: false, message: 'A senha atual está incorreta.' });
    expect(persistence.values.size).toBe(2);

    const result = await runtime.deleteAccount({ senha: 'senha1234' });
    expect(result).toEqual({ success: true, message: 'A sua conta e os seus dados foram excluídos, na nuvem e neste navegador.' });
    expect(persistence.values.size).toBe(0);
    expect(() => runtime.open()).toThrow();
    expect((await supabase.cloud.db.query('select count(*)::int as n from public.transactions')).rows[0].n).toBe(0);
    expect((await runtime.logoutUser()).success).toBe(true);

    const again = browser().runtime;
    expect((await again.loginUser({ email: 'ana@exemplo.com', senha: 'senha1234' })).success).toBe(false);
  });
});

describe('web e desktop na mesma conta', () => {
  it('o que o desktop envia aparece na web, e o que a web lança chega ao desktop', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'financas-web-desktop-'));
    const protector = { isEncryptionAvailable: () => true, encryptString: (t) => Buffer.from(t), decryptString: (b) => String(b) };
    const desktop = await createDevice(supabase.cloud, null, { workspaceId: globalThis.crypto.randomUUID(), name: 'desktop' });
    const cloud = createCloudSync({ createClient, config: { url: supabase.url, publishableKey: supabase.publishableKey }, store: desktop.store, sessions: createCloudSessionStore({ dir, protector }), setWorkspace: (userId, workspaceId) => (desktop.session = { userId, workspaceId }), logger: quiet });
    await desktop.rules.transactions.addTransaction(desktop.session, tx('Do desktop'));
    expect((await cloud.signUp(desktop.session, { email: 'ana@exemplo.com', senha: 'senha1234' })).success).toBe(true);

    const { runtime } = browser();
    expect((await runtime.loginUser({ email: 'ana@exemplo.com', senha: 'senha1234' })).success).toBe(true);
    expect(runtime.open().session.workspaceId).toBe(desktop.session.workspaceId);
    expect(await descriptions(runtime)).toEqual(['Do desktop']);

    await add(runtime, 'Da web');
    await runtime.syncNow();
    await cloud.syncNow(desktop.session);
    expect((await desktop.rules.transactions.listTransactions(desktop.session)).map((t) => t.description).sort()).toEqual(['Da web', 'Do desktop']);
    cloud.stop();
  });
});

describe('qual plataforma o app usa', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    delete globalThis.window;
    vi.resetModules();
  });

  it('o build da web (FINANCE_TARGET=web) usa o adaptador da web; as telas do desktop fora do Electron, não', async () => {
    globalThis.window = {};
    vi.resetModules();
    let factory = await import('../../src/platform/RepositoryFactory.js');
    expect(factory.isWebPlatform()).toBe(false);

    vi.stubEnv('FINANCE_TARGET', 'web');
    vi.resetModules();
    factory = await import('../../src/platform/RepositoryFactory.js');
    expect(factory.isWebPlatform()).toBe(true);
    expect(factory.createUserRepository().constructor.name).toBe('WebUserRepository');
    expect(factory.createCloudRepository().constructor.name).toBe('WebCloudRepository');
  });
});

/** O localStorage do navegador, que sobrevive a fechar a aba (e o app Android). */
function fakeLocalStorage() {
  const values = new Map();
  return {
    values,
    getItem: (k) => (values.has(k) ? values.get(k) : null),
    setItem: (k, v) => values.set(k, String(v)),
    removeItem: (k) => values.delete(k)
  };
}

describe('continuar conectado neste aparelho (web e Android)', () => {
  const ana = { email: 'ana@exemplo.com', senha: 'senha1234' };

  it('com a caixa marcada (o padrão), o app abre direto na próxima visita, com os mesmos dados', async () => {
    const storage = fakeLocalStorage();
    const persistence = memoryState();
    const first = browser(persistence, { authStorage: storage }).runtime;
    expect((await signUpAndLogin(first)).success).toBe(true);
    await add(first, 'Pão');
    expect(storage.getItem('financas-login')).toBeTruthy();
    expect(storage.getItem('financas-continuar-conectado')).toBe('1');
    first.stop();

    // Fechou a aba (ou o Android fechou o app) e abriu de novo.
    const again = browser(persistence, { authStorage: storage }).runtime;
    expect(await again.restoreSession()).toMatchObject({ success: true, nome: 'Ana', offline: false });
    expect(await descriptions(again)).toEqual(['Pão']);
  });

  it('sem a caixa, o login vive só na página: na próxima visita, pede a senha', async () => {
    const storage = fakeLocalStorage();
    const first = browser(memoryState(), { authStorage: storage }).runtime;
    await first.registerUser({ nome: 'Ana', ...ana });
    expect((await first.loginUser({ ...ana, continuarConectado: false })).success).toBe(true);
    expect(storage.getItem('financas-login')).toBeNull();
    expect(storage.getItem('financas-continuar-conectado')).toBe('0');
    // A página continua funcionando com o login da memória.
    await add(first, 'Café');
    expect((await first.syncNow()).success).toBe(true);
    first.stop();
    expect(await browser(memoryState(), { authStorage: storage }).runtime.restoreSession()).toEqual({ success: false });
  });

  it('sem internet, abre os dados guardados neste aparelho e sincroniza quando a conexão volta', async () => {
    const storage = fakeLocalStorage();
    const persistence = memoryState();
    const first = browser(persistence, { authStorage: storage }).runtime;
    await signUpAndLogin(first);
    await add(first, 'Pão');
    first.stop();

    supabase.setOffline(true);
    const again = browser(persistence, { authStorage: storage, isOnline: () => false }).runtime;
    expect(await again.restoreSession()).toMatchObject({ success: true, offline: true, nome: 'Ana' });
    expect(await descriptions(again)).toEqual(['Pão']);
    await add(again, 'Feira sem internet');

    supabase.setOffline(false);
    expect((await again.syncNow()).success).toBe(true);
    const elsewhere = browser().runtime;
    await elsewhere.loginUser(ana);
    expect(await descriptions(elsewhere)).toEqual(['Feira sem internet', 'Pão']);
  });

  it('com a rede caída mas o aparelho achando que está online, desiste de esperar e abre os dados', async () => {
    const storage = fakeLocalStorage();
    const persistence = memoryState();
    const first = browser(persistence, { authStorage: storage }).runtime;
    await signUpAndLogin(first);
    await add(first, 'Pão');
    first.stop();
    supabase.setOffline(true);
    const again = browser(persistence, { authStorage: storage, restoreTimeoutMs: 300 }).runtime;
    expect(await again.restoreSession()).toMatchObject({ success: true, nome: 'Ana' });
    expect(await descriptions(again)).toEqual(['Pão']);
  });

  it('a conta excluída em outro aparelho: o login guardado deixa de valer', async () => {
    const storage = fakeLocalStorage();
    const first = browser(memoryState(), { authStorage: storage }).runtime;
    await signUpAndLogin(first);
    first.stop();
    const other = browser().runtime;
    await other.loginUser(ana);
    expect((await other.deleteAccount({ senha: ana.senha })).success).toBe(true);

    const again = browser(memoryState(), { authStorage: storage }).runtime;
    expect(await again.restoreSession()).toEqual({ success: false });
    expect(storage.getItem('financas-login')).toBeNull();
  });

  it('"Sair" esquece o login guardado', async () => {
    const storage = fakeLocalStorage();
    const first = browser(memoryState(), { authStorage: storage }).runtime;
    await signUpAndLogin(first);
    expect((await first.logoutUser()).success).toBe(true);
    expect(storage.getItem('financas-login')).toBeNull();
    expect(await browser(memoryState(), { authStorage: storage }).runtime.restoreSession()).toEqual({ success: false });
  });

  it('sem login guardado (ou sem armazenamento no navegador), não entra sozinho', async () => {
    expect(await browser().runtime.restoreSession()).toEqual({ success: false });
    expect(await browser(memoryState(), { authStorage: fakeLocalStorage() }).runtime.restoreSession()).toEqual({ success: false });
  });
});
