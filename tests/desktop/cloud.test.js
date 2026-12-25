import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { startFakeSupabase } from '../helpers/fakeSupabase.js';
import { createDevice } from '../helpers/devices.js';

const require = createRequire(import.meta.url);
const { createCloudSync } = require('../../src/desktop/cloud');
const { createCloudSessionStore } = require('../../src/desktop/cloudSessionStore');
const { loadCloudConfig, PROJECT } = require('../../src/desktop/cloudConfig');
const { DEFAULT_CATEGORY_IDS: CATEGORY } = require('../../src/server/database/migrations/0005-uuid-e-exclusao-logica');

/**
 * O módulo da nuvem do desktop (src/desktop/cloud.js) com o cliente oficial do
 * Supabase falando com um Supabase falso (tests/helpers/fakeSupabase.js).
 */
let supabase;
let dir;

// "Cofre do sistema" falso: embaralha o texto, para o teste ver que nada fica legível.
const protector = {
  isEncryptionAvailable: () => true,
  encryptString: (text) => Buffer.from(`cofre:${Buffer.from(text).toString('base64')}`),
  decryptString: (buffer) => Buffer.from(String(buffer).replace(/^cofre:/, ''), 'base64').toString('utf8')
};

beforeAll(async () => {
  supabase = await startFakeSupabase();
});
afterAll(async () => {
  await supabase.close();
});
beforeEach(async () => {
  await supabase.reset();
  supabase.setOffline(false);
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'financas-nuvem-'));
});

const config = () => ({ url: supabase.url, publishableKey: supabase.publishableKey });
const quiet = { warn: () => {}, info: () => {} };

/** Um computador: aparelho simulado (banco em memória) + o módulo da nuvem. */
async function computer(name, options = {}) {
  const device = await createDevice(supabase.cloud, null, { workspaceId: globalThis.crypto.randomUUID(), name });
  const sessions = options.sessions || createCloudSessionStore({ dir: path.join(dir, name), protector, logger: quiet });
  const local = { current: device.session };
  const cloud = createCloudSync({
    createClient,
    config: options.config === undefined ? config() : options.config,
    store: device.store,
    sessions,
    setWorkspace: (userId, workspaceId) => {
      local.current = { userId, workspaceId };
      device.session = local.current;
    },
    debounceMs: options.debounceMs || 30,
    logger: quiet
  });
  return { device, cloud, sessions, local: () => local.current };
}

const addTx = (pc, description) =>
  pc.device.rules.transactions.addTransaction(pc.local(), {
    transactionType: 'despesa', amount: 10, occurredOn: '2026-03-01', description, categoryId: CATEGORY[3], bankId: null, status: 1
  });
const descriptions = async (pc) => (await pc.device.rules.transactions.listTransactions(pc.local())).map((t) => t.description).sort();
const until = async (check, timeout = 3000) => {
  const start = Date.now();
  while (!(await check())) {
    if (Date.now() - start > timeout) throw new Error('Tempo esgotado esperando a sincronização.');
    await new Promise((r) => setTimeout(r, 20));
  }
};

