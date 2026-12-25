import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { createCloud } from './cloud.js';

// A função delete_my_account (supabase/migrations/20261226120000_excluir_conta.sql), num
// PostgreSQL embutido: a pessoa apaga a própria conta e os dados dela (LGPD).
let cloud;
beforeAll(async () => {
  cloud = await createCloud();
});
afterAll(async () => {
  await cloud.db.close();
});
beforeEach(async () => {
  await cloud.reset();
});

const count = async (table, where = '', params = []) =>
  Number((await cloud.db.query(`select count(*)::int as n from ${table} ${where}`, params)).rows[0].n);

async function seed(userId, workspaceId) {
  await cloud.db.query(
    `insert into public.banks (id, workspace_id, name, balance_cents, is_active, created_at, updated_at, version, server_seq)
     values ($1, $2, 'Banco', 1000, true, now(), now(), 1, 1)`,
    [globalThis.crypto.randomUUID(), workspaceId]
  );
  const category = globalThis.crypto.randomUUID();
  await cloud.db.query(
    `insert into public.categories (id, workspace_id, name, created_at, updated_at, version, server_seq)
     values ($1, $2, 'Própria', now(), now(), 1, 1)`,
    [category, workspaceId]
  );
  await cloud.db.query(
    `insert into public.transactions (id, workspace_id, transaction_type, amount_cents, occurred_on, description, category_id, status, created_at, updated_at, version, server_seq, created_by)
     values ($1, $2, 'despesa', 500, current_date, 'Mercado', $3, 1, now(), now(), 1, 1, $4)`,
    [globalThis.crypto.randomUUID(), workspaceId, category, userId]
  );
}

describe('excluir a própria conta da nuvem', () => {
  it('apaga a conta e o workspace só dela, com as categorias, os bancos e as transações', async () => {
    const ana = await cloud.createUser('ana@exemplo.com');
    const bia = await cloud.createUser('bia@exemplo.com');
    const wsAna = await cloud.createWorkspace(ana);
    const wsBia = await cloud.createWorkspace(bia);
    await seed(ana, wsAna);
    await seed(bia, wsBia);

    await cloud.rpc(ana, 'delete_my_account', {});

    expect(await count('auth.users', 'where id = $1', [ana])).toBe(0);
    expect(await count('public.workspaces', 'where id = $1', [wsAna])).toBe(0);
    for (const table of ['public.banks', 'public.categories', 'public.transactions']) {
      expect(await count(table, 'where workspace_id = $1', [wsAna]), table).toBe(0);
      expect(await count(table, 'where workspace_id = $1', [wsBia]), `${table} da outra pessoa`).toBe(1);
    }
    expect(await count('auth.users', 'where id = $1', [bia])).toBe(1);
  });

  it('num workspace compartilhado, só a participação da pessoa sai, e os dados ficam para os outros', async () => {
    const ana = await cloud.createUser();
    const bia = await cloud.createUser();
    const shared = await cloud.createWorkspace(bia, 'Família');
    await cloud.addMember(shared, ana, 'editor');
    await seed(bia, shared);

    await cloud.rpc(ana, 'delete_my_account', {});

    expect(await count('public.workspaces', 'where id = $1', [shared])).toBe(1);
    expect(await count('public.workspace_members', 'where workspace_id = $1', [shared])).toBe(1);
    expect(await count('public.transactions', 'where workspace_id = $1', [shared])).toBe(1);
  });

  it('sem login, ninguém exclui nada', async () => {
    const ana = await cloud.createUser();
    await expect(cloud.rpc(null, 'delete_my_account', {})).rejects.toThrow();
    expect(await count('auth.users', 'where id = $1', [ana])).toBe(1);
  });

  it('cada pessoa só exclui a própria conta', async () => {
    const ana = await cloud.createUser();
    const bia = await cloud.createUser();
    await cloud.createWorkspace(bia);
    await cloud.rpc(ana, 'delete_my_account', {});
    expect(await count('auth.users', 'where id = $1', [bia])).toBe(1);
    expect(await count('public.workspace_members', 'where user_id = $1', [bia])).toBe(1);
  });

  it('a pessoa conectada não consegue apagar contas nem workspaces direto, só pela função', async () => {
    const ana = await cloud.createUser();
    const ws = await cloud.createWorkspace(ana);
    await expect(cloud.as(ana, (query) => query('delete from public.workspaces where id = $1', [ws]))).rejects.toThrow();
    expect(await count('public.workspaces', 'where id = $1', [ws])).toBe(1);
  });
});
