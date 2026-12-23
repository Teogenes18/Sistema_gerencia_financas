import { createRequire } from 'node:module';
import { createMemoryStore } from './memoryStore.js';

const require = createRequire(import.meta.url);
const { createRules } = require('../../src/core/rules');
const { createSyncEngine } = require('../../src/core/sync/engine');

/** A nuvem dos testes (tests/cloud/cloud.js) no formato que o motor espera, como a pessoa `userId`. */
export function cloudApi(cloud, userId) {
  return {
    ensureWorkspace: (workspaceId) => cloud.rpc(userId, 'create_workspace', { p_id: workspaceId, p_name: 'Pessoal' }),
    push: (workspaceId, changes) => cloud.rpc(userId, 'sync_push', { p_workspace: workspaceId, p_changes: changes }),
    pull: (workspaceId, since, limit) => cloud.rpc(userId, 'sync_pull', { p_workspace: workspaceId, p_since: since, p_limit: limit })
  };
}

/** Relógio compartilhado pelos aparelhos de um teste (para controlar quem alterou por último). */
export function createClock(start = '2026-03-01T10:00:00Z') {
  let time = Date.parse(start);
  const clock = () => new Date(time);
  clock.advance = (minutes = 1) => {
    time += minutes * 60 * 1000;
  };
  return clock;
}

const passwords = { hash: (s) => `hash:${s}`, verify: (s, hash) => hash === `hash:${s}` };

/**
 * Um aparelho simulado: banco em memória, as regras do app e o motor de
 * sincronização falando com a nuvem como a conta `cloudUserId`.
 *
 * @param {object} options
 * @param {string} options.workspaceId o workspace (o mesmo em todos os aparelhos que o compartilham)
 * @param {object} [options.api] troca a API (para simular falhas de rede)
 */
export async function createDevice(cloud, cloudUserId, { workspaceId, clock, api, name = 'aparelho', batchSize, pageSize } = {}) {
  const store = createMemoryStore({ clock });
  const userId = globalThis.crypto.randomUUID();
  await store.users.createWithWorkspace({
    user: { id: userId, fullName: name, email: `${name}-${userId}@exemplo.com`, passwordHash: 'x' },
    workspace: { id: workspaceId, name: 'Pessoal' }
  });
  const session = { userId, workspaceId };
  const rules = createRules(store, { passwords });
  const device = {
    name,
    store,
    rules,
    session,
    api: api || cloudApi(cloud, cloudUserId),
    engine: null,
    sync: () => device.engine.sync(workspaceId),
    resendAll: () => device.engine.resendAll(workspaceId),
    snapshot: () => snapshot(rules, session),
    pending: async () => {
      const pending = await store.sync.listPending(workspaceId);
      return pending.categories.length + pending.banks.length + pending.transactions.length;
    }
  };
  device.engine = createSyncEngine({ store, api: { ensureWorkspace: (...a) => device.api.ensureWorkspace(...a), push: (...a) => device.api.push(...a), pull: (...a) => device.api.pull(...a) }, batchSize, pageSize });
  return device;
}

/** O que a pessoa vê no aparelho, num formato comparável entre aparelhos. */
export async function snapshot(rules, session) {
  const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const transactions = (await rules.transactions.listTransactions(session))
    .map((t) => ({
      id: t.id, transactionType: t.transactionType, amount: t.amount, occurredOn: t.occurredOn, description: t.description,
      categoryId: t.categoryId, bankId: t.bankId, status: t.status, category: t.category && t.category.name, bank: t.bank && t.bank.name
    }))
    .sort(byId);
  const banks = (await rules.banks.listBanks(session)).map((b) => ({ ...b })).sort(byId);
  const categories = (await rules.categories.listCategories(session)).map((c) => ({ id: c.id, name: c.name })).sort(byId);
  return { transactions, banks, categories };
}