describe('configuração', () => {
  it('usa o projeto do app; variáveis de ambiente trocam o projeto ou desligam a nuvem', () => {
    expect(loadCloudConfig({})).toEqual({ url: PROJECT.url, publishableKey: PROJECT.publishableKey });
    expect(PROJECT.publishableKey).toMatch(/^sb_publishable_/);
    expect(loadCloudConfig({ FINANCE_CLOUD_URL: 'http://x', FINANCE_CLOUD_KEY: 'k' })).toEqual({ url: 'http://x', publishableKey: 'k' });
    expect(loadCloudConfig({ FINANCE_DISABLE_CLOUD: '1' })).toBeNull();
  });

  it('nenhuma chave secreta no app', () => {
    const files = ['src/core/cloudProject.js', 'src/desktop/cloudConfig.js', 'src/desktop/cloud.js', 'src/core/sync/cloudAccount.js', 'src/platform/web/webRuntime.js', 'src/platform/web/runtime.js', 'main.js'].map((f) => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8'));
    for (const source of files) {
      expect(source).not.toMatch(/sb_secret_/);
      expect(source).not.toMatch(/service_role/);
    }
  });

  it('sem configuração, a sincronização fica indisponível', async () => {
    const pc = await computer('sem-nuvem', { config: null });
    expect(await pc.cloud.status(pc.local())).toEqual({ available: false, connected: false });
    expect((await pc.cloud.signUp(pc.local(), { email: 'ana@exemplo.com', senha: 'senha1234' })).success).toBe(false);
  });
});

describe('criar conta e entrar', () => {
  it('confere e-mail e senha antes de chamar a nuvem', async () => {
    const pc = await computer('desktop');
    expect(await pc.cloud.signUp(pc.local(), { email: 'ana', senha: 'senha1234' })).toEqual({ success: false, message: 'E-mail inválido.' });
    expect((await pc.cloud.signUp(pc.local(), { email: 'ana@exemplo.com', senha: 'curta1' })).message).toMatch(/Senha fraca/);
    expect((await pc.cloud.signUp(pc.local(), { email: 'ana@exemplo.com', senha: 'somenteletras' })).message).toMatch(/Senha fraca/);
    expect(supabase.calls).toEqual([]);
  });

  it('criar conta envia os dados deste computador para a nuvem', async () => {
    const pc = await computer('desktop');
    await addTx(pc, 'Mercado');
    const result = await pc.cloud.signUp(pc.local(), { email: ' Ana@Exemplo.com ', senha: 'senha1234' });
    expect(result).toMatchObject({ success: true, joined: false });
    expect(result.message).toMatch(/Conectado como ana@exemplo.com/);

    const status = await pc.cloud.status(pc.local());
    expect(status).toMatchObject({ available: true, connected: true, email: 'ana@exemplo.com', pending: 0, lastError: null, syncing: false });
    expect(status.lastSyncAt).not.toBeNull();
    const { rows } = await supabase.cloud.db.query('select description, workspace_id from public.transactions');
    expect(rows).toEqual([{ description: 'Mercado', workspace_id: pc.local().workspaceId }]);
  });

  it('e-mail que já tem conta: explica e sugere falar com a equipe', async () => {
    const a = await computer('a');
    await a.cloud.signUp(a.local(), { email: 'ana@exemplo.com', senha: 'senha1234' });
    const b = await computer('b');
    const result = await b.cloud.signUp(b.local(), { email: 'ana@exemplo.com', senha: 'outra1234' });
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/já tem conta na nuvem.*fale com a equipe/);
    expect((await b.cloud.status(b.local())).connected).toBe(false);
  });

  it('senha errada: não conecta', async () => {
    const a = await computer('a');
    await a.cloud.signUp(a.local(), { email: 'ana@exemplo.com', senha: 'senha1234' });
    const b = await computer('b');
    expect(await b.cloud.signIn(b.local(), { email: 'ana@exemplo.com', senha: 'errada123' })).toEqual({
      success: false, message: 'E-mail ou senha da nuvem incorretos.'
    });
    expect((await b.cloud.status(b.local())).connected).toBe(false);
  });

  it('segundo computador entra na mesma conta: os dados dos dois se juntam', async () => {
    const desktop = await computer('desktop');
    await addTx(desktop, 'Do desktop');
    await desktop.cloud.signUp(desktop.local(), { email: 'ana@exemplo.com', senha: 'senha1234' });

    const notebook = await computer('notebook');
    const before = notebook.local().workspaceId;
    await addTx(notebook, 'Do notebook');
    const result = await notebook.cloud.signIn(notebook.local(), { email: 'ana@exemplo.com', senha: 'senha1234' });
    expect(result).toMatchObject({ success: true, joined: true });
    expect(result.message).toMatch(/juntados/);
    // O notebook passou a usar o workspace da nuvem (o mesmo do desktop).
    expect(notebook.local().workspaceId).toBe(desktop.local().workspaceId);
    expect(notebook.local().workspaceId).not.toBe(before);
    expect(await descriptions(notebook)).toEqual(['Do desktop', 'Do notebook']);

    await desktop.cloud.syncNow(desktop.local());
    expect(await descriptions(desktop)).toEqual(['Do desktop', 'Do notebook']);
  });

  it('duas contas do mesmo computador não podem usar a mesma conta da nuvem', async () => {
    const pc = await computer('pc');
    await pc.cloud.signUp(pc.local(), { email: 'ana@exemplo.com', senha: 'senha1234' });
    const otherUser = { id: globalThis.crypto.randomUUID(), fullName: 'Outra', email: 'outra@exemplo.com', passwordHash: 'x' };
    const otherWorkspace = globalThis.crypto.randomUUID();
    await pc.device.store.users.createWithWorkspace({ user: otherUser, workspace: { id: otherWorkspace, name: 'Pessoal' } });

    const result = await pc.cloud.signIn({ userId: otherUser.id, workspaceId: otherWorkspace }, { email: 'ana@exemplo.com', senha: 'senha1234' });
    expect(result).toEqual({ success: false, message: 'Esta conta da nuvem já está ligada a outra conta deste computador.' });
    expect(await pc.device.store.workspaces.get(otherWorkspace)).not.toBeNull();
  });

  it('dados já ligados a uma conta não vão para outra: entra com aquela conta', async () => {
    const pc = await computer('pc');
    await pc.cloud.signUp(pc.local(), { email: 'ana@exemplo.com', senha: 'senha1234' });
    await pc.cloud.signOut(pc.local());
    const result = await pc.cloud.signUp(pc.local(), { email: 'bruno@exemplo.com', senha: 'senha1234' });
    expect(result).toEqual({ success: false, message: 'Os dados deste computador já estão ligados a outra conta da nuvem. Entre com aquela conta.' });
    expect((await pc.cloud.status(pc.local())).connected).toBe(false);
  });
});

