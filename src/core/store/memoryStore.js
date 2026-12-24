const { DEFAULT_CATEGORIES } = require('../defaultCategories');

/** Versão do formato de exportState (mude se a estrutura do estado mudar). */
const STATE_VERSION = 1;

/**
 * Armazenamento em memória que cumpre o contrato de src/core/rules/STORE.md
 * (confere em tests/core/memoryStore.test.js, com a mesma bateria do SQLite).
 *
 * Usos:
 * - na versão web, é o banco do navegador: o estado inteiro fica em memória e é
 *   guardado no IndexedDB (src/platform/web);
 * - nos testes, simula vários aparelhos ao mesmo tempo (cada createMemoryStore() é
 *   um aparelho).
 *
 * Imita o que o SQLite do desktop faz por conta própria: campos obrigatórios,
 * chaves estrangeiras, exclusão lógica, transações (tudo ou nada) e o gatilho que
 * registra as alterações locais (localRevision).
 *
 * @param {object} [options]
 * @param {() => Date} [options.clock] relógio do aparelho (os testes de conflito controlam o horário)
 */
function createMemoryStore({ clock = () => new Date() } = {}) {
  let db = {
    users: new Map(),
    workspaces: new Map(),
    members: [],
    categories: new Map(),
    banks: new Map(),
    transactions: new Map(),
    cursors: new Map()
  };

  const start = new Date('2026-01-01T00:00:00Z');
  for (const category of DEFAULT_CATEGORIES) {
    db.categories.set(category.id, {
      id: category.id, legacyId: category.legacyId, name: category.name, workspaceId: null,
      createdAt: start, updatedAt: start, deletedAt: null, version: 0, localRevision: 0, syncedRevision: 0
    });
  }

  const SYNC_COLUMNS = ['version', 'localRevision', 'syncedRevision'];
  const now = () => new Date(clock().getTime());
  const copy = (row) => structuredClone(row);
  /** Leitura normal: sem as colunas da sincronização. */
  const out = (row) => {
    if (!row) return null;
    const result = copy(row);
    for (const column of SYNC_COLUMNS) delete result[column];
    return result;
  };
  const live = (row) => row.deletedAt === null;
  const tableOf = (table) => {
    if (!['categories', 'banks', 'transactions'].includes(table)) throw new Error(`Tabela sem sincronização: ${table}`);
    return db[table];
  };

  /** Tudo ou nada: se fn falhar, o banco volta a ser como era. */
  function atomic(fn) {
    const snapshot = structuredClone(db);
    try {
      return fn();
    } catch (error) {
      db = snapshot;
      throw error;
    }
  }

  // Campos obrigatórios (NOT NULL) e valores padrão, como no SQLite.
  const REQUIRED = {
    categories: ['id', 'name'],
    banks: ['id', 'workspaceId', 'name', 'balanceCents', 'isActive'],
    transactions: ['id', 'workspaceId', 'transactionType', 'amountCents', 'occurredOn', 'description', 'categoryId', 'status']
  };
  const DEFAULTS = { categories: { legacyId: null }, banks: { isActive: true }, transactions: { bankId: null, userId: null, status: 1 } };

  function checkRow(table, row) {
    for (const field of REQUIRED[table]) {
      if (row[field] === null || row[field] === undefined) throw new Error(`NOT NULL constraint failed: ${table}.${field}`);
    }
    if (row.workspaceId && !db.workspaces.has(row.workspaceId)) throw new Error(`FOREIGN KEY constraint failed: ${table}.workspaceId`);
    if (table === 'transactions') {
      if (!db.categories.has(row.categoryId)) throw new Error('FOREIGN KEY constraint failed: transactions.categoryId');
      if (row.bankId && !db.banks.has(row.bankId)) throw new Error('FOREIGN KEY constraint failed: transactions.bankId');
    }
  }

  /** Inserção local: fica pendente de envio. */
  function insertRow(table, input) {
    const rows = db[table];
    if (rows.has(input.id)) throw new Error(`UNIQUE constraint failed: ${table}.id`);
    const at = now();
    const row = {
      ...DEFAULTS[table],
      workspaceId: null,
      ...copy(input),
      createdAt: input.createdAt ? new Date(input.createdAt) : at,
      updatedAt: at,
      deletedAt: null,
      version: 0,
      localRevision: 1,
      syncedRevision: 0
    };
    checkRow(table, row);
    rows.set(row.id, row);
    return row;
  }

  /** Alteração local: sobe o localRevision (o que o gatilho faz no SQLite). */
  function touch(table, row, changes) {
    const next = { ...row, ...copy(changes), updatedAt: now(), localRevision: row.localRevision + 1 };
    checkRow(table, next);
    db[table].set(row.id, next);
    return next;
  }

  const softDelete = (table, row) => touch(table, row, { deletedAt: now() });

  const usage = (workspaceId, match = {}) =>
    [...db.transactions.values()].filter(
      (t) => live(t) && t.workspaceId === workspaceId &&
        (match.bankId === undefined || t.bankId === match.bankId) &&
        (match.categoryId === undefined || t.categoryId === match.categoryId)
    );

  const users = {
    count: async () => db.users.size,
    findByEmail: async (email) => out([...db.users.values()].find((u) => u.email === email)),
    findByEmailIgnoringCase: async (email) => out([...db.users.values()].find((u) => u.email.toLowerCase() === email)),
    async findPersonalWorkspaceId(userId) {
      const owned = db.members.filter((m) => m.userId === userId && m.role === 'owner');
      return owned.length ? owned[0].workspaceId : null;
    },
    async createWithWorkspace({ user, workspace }) {
      atomic(() => {
        if (db.users.has(user.id) || [...db.users.values()].some((u) => u.email === user.email)) throw new Error('UNIQUE constraint failed: users');
        db.users.set(user.id, { ...copy(user), createdAt: now(), updatedAt: now() });
        if (db.workspaces.has(workspace.id)) throw new Error('UNIQUE constraint failed: workspaces.id');
        db.workspaces.set(workspace.id, { ...copy(workspace), createdAt: now(), updatedAt: now() });
        db.members.push({ workspaceId: workspace.id, userId: user.id, role: 'owner' });
      });
    }
  };

  const visible = (workspaceId) => (c) => live(c) && (c.workspaceId === null || c.workspaceId === workspaceId);

  const categories = {
    listVisible: async (workspaceId) => [...db.categories.values()].filter(visible(workspaceId)).map(out),
    listOwn: async (workspaceId) => [...db.categories.values()].filter((c) => live(c) && c.workspaceId === workspaceId).map(out),
    listDefaults: async () => [...db.categories.values()].filter((c) => live(c) && c.workspaceId === null).map(out),
    findVisible: async (workspaceId, id) => out([...db.categories.values()].find((c) => c.id === id && visible(workspaceId)(c))),
    insert: async (row) => out(insertRow('categories', row)),
    async update(workspaceId, id, changes) {
      const row = db.categories.get(id);
      if (!row || !live(row) || row.workspaceId !== workspaceId) return null;
      return out(touch('categories', row, changes));
    },
    async remove(workspaceId, id, options = {}) {
      atomic(() => {
        if (options.transactionsTo !== undefined) {
          for (const tx of usage(workspaceId, { categoryId: id })) touch('transactions', tx, { categoryId: options.transactionsTo });
        }
        const row = db.categories.get(id);
        if (row && live(row) && row.workspaceId === workspaceId) softDelete('categories', row);
      });
    }
  };

  const ownBank = (workspaceId, id) => {
    const row = db.banks.get(id);
    return row && live(row) && row.workspaceId === workspaceId ? row : null;
  };

  const banks = {
    list: async (workspaceId) => [...db.banks.values()].filter((b) => live(b) && b.workspaceId === workspaceId).map(out),
    find: async (workspaceId, id) => out(ownBank(workspaceId, id)),
    insert: async (row) => out(insertRow('banks', row)),
    async update(workspaceId, id, changes) {
      const row = ownBank(workspaceId, id);
      return row ? out(touch('banks', row, changes)) : null;
    },
    async remove(workspaceId, id, options = {}) {
      atomic(() => {
        if (options.transactionsTo !== undefined) {
          for (const tx of usage(workspaceId, { bankId: id })) touch('transactions', tx, { bankId: options.transactionsTo });
        }
        const row = ownBank(workspaceId, id);
        if (row) softDelete('banks', row);
      });
    }
  };

  const ownTransaction = (workspaceId, id) => {
    const row = db.transactions.get(id);
    return row && live(row) && row.workspaceId === workspaceId ? row : null;
  };

  const transactions = {
    async list(workspaceId, range) {
      return [...db.transactions.values()]
        .filter((t) => live(t) && t.workspaceId === workspaceId && (!range || (t.occurredOn >= range.from && t.occurredOn <= range.to)))
        .map(out);
    },
    count: async (workspaceId, match) => usage(workspaceId, match).length,
    insert: async (row) => out(insertRow('transactions', row)),
    async insertMany(rows) {
      atomic(() => rows.forEach((row) => insertRow('transactions', row)));
    },
    async update(workspaceId, id, changes) {
      const row = ownTransaction(workspaceId, id);
      if (!row) return 0;
      touch('transactions', row, changes);
      return 1;
    },
    async remove(workspaceId, id) {
      const row = ownTransaction(workspaceId, id);
      if (!row) return 0;
      softDelete('transactions', row);
      return 1;
    }
  };

  const workspaces = {
    async get(workspaceId) {
      const workspace = db.workspaces.get(workspaceId);
      return workspace ? { id: workspace.id, name: workspace.name } : null;
    },
    async adopt(fromId, toId) {
      if (fromId === toId) return;
      atomic(() => {
        if (db.workspaces.has(toId)) {
          throw Object.assign(new Error('Este workspace já está em uso por outra conta deste aparelho.'), { code: 'WORKSPACE_IN_USE' });
        }
        const from = db.workspaces.get(fromId);
        if (!from) throw new Error('Workspace não encontrado.');
        db.workspaces.set(toId, { ...from, id: toId });
        for (const table of ['categories', 'banks', 'transactions']) {
          for (const row of [...db[table].values()]) if (row.workspaceId === fromId) touch(table, row, { workspaceId: toId });
        }
        for (const member of db.members) if (member.workspaceId === fromId) member.workspaceId = toId;
        db.workspaces.delete(fromId);
        db.cursors.delete(fromId);
      });
    },
    async counts(workspaceId) {
      return {
        categories: (await categories.listOwn(workspaceId)).length,
        banks: (await banks.list(workspaceId)).length,
        transactions: (await transactions.list(workspaceId)).length
      };
    },
    safetyCopy: async () => null,
    async replaceData(workspaceId, data) {
      atomic(() => {
        for (const table of ['transactions', 'banks', 'categories']) {
          for (const row of [...db[table].values()]) if (live(row) && row.workspaceId === workspaceId) softDelete(table, row);
        }
        data.categories.forEach((row) => insertRow('categories', row));
        data.banks.forEach((row) => insertRow('banks', row));
        data.transactions.forEach((row) => insertRow('transactions', row));
      });
    }
  };

  const REMOTE_FIELDS = {
    categories: ['name'],
    banks: ['name', 'balanceCents', 'isActive'],
    transactions: ['transactionType', 'amountCents', 'occurredOn', 'description', 'categoryId', 'bankId', 'status']
  };

  const sync = {
    async listPending(workspaceId) {
      const pending = (table) =>
        [...db[table].values()]
          .filter((r) => r.workspaceId === workspaceId && r.localRevision > r.syncedRevision)
          .sort((a, b) => a.localRevision - b.localRevision || (a.id < b.id ? -1 : 1))
          .map(copy);
      return { categories: pending('categories'), banks: pending('banks'), transactions: pending('transactions') };
    },
    async markSynced(workspaceId, table, id, { localRevision, version }) {
      if (!Number.isSafeInteger(localRevision) || !Number.isSafeInteger(version)) {
        throw new Error('markSynced precisa de localRevision e version inteiros.');
      }
      const rows = tableOf(table);
      const row = rows.get(id);
      if (!row || row.workspaceId !== workspaceId) return 0;
      rows.set(id, { ...row, version, syncedRevision: Math.max(row.syncedRevision, localRevision) });
      return 1;
    },
    getCursor: async (workspaceId) => db.cursors.get(workspaceId) || 0,
    async setCursor(workspaceId, cursor) {
      if (!Number.isSafeInteger(cursor) || cursor < 0) throw new Error('O cursor precisa ser um inteiro positivo.');
      db.cursors.set(workspaceId, cursor);
    },
    async applyRemote(workspaceId, table, remote, options = {}) {
      const rows = tableOf(table);
      if (!remote || !remote.id || !Number.isSafeInteger(remote.version)) {
        throw new Error('applyRemote precisa do registro com id e version inteira.');
      }
      const values = {
        ...Object.fromEntries(REMOTE_FIELDS[table].map((field) => [field, remote[field]])),
        updatedAt: new Date(remote.updatedAt),
        deletedAt: remote.deletedAt ? new Date(remote.deletedAt) : null,
        version: remote.version
      };
      const local = rows.get(remote.id);
      if (!local) {
        const row = {
          ...DEFAULTS[table],
          id: remote.id,
          workspaceId,
          ...values,
          createdAt: new Date(remote.createdAt),
          localRevision: 0,
          syncedRevision: 0,
          ...(table === 'transactions' ? { userId: null } : {})
        };
        checkRow(table, row);
        rows.set(row.id, row);
        return 'inserted';
      }
      if (local.workspaceId !== workspaceId) throw new Error('O registro recebido é de outro workspace.');
      if (options.expectedLocalRevision !== undefined) {
        if (local.localRevision !== options.expectedLocalRevision) return 'kept-local';
      } else {
        if (local.localRevision > local.syncedRevision) return 'kept-local';
        if (local.version >= remote.version) return 'unchanged';
      }
      const next = { ...local, ...values, syncedRevision: local.localRevision };
      checkRow(table, next);
      rows.set(local.id, next);
      return 'applied';
    },
    async markAllForResend(workspaceId) {
      for (const table of ['categories', 'banks', 'transactions']) {
        for (const row of [...db[table].values()]) {
          if (row.workspaceId === workspaceId) db[table].set(row.id, { ...row, version: 0, syncedRevision: row.localRevision - 1 });
        }
      }
      db.cursors.set(workspaceId, 0);
    }
  };

  /**
   * Estado completo do banco, para guardar (ex.: no IndexedDB do navegador). É um
   * objeto que o structuredClone copia (Map, Date), sem funções.
   */
  const exportState = () => structuredClone({ version: STATE_VERSION, db });

  /** Volta a um estado exportado por exportState (recusa um formato desconhecido). */
  function importState(state) {
    if (!state || state.version !== STATE_VERSION || !state.db) throw new Error('Estado salvo em formato desconhecido.');
    db = structuredClone(state.db);
  }

  return { users, categories, banks, transactions, workspaces, sync, schemaName: () => 'memoria', exportState, importState };
}

module.exports = { createMemoryStore, STATE_VERSION };
