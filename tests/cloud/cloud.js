import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

/**
 * Uma "nuvem" para os testes: PostgreSQL embutido (PGlite), com o que o Supabase
 * já traz pronto (supabase-stub.sql) e as migrações de supabase/migrations, na ordem.
 * Funciona no Vitest e no Node puro (o teste de interface também a usa).
 */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const MIGRATIONS_DIR = path.join(ROOT, 'supabase/migrations');

export const migrationFiles = () =>
  fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort().map((f) => path.join(MIGRATIONS_DIR, f));

export async function createCloud() {
  const db = await PGlite.create();
  await db.exec(fs.readFileSync(path.join(HERE, 'supabase-stub.sql'), 'utf8'));
  for (const file of migrationFiles()) await db.exec(fs.readFileSync(file, 'utf8'));

  let n = 0;
  const cloud = {
    db,

    /** Cria uma conta (auth.users) e devolve o id. */
    async createUser(email = `pessoa${++n}@exemplo.com`, id = globalThis.crypto.randomUUID()) {
      await db.query('insert into auth.users (id, email) values ($1, $2)', [id, email]);
      return id;
    },

    /**
     * Roda `fn(query)` como a pessoa `userId` conectada pela API (papel authenticated),
     * ou como visitante sem login (userId null, papel anon).
     */
    async as(userId, fn) {
      await db.exec(userId ? 'set role authenticated' : 'set role anon');
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [userId || '']);
      try {
        return await fn(async (sql, params) => (await db.query(sql, params)).rows);
      } finally {
        await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false)");
      }
    },

    /** Chama uma função da API como a pessoa (o que o aparelho faz). */
    rpc(userId, name, args) {
      const names = Object.keys(args);
      const placeholders = names.map((key, i) => `${key} => $${i + 1}`).join(', ');
      const values = names.map((key) => (args[key] !== null && typeof args[key] === 'object' ? JSON.stringify(args[key]) : args[key]));
      return cloud.as(userId, async (query) => (await query(`select public.${name}(${placeholders}) as result`, values))[0].result);
    },

    /** Workspace na nuvem com a pessoa como dona. */
    async createWorkspace(userId, name = 'Pessoal') {
      const id = globalThis.crypto.randomUUID();
      await cloud.rpc(userId, 'create_workspace', { p_id: id, p_name: name });
      return id;
    },

    async addMember(workspaceId, userId, role) {
      await db.query('insert into public.workspace_members (workspace_id, user_id, role) values ($1, $2, $3)', [workspaceId, userId, role]);
    },

    /** Limpa os dados entre os testes (mantém as categorias padrão). */
    async reset() {
      await db.exec('delete from public.workspaces; delete from auth.users;');
    },

    /** Lê direto, sem as regras de acesso (como o dono do banco). */
    async row(table, id) {
      return (await db.query(`select * from public.${table} where id = $1`, [id])).rows[0];
    }
  };
  return cloud;
}

/** Alteração no formato que o aparelho envia ao sync_push. */
export function change(table, data, overrides = {}) {
  const now = new Date().toISOString();
  return {
    table,
    id: globalThis.crypto.randomUUID(),
    base_version: 0,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    data,
    ...overrides
  };
}

export const DEFAULT_CATEGORY = 'cb64ec7d-51fc-4204-b1bd-1fc0312f4103'; // Alimentação

export const bankData = (overrides = {}) => ({ name: 'Nubank', balance_cents: 10000, is_active: true, ...overrides });
export const txData = (overrides = {}) => ({
  transaction_type: 'despesa',
  amount_cents: 4590,
  occurred_on: '2026-01-10',
  description: 'Mercado',
  category_id: DEFAULT_CATEGORY,
  bank_id: null,
  status: 1,
  ...overrides
});