describe('conectado', () => {
  it('o login fica guardado criptografado e vale depois de reabrir o app', async () => {
    const pc = await computer('pc');
    await pc.cloud.signUp(pc.local(), { email: 'ana@exemplo.com', senha: 'senha1234' });
    const file = path.join(dir, 'pc', `${pc.local().userId}.bin`);
    expect(fs.existsSync(file)).toBe(true);
    expect(fs.readFileSync(file, 'utf8')).not.toMatch(/access_token|refresh_token|ana@exemplo/);

    // "Reabrir o app": outro módulo da nuvem, o mesmo banco e o mesmo cofre.
    const reopened = createCloudSync({ createClient, config: config(), store: pc.device.store, sessions: pc.sessions, logger: quiet });
    expect(await reopened.status(pc.local())).toMatchObject({ connected: true, email: 'ana@exemplo.com' });
    await addTx(pc, 'Depois de reabrir');
    expect((await reopened.syncNow(pc.local())).message).toMatch(/1 alteração\(ões\) enviada/);
  });

  it('sincronizar agora: envia, recebe e diz o que mudou', async () => {
    const a = await computer('a');
    await a.cloud.signUp(a.local(), { email: 'ana@exemplo.com', senha: 'senha1234' });
    expect((await a.cloud.syncNow(a.local())).message).toBe('Sincronizado. Nada mudou.');
    const b = await computer('b');
    await b.cloud.signIn(b.local(), { email: 'ana@exemplo.com', senha: 'senha1234' });
    await addTx(b, 'Do b');
    await b.cloud.syncNow(b.local());
    expect((await a.cloud.syncNow(a.local())).message).toBe('Sincronizado: 1 recebida(s).');
  });

  it('sem internet: avisa, guarda o erro no status e funciona quando a conexão volta', async () => {
    const pc = await computer('pc');
    await pc.cloud.signUp(pc.local(), { email: 'ana@exemplo.com', senha: 'senha1234' });
    await addTx(pc, 'Sem internet');
    supabase.setOffline(true);
    expect((await pc.cloud.syncNow(pc.local())).message).toMatch(/Sem conexão com a nuvem/);
    expect(await pc.cloud.status(pc.local())).toMatchObject({ connected: true, pending: 1, lastError: expect.stringMatching(/Sem conexão/) });

    supabase.setOffline(false);
    expect((await pc.cloud.syncNow(pc.local())).success).toBe(true);
    expect(await pc.cloud.status(pc.local())).toMatchObject({ pending: 0, lastError: null });
  });

  it('reenviar tudo manda de novo os dados, sem duplicar', async () => {
    const pc = await computer('pc');
    await addTx(pc, 'Uma');
    await pc.cloud.signUp(pc.local(), { email: 'ana@exemplo.com', senha: 'senha1234' });
    const result = await pc.cloud.resendAll(pc.local());
    expect(result.message).toMatch(/^Tudo reenviado para a nuvem/);
    expect((await supabase.cloud.db.query('select count(*)::int as n from public.transactions')).rows[0].n).toBe(1);
  });

  it('trocar a senha da nuvem: confere a atual e a força da nova, sem e-mail', async () => {
    const pc = await computer('pc');
    await pc.cloud.signUp(pc.local(), { email: 'ana@exemplo.com', senha: 'senha1234' });
    expect(await pc.cloud.changePassword(pc.local(), { atual: 'errada123', nova: 'nova12345' })).toEqual({ success: false, message: 'A senha atual está incorreta.' });
    expect((await pc.cloud.changePassword(pc.local(), { atual: 'senha1234', nova: 'fraca' })).message).toMatch(/Senha fraca/);
    expect(await pc.cloud.changePassword(pc.local(), { atual: 'senha1234', nova: 'senha1234' })).toEqual({ success: false, message: 'A nova senha é igual à atual.' });
    expect(await pc.cloud.changePassword(pc.local(), { atual: 'senha1234', nova: 'nova12345' })).toEqual({ success: true, message: 'Senha da nuvem trocada.' });

    const other = await computer('outro');
    expect((await other.cloud.signIn(other.local(), { email: 'ana@exemplo.com', senha: 'senha1234' })).success).toBe(false);
    expect((await other.cloud.signIn(other.local(), { email: 'ana@exemplo.com', senha: 'nova12345' })).success).toBe(true);
  });

  it('desconectar sem internet também apaga o login guardado', async () => {
    const pc = await computer('pc');
    await pc.cloud.signUp(pc.local(), { email: 'ana@exemplo.com', senha: 'senha1234' });
    supabase.setOffline(true);
    expect((await pc.cloud.signOut(pc.local())).success).toBe(true);
    supabase.setOffline(false);
    expect(fs.existsSync(path.join(dir, 'pc', `${pc.local().userId}.bin`))).toBe(false);
    const reopened = createCloudSync({ createClient, config: config(), store: pc.device.store, sessions: pc.sessions, logger: quiet });
    expect((await reopened.status(pc.local())).connected).toBe(false);
  });

  it('desconectar: apaga o login guardado e mantém os dados no computador', async () => {
    const pc = await computer('pc');
    await addTx(pc, 'Fica');
    await pc.cloud.signUp(pc.local(), { email: 'ana@exemplo.com', senha: 'senha1234' });
    expect(await pc.cloud.signOut(pc.local())).toEqual({ success: true, message: 'Desconectado da nuvem. Os dados continuam neste computador.' });
    expect(fs.existsSync(path.join(dir, 'pc', `${pc.local().userId}.bin`))).toBe(false);
    expect(await pc.cloud.status(pc.local())).toMatchObject({ connected: false });
    expect(await descriptions(pc)).toEqual(['Fica']);
    expect((await pc.cloud.syncNow(pc.local())).message).toBe('Conecte-se à nuvem primeiro.');
  });
});

