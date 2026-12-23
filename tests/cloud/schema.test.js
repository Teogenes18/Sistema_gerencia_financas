import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
import { createCloud, change, bankData, txData, DEFAULT_CATEGORY } from './cloud.js';

const require = createRequire(import.meta.url);
const { DEFAULT_CATEGORY_IDS } = require('../../src/server/database/migrations/0005-uuid-e-exclusao-logica');
const { DEFAULT_CATEGORIES } = require('../../src/server/database/migrations/0002-categorias-padrao');
const models = require('../../src/server/models');

let cloud;
let ana;
let bruno;
let anaWs;

beforeAll(async () => {
  cloud = await createCloud();
});

beforeEach(async () => {
  await cloud.reset();
  ana = await cloud.createUser('ana@exemplo.com');
  bruno = await cloud.createUser('bruno@exemplo.com');
  anaWs = await cloud.createWorkspace(ana);
});

const push = (user, ws, changes) => cloud.rpc(user, 'sync_push', { p_workspace: ws, p_changes: changes });

describe('estrutura', () => {
  it('toda tabela do schema public tem Row Level Security ligada', async () => {
    const { rows } = await cloud.db.query(
      "select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' order by 1"
    );
    expect(rows.map((r) => r.relname)).toEqual(['banks', 'categories', 'transactions', 'workspace_members', 'workspaces']);
    expect(rows.filter((r) => !r.relrowsecurity)).toEqual([]);
  });

  it('as 8 categorias padrão têm os mesmos UUIDs, números e nomes dos aparelhos', async () => {
    const { rows } = await cloud.db.query('select id, legacy_id, name, workspace_id from public.categories order by legacy_id');
    expect(rows).toEqual(
      DEFAULT_CATEGORIES.map((c) => ({ id: DEFAULT_CATEGORY_IDS[c.id], legacy_id: c.id, name: c.name, workspace_id: null }))
    );
  });

  it('as colunas da nuvem cobrem todos os campos sincronizados dos aparelhos', async () => {
    // Campos só do aparelho: controle local da sincronização, o número antigo
    // das categorias e o autor local (na nuvem, o autor é a conta: created_by).
    const LOCAL_ONLY = ['localRevision', 'syncedRevision', 'legacyId', 'userId'];
    const snake = (name) => name.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
    for (const [model, table] of [[models.Category, 'categories'], [models.Bank, 'banks'], [models.Transaction, 'transactions']]) {
      const { rows } = await cloud.db.query('select column_name from information_schema.columns where table_schema = $1 and table_name = $2', ['public', table]);
      const cloudColumns = rows.map((r) => r.column_name);
      const local = Object.keys(model.getAttributes()).filter((name) => !LOCAL_ONLY.includes(name)).map(snake);
      expect(local.filter((name) => !cloudColumns.includes(name)), table).toEqual([]);
    }
  });
});

describe('quem pode o quê', () => {
  it('sem login, não lê nada nem chama a API', async () => {
    for (const table of ['workspaces', 'categories', 'banks', 'transactions']) {
      await expect(cloud.as(null, (q) => q(`select * from public.${table}`))).rejects.toThrow(/permission denied/);
    }
    await expect(cloud.rpc(null, 'sync_pull', { p_workspace: anaWs, p_since: 0 })).rejects.toThrow(/permission denied/);
    await expect(cloud.rpc(null, 'sync_push', { p_workspace: anaWs, p_changes: [] })).rejects.toThrow(/permission denied/);
  });

  it('cada pessoa só vê os próprios workspaces, bancos e transações; as categorias padrão todos veem', async () => {
    const bank = change('banks', bankData());
    await push(ana, anaWs, [bank, change('transactions', txData({ bank_id: bank.id })), change('categories', { name: 'Pets' })]);

    const seen = (user) =>
      cloud.as(user, async (q) => ({
        workspaces: (await q('select id from public.workspaces')).length,
        banks: (await q('select id from public.banks')).length,
        transactions: (await q('select id from public.transactions')).length,
        categories: (await q('select id from public.categories')).length
      }));
    expect(await seen(ana)).toEqual({ workspaces: 1, banks: 1, transactions: 1, categories: 9 });
    expect(await seen(bruno)).toEqual({ workspaces: 0, banks: 0, transactions: 0, categories: 8 });
  });

  it('outra pessoa não envia nem recebe alterações de um workspace alheio', async () => {
    await expect(push(bruno, anaWs, [change('banks', bankData())])).rejects.toThrow(/Sem permissão/);
    await expect(cloud.rpc(bruno, 'sync_pull', { p_workspace: anaWs, p_since: 0 })).rejects.toThrow(/Sem acesso/);
  });

  it('quem só lê (viewer) recebe, mas não envia', async () => {
    await cloud.addMember(anaWs, bruno, 'viewer');
    await push(ana, anaWs, [change('banks', bankData())]);
    const pulled = await cloud.rpc(bruno, 'sync_pull', { p_workspace: anaWs, p_since: 0 });
    expect(pulled.changes).toHaveLength(1);
    await expect(push(bruno, anaWs, [change('banks', bankData())])).rejects.toThrow(/Sem permissão/);
    await expect(
      cloud.as(bruno, (q) => q("update public.banks set name = 'Invadido'"))
    ).resolves.toEqual([]);
    expect((await cloud.db.query('select name from public.banks')).rows).toEqual([{ name: 'Nubank' }]);
  });

  it('quem edita (editor) envia alterações', async () => {
    await cloud.addMember(anaWs, bruno, 'editor');
    const result = await push(bruno, anaWs, [change('banks', bankData())]);
    expect(result.results[0].status).toBe('accepted');
  });

  it('ninguém apaga linhas de verdade, nem pela API das tabelas', async () => {
    const bank = change('banks', bankData());
    await push(ana, anaWs, [bank]);
    await expect(cloud.as(ana, (q) => q('delete from public.banks where id = $1', [bank.id]))).rejects.toThrow(/permission denied/);
  });

  it('ninguém se coloca como membro nem cria workspace direto pela tabela', async () => {
    await expect(
      cloud.as(bruno, (q) => q("insert into public.workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')", [anaWs, bruno]))
    ).rejects.toThrow(/permission denied/);
    await expect(
      cloud.as(bruno, (q) => q("insert into public.workspaces (id, name) values ($1, 'X')", [globalThis.crypto.randomUUID()]))
    ).rejects.toThrow(/permission denied/);
  });

  it('categoria padrão não pode ser alterada', async () => {
    await expect(cloud.as(ana, (q) => q("update public.categories set name = 'X' where id = $1", [DEFAULT_CATEGORY]))).resolves.toEqual([]);
    const result = await push(ana, anaWs, [change('categories', { name: 'Comida' }, { id: DEFAULT_CATEGORY, base_version: 1 })]);
    expect(result.results[0].status).toBe('forbidden');
    expect((await cloud.row('categories', DEFAULT_CATEGORY)).name).toBe('Alimentação');
  });
});

