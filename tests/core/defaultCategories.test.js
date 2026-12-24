import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { DEFAULT_CATEGORIES } = require('../../src/core/defaultCategories');
const { DEFAULT_CATEGORIES: MIGRATION_NAMES } = require('../../src/server/database/migrations/0002-categorias-padrao');
const { DEFAULT_CATEGORY_IDS } = require('../../src/server/database/migrations/0005-uuid-e-exclusao-logica');
const { createMemoryStore, STATE_VERSION } = require('../../src/core/store/memoryStore');

// A nuvem (supabase/migrations) é comparada com as migrações do desktop em tests/cloud/schema.test.js.
describe('categorias padrão do core', () => {
  it('são as mesmas das migrações do desktop (UUIDs, números e nomes)', () => {
    expect(DEFAULT_CATEGORIES.map((c) => ({ ...c }))).toEqual(
      MIGRATION_NAMES.map((c) => ({ id: DEFAULT_CATEGORY_IDS[c.id], legacyId: c.id, name: c.name }))
    );
  });

  it('não podem ser alteradas em tempo de execução', () => {
    expect(Object.isFrozen(DEFAULT_CATEGORIES)).toBe(true);
    expect(DEFAULT_CATEGORIES.every((c) => Object.isFrozen(c))).toBe(true);
  });
});

describe('armazenamento em memória: guardar e recarregar (o banco do navegador)', () => {
  it('exportState/importState devolvem exatamente os mesmos dados e pendências', async () => {
    const store = createMemoryStore();
    const user = { id: globalThis.crypto.randomUUID(), fullName: 'Ana', email: 'ana@exemplo.com', passwordHash: 'x' };
    const workspaceId = globalThis.crypto.randomUUID();
    await store.users.createWithWorkspace({ user, workspace: { id: workspaceId, name: 'Pessoal' } });
    const bank = await store.banks.insert({ id: globalThis.crypto.randomUUID(), workspaceId, name: 'Nubank', balanceCents: 100, isActive: true });
    await store.sync.setCursor(workspaceId, 9);

    const saved = store.exportState();
    expect(saved.version).toBe(STATE_VERSION);
    const reopened = createMemoryStore();
    reopened.importState(saved);
    expect(await reopened.banks.find(workspaceId, bank.id)).toEqual(await store.banks.find(workspaceId, bank.id));
    expect(await reopened.sync.listPending(workspaceId)).toEqual(await store.sync.listPending(workspaceId));
    expect(await reopened.sync.getCursor(workspaceId)).toBe(9);
    expect(await reopened.users.findPersonalWorkspaceId(user.id)).toBe(workspaceId);
  });

  it('o estado exportado é uma cópia: mudar um não muda o outro', async () => {
    const store = createMemoryStore();
    const saved = store.exportState();
    const user = { id: globalThis.crypto.randomUUID(), fullName: 'Ana', email: 'ana@exemplo.com', passwordHash: 'x' };
    await store.users.createWithWorkspace({ user, workspace: { id: globalThis.crypto.randomUUID(), name: 'Pessoal' } });
    expect(saved.db.users.size).toBe(0);
  });

  it('recusa um estado em formato desconhecido', () => {
    expect(() => createMemoryStore().importState({ version: 999, db: {} })).toThrow(/formato desconhecido/);
    expect(() => createMemoryStore().importState(null)).toThrow();
  });
});