describe('excluir a conta da nuvem (LGPD)', () => {
  const count = async (table) => (await supabase.cloud.db.query(`select count(*)::int as n from ${table}`)).rows[0].n;

  it('pede a senha da nuvem: senha errada não exclui nada', async () => {
    const pc = await computer('pc');
    await addTx(pc, 'Mercado');
    await pc.cloud.signUp(pc.local(), { email: 'ana@exemplo.com', senha: 'senha1234' });
    expect((await pc.cloud.deleteAccount(pc.local(), { senha: '' })).message).toBe('Digite a senha da nuvem para confirmar.');
    expect(await pc.cloud.deleteAccount(pc.local(), { senha: 'errada123' })).toEqual({ success: false, message: 'A senha atual está incorreta.' });
    expect(await count('public.transactions')).toBe(1);
    expect((await pc.cloud.status(pc.local())).connected).toBe(true);
  });

  it('apaga a conta e os dados da nuvem, mantém os do computador e deixa tudo pronto para subir de novo', async () => {
    const pc = await computer('pc');
    await addTx(pc, 'Mercado');
    await pc.cloud.signUp(pc.local(), { email: 'ana@exemplo.com', senha: 'senha1234' });
    expect((await pc.cloud.status(pc.local())).pending).toBe(0);

    const result = await pc.cloud.deleteAccount(pc.local(), { senha: 'senha1234' });
    expect(result).toEqual({ success: true, message: 'A conta da nuvem e os dados dela foram excluídos. Os dados deste computador continuam aqui.' });
    expect(await count('public.transactions')).toBe(0);
    expect(await count('public.workspaces')).toBe(0);
    expect(await count('auth.users')).toBe(0);
    expect(fs.existsSync(path.join(dir, 'pc', `${pc.local().userId}.bin`))).toBe(false);
    expect((await pc.cloud.status(pc.local())).connected).toBe(false);
    expect(await descriptions(pc)).toEqual(['Mercado']);

    // A conta não entra mais.
    const other = await computer('outro');
    expect((await other.cloud.signIn(other.local(), { email: 'ana@exemplo.com', senha: 'senha1234' })).success).toBe(false);

    // Com uma conta nova, os dados do computador sobem de novo, inteiros.
    expect((await pc.cloud.signUp(pc.local(), { email: 'ana2@exemplo.com', senha: 'senha1234' })).success).toBe(true);
    expect(await count('public.transactions')).toBe(1);
  });

  it('sem conta conectada, não há o que excluir', async () => {
    const pc = await computer('pc');
    expect(await pc.cloud.deleteAccount(pc.local(), { senha: 'senha1234' })).toEqual({ success: false, message: 'Conecte-se à nuvem primeiro.' });
  });
});