describe('create_workspace', () => {
  it('cria o workspace com o ID do aparelho e a pessoa como dona', async () => {
    const members = (await cloud.db.query('select user_id, role from public.workspace_members where workspace_id = $1', [anaWs])).rows;
    expect(members).toEqual([{ user_id: ana, role: 'owner' }]);
  });

  it('chamar de novo é inofensivo', async () => {
    await cloud.rpc(ana, 'create_workspace', { p_id: anaWs, p_name: 'Pessoal' });
    expect((await cloud.db.query('select count(*)::int as n from public.workspace_members where workspace_id = $1', [anaWs])).rows[0].n).toBe(1);
  });

  it('recusa o ID de um workspace de outra pessoa', async () => {
    await expect(cloud.rpc(bruno, 'create_workspace', { p_id: anaWs, p_name: 'Meu' })).rejects.toThrow(/outra conta/);
    const members = (await cloud.db.query('select user_id from public.workspace_members where workspace_id = $1', [anaWs])).rows;
    expect(members).toEqual([{ user_id: ana }]);
  });

  it('exige login', async () => {
    await expect(cloud.rpc(null, 'create_workspace', { p_id: globalThis.crypto.randomUUID(), p_name: 'X' })).rejects.toThrow(/permission denied/);
  });
});

describe('gravações diretas nas tabelas', () => {
  it('também ganham versão e número de ordem', async () => {
    const bank = change('banks', bankData());
    const accepted = (await push(ana, anaWs, [bank])).results[0];
    await cloud.as(ana, (q) => q("update public.banks set name = 'Renomeado' where id = $1", [bank.id]));
    const row = await cloud.row('banks', bank.id);
    expect(Number(row.version)).toBe(2);
    expect(Number(row.server_seq)).toBeGreaterThan(Number(accepted.server_seq));
    expect(row.updated_by).toBe(ana);
  });

  it('a data de criação não muda', async () => {
    const bank = change('banks', bankData(), { created_at: '2026-01-01T10:00:00.000Z' });
    await push(ana, anaWs, [bank]);
    await cloud.as(ana, (q) => q("update public.banks set created_at = '2020-01-01' where id = $1", [bank.id]));
    expect(new Date((await cloud.row('banks', bank.id)).created_at).toISOString()).toBe('2026-01-01T10:00:00.000Z');
  });

  it('um registro não muda de workspace nem volta depois de excluído', async () => {
    const otherWs = await cloud.createWorkspace(ana, 'Outro');
    const bank = change('banks', bankData());
    await push(ana, anaWs, [bank]);
    await expect(cloud.as(ana, (q) => q('update public.banks set workspace_id = $1 where id = $2', [otherWs, bank.id]))).rejects.toThrow(/mudar de workspace/);

    await cloud.as(ana, (q) => q('update public.banks set deleted_at = now() where id = $1', [bank.id]));
    await expect(cloud.as(ana, (q) => q('update public.banks set deleted_at = null where id = $1', [bank.id]))).rejects.toThrow(/excluído não pode voltar/);
  });
});