describe('sincronização automática', () => {
  it('depois de uma alteração, sincroniza sozinho em alguns segundos', async () => {
    const pc = await computer('pc', { debounceMs: 30 });
    await pc.cloud.signUp(pc.local(), { email: 'ana@exemplo.com', senha: 'senha1234' });
    pc.cloud.start(pc.local());
    await addTx(pc, 'Automática');
    pc.cloud.onLocalChange(pc.local());
    await until(async () => (await pc.cloud.status(pc.local())).pending === 0);
    const { rows } = await supabase.cloud.db.query('select description from public.transactions');
    expect(rows).toEqual([{ description: 'Automática' }]);
    pc.cloud.stop();
  });

  it('ao entrar no app, sincroniza se a conta estiver conectada', async () => {
    const a = await computer('a');
    await a.cloud.signUp(a.local(), { email: 'ana@exemplo.com', senha: 'senha1234' });
    const b = await computer('b');
    await b.cloud.signIn(b.local(), { email: 'ana@exemplo.com', senha: 'senha1234' });
    await addTx(b, 'Enquanto o a estava fechado');
    await b.cloud.syncNow(b.local());

    a.cloud.start(a.local());
    await until(async () => (await descriptions(a)).length === 1);
    a.cloud.stop();
  });

  it('sem conta conectada, nada é chamado na nuvem', async () => {
    const pc = await computer('pc');
    pc.cloud.start(pc.local());
    await addTx(pc, 'Só local');
    pc.cloud.onLocalChange(pc.local());
    await new Promise((r) => setTimeout(r, 100));
    expect(supabase.calls).toEqual([]);
    pc.cloud.stop();
  });
});
