import { describe, it, expect, beforeAll, beforeEach } from 'vitest';

/**
 * Teste de contrato do armazenamento (veja src/core/rules/STORE.md).
 *
 * Todo armazenamento (desktop, web, celular) roda esta mesma bateria. Assim as
 * regras do core funcionam igual em todos.
 *
 * @param {string} name nome do armazenamento
 * @param {object} options
 * @param {() => object} options.store o armazenamento
 * @param {() => Promise<void>} options.setup prepara o banco de dados (uma vez)
 * @param {() => Promise<void>} options.reset apaga os dados entre os testes (mantém as categorias padrão)
 */
export function describeStoreContract(name, { store: getStore, setup, reset }) {
  let store;
  let n = 0;
  const id = () => globalThis.crypto.randomUUID();
  const isPlain = (value) => value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;

  async function workspace(email = `pessoa${++n}@exemplo.com`) {
    const user = { id: id(), fullName: 'Pessoa', email, passwordHash: 'hash' };
    const ws = { id: id(), name: 'Pessoal' };
    await store.users.createWithWorkspace({ user, workspace: ws });
    return { userId: user.id, workspaceId: ws.id };
  }

  const bankRow = (ws, overrides = {}) => ({ id: id(), workspaceId: ws.workspaceId, name: 'Banco', balanceCents: 1000, isActive: true, ...overrides });
  const txRow = (ws, categoryId, overrides = {}) => ({
    id: id(),
    workspaceId: ws.workspaceId,
    userId: ws.userId,
    transactionType: 'despesa',
    amountCents: 4590,
    occurredOn: '2026-01-10',
    description: 'Mercado',
    categoryId,
    bankId: null,
    status: 1,
    ...overrides
  });

  describe(`Contrato do armazenamento: ${name}`, () => {
    let ana;
    let bruno;
    let defaultCategory;

    beforeAll(async () => {
      await setup();
      store = getStore();
    });

    beforeEach(async () => {
      await reset();
      ana = await workspace('ana@exemplo.com');
      bruno = await workspace('bruno@exemplo.com');
      [defaultCategory] = await store.categories.listDefaults();
    });

    describe('users', () => {
      it('cria a conta com o workspace pessoal e a encontra pelo e-mail', async () => {
        expect(await store.users.count()).toBe(2);
        const found = await store.users.findByEmail('ana@exemplo.com');
        expect(isPlain(found)).toBe(true);
        expect(found).toMatchObject({ id: ana.userId, email: 'ana@exemplo.com', passwordHash: 'hash' });
        expect(await store.users.findPersonalWorkspaceId(ana.userId)).toBe(ana.workspaceId);
      });

      it('busca exata diferencia maiúsculas; a outra busca não', async () => {
        await workspace('Bia@Exemplo.com');
        expect(await store.users.findByEmail('bia@exemplo.com')).toBeNull();
        expect(await store.users.findByEmailIgnoringCase('bia@exemplo.com')).toMatchObject({ email: 'Bia@Exemplo.com' });
      });

      it('conta sem workspace e e-mail inexistente devolvem null', async () => {
        expect(await store.users.findByEmail('ninguem@exemplo.com')).toBeNull();
        expect(await store.users.findPersonalWorkspaceId(id())).toBeNull();
      });

      it('createWithWorkspace é tudo ou nada', async () => {
        const repeated = { id: id(), fullName: 'Outra', email: 'outra@exemplo.com', passwordHash: 'hash' };
        // O workspace usa o ID de um que já existe: a criação falha e a conta não pode ficar.
        await expect(store.users.createWithWorkspace({ user: repeated, workspace: { id: ana.workspaceId, name: 'X' } })).rejects.toThrow();
        expect(await store.users.findByEmail('outra@exemplo.com')).toBeNull();
        expect(await store.users.count()).toBe(2);
      });
    });

    describe('categories', () => {
      it('as 8 padrão não têm dono e todos as enxergam', async () => {
        const defaults = await store.categories.listDefaults();
        expect(defaults).toHaveLength(8);
        expect(defaults.every((c) => c.workspaceId === null && isPlain(c))).toBe(true);
        const visible = await store.categories.findVisible(bruno.workspaceId, defaultCategory.id);
        expect(isPlain(visible)).toBe(true);
        expect(visible).toMatchObject({ id: defaultCategory.id });
      });

      it('cada workspace só enxerga as próprias, além das padrão', async () => {
        const created = await store.categories.insert({ id: id(), name: 'Pets', workspaceId: ana.workspaceId });
        expect(isPlain(created)).toBe(true);
        expect(created).toMatchObject({ name: 'Pets', workspaceId: ana.workspaceId });

        expect((await store.categories.listVisible(ana.workspaceId)).map((c) => c.name)).toContain('Pets');
        expect((await store.categories.listVisible(bruno.workspaceId)).map((c) => c.name)).not.toContain('Pets');
        expect(await store.categories.listOwn(ana.workspaceId)).toEqual([expect.objectContaining({ id: created.id, name: 'Pets' })]);
        expect(await store.categories.listOwn(bruno.workspaceId)).toEqual([]);
        expect(await store.categories.findVisible(bruno.workspaceId, created.id)).toBeNull();
      });

      it('update altera só no próprio workspace', async () => {
        const created = await store.categories.insert({ id: id(), name: 'Pets', workspaceId: ana.workspaceId });
        expect(await store.categories.update(bruno.workspaceId, created.id, { name: 'Invasão' })).toBeNull();
        const renamed = await store.categories.update(ana.workspaceId, created.id, { name: 'Animais' });
        expect(isPlain(renamed)).toBe(true);
        expect(renamed).toMatchObject({ id: created.id, name: 'Animais' });
      });

      it('remove esconde a categoria e, com transactionsTo, move as transações', async () => {
        const pets = await store.categories.insert({ id: id(), name: 'Pets', workspaceId: ana.workspaceId });
        await store.transactions.insert(txRow(ana, pets.id));
        await store.categories.remove(ana.workspaceId, pets.id, { transactionsTo: defaultCategory.id });

        expect(await store.categories.findVisible(ana.workspaceId, pets.id)).toBeNull();
        expect(await store.categories.listOwn(ana.workspaceId)).toEqual([]);
        expect(await store.transactions.count(ana.workspaceId, { categoryId: pets.id })).toBe(0);
        expect(await store.transactions.count(ana.workspaceId, { categoryId: defaultCategory.id })).toBe(1);
      });

      it('remove não toca em categoria de outro workspace', async () => {
        const pets = await store.categories.insert({ id: id(), name: 'Pets', workspaceId: ana.workspaceId });
        await store.categories.remove(bruno.workspaceId, pets.id, {});
        expect(await store.categories.findVisible(ana.workspaceId, pets.id)).not.toBeNull();
      });
    });

    describe('banks', () => {
      it('cada workspace só enxerga os próprios bancos; isActive é booleano', async () => {
        const nubank = await store.banks.insert(bankRow(ana, { name: 'Nubank' }));
        expect(isPlain(nubank)).toBe(true);
        expect(nubank).toMatchObject({ name: 'Nubank', balanceCents: 1000, isActive: true });

        const [listed] = await store.banks.list(ana.workspaceId);
        expect(isPlain(listed)).toBe(true);
        expect(listed.isActive).toBe(true);
        expect(await store.banks.list(bruno.workspaceId)).toEqual([]);
        expect(await store.banks.find(bruno.workspaceId, nubank.id)).toBeNull();
        const found = await store.banks.find(ana.workspaceId, nubank.id);
        expect(isPlain(found)).toBe(true);
        expect(found).toMatchObject({ id: nubank.id, isActive: true });
      });

      it('update devolve como ficou; em outro workspace devolve null', async () => {
        const bank = await store.banks.insert(bankRow(ana));
        expect(await store.banks.update(bruno.workspaceId, bank.id, { isActive: false })).toBeNull();
        const updated = await store.banks.update(ana.workspaceId, bank.id, { isActive: false, balanceCents: 0 });
        expect(updated).toMatchObject({ id: bank.id, isActive: false, balanceCents: 0 });
        expect((await store.banks.find(ana.workspaceId, bank.id)).isActive).toBe(false);
      });

      it('remove com transactionsTo null deixa as transações sem banco', async () => {
        const bank = await store.banks.insert(bankRow(ana));
        await store.transactions.insert(txRow(ana, defaultCategory.id, { bankId: bank.id }));
        await store.banks.remove(ana.workspaceId, bank.id, { transactionsTo: null });

        expect(await store.banks.find(ana.workspaceId, bank.id)).toBeNull();
        expect(await store.banks.list(ana.workspaceId)).toEqual([]);
        const [tx] = await store.transactions.list(ana.workspaceId);
        expect(tx.bankId).toBeNull();
      });

      it('remove com transactionsTo move as transações para outro banco', async () => {
        const from = await store.banks.insert(bankRow(ana, { name: 'A' }));
        const to = await store.banks.insert(bankRow(ana, { name: 'B' }));
        await store.transactions.insert(txRow(ana, defaultCategory.id, { bankId: from.id }));
        await store.banks.remove(ana.workspaceId, from.id, { transactionsTo: to.id });
        expect(await store.transactions.count(ana.workspaceId, { bankId: to.id })).toBe(1);
      });
    });

    describe('transactions', () => {
      it('insert devolve a transação criada, com createdAt', async () => {
        const row = txRow(ana, defaultCategory.id);
        const created = await store.transactions.insert(row);
        expect(isPlain(created)).toBe(true);
        expect(created).toMatchObject({ ...row });
        expect(Number.isNaN(new Date(created.createdAt).getTime())).toBe(false);
      });

      it('list filtra por workspace e, com range, pelas datas (inclusive)', async () => {
        for (const occurredOn of ['2026-01-01', '2026-01-10', '2026-01-20', '2026-02-01']) {
          await store.transactions.insert(txRow(ana, defaultCategory.id, { occurredOn }));
        }
        await store.transactions.insert(txRow(bruno, defaultCategory.id));

        expect(await store.transactions.list(ana.workspaceId)).toHaveLength(4);
        const inRange = await store.transactions.list(ana.workspaceId, { from: '2026-01-10', to: '2026-01-20' });
        expect(inRange.map((t) => t.occurredOn).sort()).toEqual(['2026-01-10', '2026-01-20']);
        expect(inRange.every(isPlain)).toBe(true);
      });

      it('count conta por workspace, banco e categoria', async () => {
        const bank = await store.banks.insert(bankRow(ana));
        await store.transactions.insert(txRow(ana, defaultCategory.id, { bankId: bank.id }));
        await store.transactions.insert(txRow(ana, defaultCategory.id));
        await store.transactions.insert(txRow(bruno, defaultCategory.id));

        expect(await store.transactions.count(ana.workspaceId)).toBe(2);
        expect(await store.transactions.count(ana.workspaceId, { bankId: bank.id })).toBe(1);
        expect(await store.transactions.count(ana.workspaceId, { categoryId: defaultCategory.id })).toBe(2);
      });

      it('update e remove só no próprio workspace, e devolvem quantas mudaram', async () => {
        const tx = await store.transactions.insert(txRow(ana, defaultCategory.id));
        expect(await store.transactions.update(bruno.workspaceId, tx.id, { status: 0 })).toBe(0);
        expect(await store.transactions.remove(bruno.workspaceId, tx.id)).toBe(0);

        expect(await store.transactions.update(ana.workspaceId, tx.id, { status: 0, amountCents: 100 })).toBe(1);
        const [stored] = await store.transactions.list(ana.workspaceId);
        expect(stored).toMatchObject({ status: 0, amountCents: 100 });
      });

      it('excluída some das leituras e contagens e não pode ser alterada', async () => {
        const tx = await store.transactions.insert(txRow(ana, defaultCategory.id));
        expect(await store.transactions.remove(ana.workspaceId, tx.id)).toBe(1);
        expect(await store.transactions.list(ana.workspaceId)).toEqual([]);
        expect(await store.transactions.count(ana.workspaceId)).toBe(0);
        expect(await store.transactions.update(ana.workspaceId, tx.id, { status: 0 })).toBe(0);
        expect(await store.transactions.remove(ana.workspaceId, tx.id)).toBe(0);
      });

      it('insertMany grava todas ou nenhuma', async () => {
        const good = txRow(ana, defaultCategory.id);
        const bad = txRow(ana, defaultCategory.id, { description: null });
        await expect(store.transactions.insertMany([good, bad])).rejects.toThrow();
        expect(await store.transactions.count(ana.workspaceId)).toBe(0);

        await store.transactions.insertMany([good, txRow(ana, defaultCategory.id)]);
        expect(await store.transactions.count(ana.workspaceId)).toBe(2);
      });
    });

    describe('workspaces', () => {
      it('counts conta só os dados próprios do workspace', async () => {
        await store.categories.insert({ id: id(), name: 'Pets', workspaceId: ana.workspaceId });
        await store.banks.insert(bankRow(ana));
        await store.transactions.insert(txRow(ana, defaultCategory.id));
        await store.transactions.insert(txRow(bruno, defaultCategory.id));
        expect(await store.workspaces.counts(ana.workspaceId)).toEqual({ categories: 1, banks: 1, transactions: 1 });
      });

      it('replaceData troca os dados do workspace sem tocar nos de outro', async () => {
        await store.banks.insert(bankRow(ana, { name: 'Antigo' }));
        await store.transactions.insert(txRow(ana, defaultCategory.id));
        await store.transactions.insert(txRow(bruno, defaultCategory.id));

        const pets = { id: id(), name: 'Pets', workspaceId: ana.workspaceId };
        const bank = bankRow(ana, { name: 'Novo' });
        await store.workspaces.replaceData(ana.workspaceId, {
          categories: [pets],
          banks: [bank],
          transactions: [txRow(ana, pets.id, { bankId: bank.id }), txRow(ana, defaultCategory.id)]
        });

        expect((await store.banks.list(ana.workspaceId)).map((b) => b.name)).toEqual(['Novo']);
        expect(await store.workspaces.counts(ana.workspaceId)).toEqual({ categories: 1, banks: 1, transactions: 2 });
        expect(await store.transactions.count(bruno.workspaceId)).toBe(1);
      });

      it('replaceData é tudo ou nada', async () => {
        await store.banks.insert(bankRow(ana, { name: 'Antigo' }));
        await expect(
          store.workspaces.replaceData(ana.workspaceId, {
            categories: [],
            banks: [bankRow(ana, { name: 'Novo' })],
            transactions: [txRow(ana, defaultCategory.id, { description: null })]
          })
        ).rejects.toThrow();
        expect((await store.banks.list(ana.workspaceId)).map((b) => b.name)).toEqual(['Antigo']);
      });
    });

    describe('sync (pendências de envio)', () => {
      const pendingIds = async (ws) => {
        const pending = await store.sync.listPending(ws.workspaceId);
        return Object.fromEntries(Object.entries(pending).map(([table, rows]) => [table, rows.map((r) => r.id).sort()]));
      };
      const pendingRow = async (ws, table, rowId) => (await store.sync.listPending(ws.workspaceId))[table].find((r) => r.id === rowId);
      const confirm = async (ws, table, row, version) =>
        store.sync.markSynced(ws.workspaceId, table, row.id, { localRevision: row.localRevision, version });

      it('nada pendente num workspace novo; as categorias padrão nunca ficam pendentes', async () => {
        expect(await store.sync.listPending(ana.workspaceId)).toEqual({ categories: [], banks: [], transactions: [] });
      });

      it('registro novo fica pendente, nunca enviado (version 0), com os campos completos', async () => {
        const bank = await store.banks.insert(bankRow(ana));
        const row = await pendingRow(ana, 'banks', bank.id);
        expect(isPlain(row)).toBe(true);
        expect(row).toMatchObject({ id: bank.id, name: 'Banco', balanceCents: 1000, isActive: true, version: 0, localRevision: 1, deletedAt: null });
        expect(row.syncedRevision).toBeLessThan(row.localRevision);
      });

      it('as leituras normais não mostram as colunas da sincronização', async () => {
        const bank = await store.banks.insert(bankRow(ana));
        for (const row of [bank, await store.banks.find(ana.workspaceId, bank.id), ...(await store.banks.list(ana.workspaceId))]) {
          expect(row).not.toHaveProperty('localRevision');
          expect(row).not.toHaveProperty('syncedRevision');
          expect(row).not.toHaveProperty('version');
        }
      });

      it('markSynced tira da lista, guarda a versão e não mexe no updatedAt', async () => {
        const tx = await store.transactions.insert(txRow(ana, defaultCategory.id));
        const row = await pendingRow(ana, 'transactions', tx.id);
        const updatedAt = (stored) => new Date(stored.updatedAt).getTime();
        const before = updatedAt((await store.transactions.list(ana.workspaceId))[0]);
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(await confirm(ana, 'transactions', row, 1)).toBe(1);
        expect((await pendingIds(ana)).transactions).toEqual([]);
        expect(updatedAt((await store.transactions.list(ana.workspaceId))[0])).toBe(before);

        await store.transactions.update(ana.workspaceId, tx.id, { status: 0 });
        const again = await pendingRow(ana, 'transactions', tx.id);
        expect(again).toMatchObject({ version: 1, status: 0 });
        expect(again.localRevision).toBeGreaterThan(row.localRevision);
      });

      it('alteração feita durante o envio continua pendente, já com a versão nova', async () => {
        const bank = await store.banks.insert(bankRow(ana));
        const sent = await pendingRow(ana, 'banks', bank.id);
        await store.banks.update(ana.workspaceId, bank.id, { name: 'Renomeado enquanto enviava' });
        await confirm(ana, 'banks', sent, 1);

        const row = await pendingRow(ana, 'banks', bank.id);
        expect(row).toMatchObject({ name: 'Renomeado enquanto enviava', version: 1 });
      });

      it('confirmação repetida ou atrasada não esconde alteração nova', async () => {
        const bank = await store.banks.insert(bankRow(ana));
        const first = await pendingRow(ana, 'banks', bank.id);
        await confirm(ana, 'banks', first, 1);
        await store.banks.update(ana.workspaceId, bank.id, { balanceCents: 5 });
        const second = await pendingRow(ana, 'banks', bank.id);
        await confirm(ana, 'banks', second, 2);
        await confirm(ana, 'banks', first, 1); // chegou atrasada
        expect((await pendingIds(ana)).banks).toEqual([]);
      });

      it('exclusão vira pendência com deletedAt (para chegar aos outros aparelhos)', async () => {
        const tx = await store.transactions.insert(txRow(ana, defaultCategory.id));
        await confirm(ana, 'transactions', await pendingRow(ana, 'transactions', tx.id), 1);
        await store.transactions.remove(ana.workspaceId, tx.id);
        const row = await pendingRow(ana, 'transactions', tx.id);
        expect(row.deletedAt).not.toBeNull();
        expect(row.version).toBe(1);
      });

      it('remover banco ou categoria deixa pendentes a exclusão e as transações movidas', async () => {
        const bank = await store.banks.insert(bankRow(ana));
        const pets = await store.categories.insert({ id: id(), name: 'Pets', workspaceId: ana.workspaceId });
        const tx = await store.transactions.insert(txRow(ana, pets.id, { bankId: bank.id }));
        const pending = await store.sync.listPending(ana.workspaceId);
        for (const [table, rows] of Object.entries(pending)) for (const row of rows) await confirm(ana, table, row, 1);

        await store.banks.remove(ana.workspaceId, bank.id, { transactionsTo: null });
        await store.categories.remove(ana.workspaceId, pets.id, { transactionsTo: defaultCategory.id });
        expect(await pendingIds(ana)).toEqual({ categories: [pets.id], banks: [bank.id], transactions: [tx.id] });
        expect(await pendingRow(ana, 'transactions', tx.id)).toMatchObject({ bankId: null, categoryId: defaultCategory.id });
      });

      it('replaceData deixa pendentes a exclusão dos antigos e os novos', async () => {
        const old = await store.banks.insert(bankRow(ana, { name: 'Antigo' }));
        await confirm(ana, 'banks', await pendingRow(ana, 'banks', old.id), 1);
        const fresh = bankRow(ana, { name: 'Novo' });
        await store.workspaces.replaceData(ana.workspaceId, { categories: [], banks: [fresh], transactions: [] });

        const pending = await store.sync.listPending(ana.workspaceId);
        expect(pending.banks.map((b) => [b.name, b.deletedAt !== null]).sort()).toEqual([['Antigo', true], ['Novo', false]]);
      });

      it('cada workspace só vê e confirma as próprias pendências', async () => {
        const bank = await store.banks.insert(bankRow(ana));
        expect(await store.sync.listPending(bruno.workspaceId)).toEqual({ categories: [], banks: [], transactions: [] });
        const row = await pendingRow(ana, 'banks', bank.id);
        expect(await store.sync.markSynced(bruno.workspaceId, 'banks', bank.id, { localRevision: row.localRevision, version: 1 })).toBe(0);
        expect((await pendingIds(ana)).banks).toEqual([bank.id]);
      });

      it('markSynced recusa tabela desconhecida e números inválidos', async () => {
        await expect(store.sync.markSynced(ana.workspaceId, 'users', id(), { localRevision: 1, version: 1 })).rejects.toThrow();
        await expect(store.sync.markSynced(ana.workspaceId, 'banks', id(), { localRevision: '1', version: 1 })).rejects.toThrow();
      });

      it('cursor: começa em 0 e é guardado por workspace', async () => {
        expect(await store.sync.getCursor(ana.workspaceId)).toBe(0);
        await store.sync.setCursor(ana.workspaceId, 42);
        await store.sync.setCursor(ana.workspaceId, 57);
        expect(await store.sync.getCursor(ana.workspaceId)).toBe(57);
        expect(await store.sync.getCursor(bruno.workspaceId)).toBe(0);
        await expect(store.sync.setCursor(ana.workspaceId, -1)).rejects.toThrow();
      });
    });

    describe('sync (gravar o que veio da nuvem)', () => {
      const at = (iso) => new Date(iso);
      /** Registro no formato do aparelho, como o motor monta a partir da nuvem. */
      const remoteBank = (overrides = {}) => ({
        id: id(), name: 'Da nuvem', balanceCents: 777, isActive: false,
        createdAt: at('2026-01-01T10:00:00Z'), updatedAt: at('2026-01-02T10:00:00Z'), deletedAt: null, version: 3, ...overrides
      });
      const pendingOf = async (ws, table) => (await store.sync.listPending(ws.workspaceId))[table];

      it('registro novo é gravado sem pendência, com os horários e a versão da nuvem', async () => {
        const remote = remoteBank();
        expect(await store.sync.applyRemote(ana.workspaceId, 'banks', remote)).toBe('inserted');
        const stored = await store.banks.find(ana.workspaceId, remote.id);
        expect(stored).toMatchObject({ name: 'Da nuvem', balanceCents: 777, isActive: false });
        expect(new Date(stored.updatedAt).toISOString()).toBe('2026-01-02T10:00:00.000Z');
        expect(new Date(stored.createdAt).toISOString()).toBe('2026-01-01T10:00:00.000Z');
        expect(await pendingOf(ana, 'banks')).toEqual([]);
        expect(await store.banks.list(bruno.workspaceId)).toEqual([]);
      });

      it('transação vinda da nuvem fica sem autor local', async () => {
        const remote = { ...txRow(ana, defaultCategory.id), userId: 'autor-de-outro-aparelho', createdAt: at('2026-01-01T10:00:00Z'), updatedAt: at('2026-01-01T10:00:00Z'), deletedAt: null, version: 1 };
        await store.sync.applyRemote(ana.workspaceId, 'transactions', remote);
        const [stored] = await store.transactions.list(ana.workspaceId);
        expect(stored).toMatchObject({ id: remote.id, amountCents: 4590, userId: null });
      });

      it('versão mais nova da nuvem substitui um registro sem pendência, sem deixá-lo pendente', async () => {
        const bank = await store.banks.insert(bankRow(ana));
        await store.sync.markSynced(ana.workspaceId, 'banks', bank.id, { localRevision: 1, version: 1 });
        expect(await store.sync.applyRemote(ana.workspaceId, 'banks', remoteBank({ id: bank.id, name: 'Renomeado no celular', version: 2 }))).toBe('applied');
        expect((await store.banks.find(ana.workspaceId, bank.id)).name).toBe('Renomeado no celular');
        expect(await pendingOf(ana, 'banks')).toEqual([]);
      });

      it('versão igual ou mais velha da nuvem não muda nada', async () => {
        const bank = await store.banks.insert(bankRow(ana, { name: 'Atual' }));
        await store.sync.markSynced(ana.workspaceId, 'banks', bank.id, { localRevision: 1, version: 4 });
        expect(await store.sync.applyRemote(ana.workspaceId, 'banks', remoteBank({ id: bank.id, version: 4 }))).toBe('unchanged');
        expect(await store.sync.applyRemote(ana.workspaceId, 'banks', remoteBank({ id: bank.id, version: 2 }))).toBe('unchanged');
        expect((await store.banks.find(ana.workspaceId, bank.id)).name).toBe('Atual');
      });

      it('nunca passa por cima de uma alteração local ainda não enviada', async () => {
        const bank = await store.banks.insert(bankRow(ana));
        await store.sync.markSynced(ana.workspaceId, 'banks', bank.id, { localRevision: 1, version: 1 });
        await store.banks.update(ana.workspaceId, bank.id, { name: 'Editado aqui' });
        expect(await store.sync.applyRemote(ana.workspaceId, 'banks', remoteBank({ id: bank.id, version: 2 }))).toBe('kept-local');
        expect((await store.banks.find(ana.workspaceId, bank.id)).name).toBe('Editado aqui');
        expect((await pendingOf(ana, 'banks')).map((b) => b.version)).toEqual([1]);
      });

      it('exclusão vinda da nuvem tira o registro das leituras', async () => {
        const bank = await store.banks.insert(bankRow(ana));
        await store.sync.markSynced(ana.workspaceId, 'banks', bank.id, { localRevision: 1, version: 1 });
        await store.sync.applyRemote(ana.workspaceId, 'banks', remoteBank({ id: bank.id, version: 2, deletedAt: at('2026-01-03T10:00:00Z') }));
        expect(await store.banks.find(ana.workspaceId, bank.id)).toBeNull();
        expect(await pendingOf(ana, 'banks')).toEqual([]);
      });

      it('envio recusado: grava a versão da nuvem se o registro não mudou desde o envio', async () => {
        const bank = await store.banks.insert(bankRow(ana, { name: 'Enviado' }));
        const [sent] = await pendingOf(ana, 'banks');
        const result = await store.sync.applyRemote(ana.workspaceId, 'banks', remoteBank({ id: bank.id, name: 'Venceu na nuvem' }), { expectedLocalRevision: sent.localRevision });
        expect(result).toBe('applied');
        expect((await store.banks.find(ana.workspaceId, bank.id)).name).toBe('Venceu na nuvem');
        expect(await pendingOf(ana, 'banks')).toEqual([]);
      });

      it('envio recusado: mantém a alteração feita depois do envio', async () => {
        const bank = await store.banks.insert(bankRow(ana, { name: 'Enviado' }));
        const [sent] = await pendingOf(ana, 'banks');
        await store.banks.update(ana.workspaceId, bank.id, { name: 'Editado durante o envio' });
        const result = await store.sync.applyRemote(ana.workspaceId, 'banks', remoteBank({ id: bank.id }), { expectedLocalRevision: sent.localRevision });
        expect(result).toBe('kept-local');
        expect((await store.banks.find(ana.workspaceId, bank.id)).name).toBe('Editado durante o envio');
        expect(await pendingOf(ana, 'banks')).toHaveLength(1);
      });

      it('recusa registro de outro workspace e registro sem versão', async () => {
        const bank = await store.banks.insert(bankRow(bruno));
        await expect(store.sync.applyRemote(ana.workspaceId, 'banks', remoteBank({ id: bank.id }))).rejects.toThrow();
        await expect(store.sync.applyRemote(ana.workspaceId, 'banks', remoteBank({ version: undefined }))).rejects.toThrow();
        await expect(store.sync.applyRemote(ana.workspaceId, 'users', remoteBank())).rejects.toThrow();
      });

      it('markAllForResend deixa tudo do workspace pendente (version 0) e zera o cursor', async () => {
        const bank = await store.banks.insert(bankRow(ana));
        const tx = await store.transactions.insert(txRow(ana, defaultCategory.id));
        await store.transactions.remove(ana.workspaceId, tx.id);
        const remote = remoteBank();
        await store.sync.applyRemote(ana.workspaceId, 'banks', remote);
        for (const [table, rows] of Object.entries(await store.sync.listPending(ana.workspaceId))) {
          for (const row of rows) await store.sync.markSynced(ana.workspaceId, table, row.id, { localRevision: row.localRevision, version: 5 });
        }
        const brunoBank = await store.banks.insert(bankRow(bruno));
        await store.sync.markSynced(bruno.workspaceId, 'banks', brunoBank.id, { localRevision: 1, version: 1 });
        await store.sync.setCursor(ana.workspaceId, 99);
        await store.sync.setCursor(bruno.workspaceId, 7);

        await store.sync.markAllForResend(ana.workspaceId);
        const pending = await store.sync.listPending(ana.workspaceId);
        expect(pending.banks.map((b) => b.id).sort()).toEqual([bank.id, remote.id].sort());
        expect(pending.transactions.map((t) => [t.id, t.deletedAt !== null])).toEqual([[tx.id, true]]);
        expect([...pending.banks, ...pending.transactions].every((r) => r.version === 0)).toBe(true);
        expect(await store.sync.getCursor(ana.workspaceId)).toBe(0);
        // O outro workspace não é tocado; as categorias padrão nunca vão para a nuvem.
        expect(await store.sync.listPending(bruno.workspaceId)).toEqual({ categories: [], banks: [], transactions: [] });
        expect(await store.sync.getCursor(bruno.workspaceId)).toBe(7);
        expect(pending.categories).toEqual([]);
      });
    });

    describe('workspaces: get e adopt (aparelho que passa a usar o workspace da nuvem)', () => {
      it('get devolve o nome do workspace, ou null', async () => {
        expect(await store.workspaces.get(ana.workspaceId)).toEqual({ id: ana.workspaceId, name: 'Pessoal' });
        expect(await store.workspaces.get(id())).toBeNull();
      });

      it('adopt leva todos os dados e o membro para o novo ID, e tudo fica pendente', async () => {
        const pets = await store.categories.insert({ id: id(), name: 'Pets', workspaceId: ana.workspaceId });
        const bank = await store.banks.insert(bankRow(ana));
        const tx = await store.transactions.insert(txRow(ana, pets.id, { bankId: bank.id }));
        const removed = await store.transactions.insert(txRow(ana, defaultCategory.id));
        await store.transactions.remove(ana.workspaceId, removed.id);
        for (const [table, rows] of Object.entries(await store.sync.listPending(ana.workspaceId))) {
          for (const row of rows) await store.sync.markSynced(ana.workspaceId, table, row.id, { localRevision: row.localRevision, version: 1 });
        }

        const cloudId = id();
        await store.workspaces.adopt(ana.workspaceId, cloudId);

        expect(await store.workspaces.get(ana.workspaceId)).toBeNull();
        expect(await store.workspaces.get(cloudId)).toEqual({ id: cloudId, name: 'Pessoal' });
        expect(await store.users.findPersonalWorkspaceId(ana.userId)).toBe(cloudId);
        expect(await store.workspaces.counts(cloudId)).toEqual({ categories: 1, banks: 1, transactions: 1 });
        expect(await store.workspaces.counts(ana.workspaceId)).toEqual({ categories: 0, banks: 0, transactions: 0 });
        expect((await store.transactions.list(cloudId))[0]).toMatchObject({ id: tx.id, bankId: bank.id, categoryId: pets.id });

        const pending = await store.sync.listPending(cloudId);
        expect(pending.categories.map((c) => c.id)).toEqual([pets.id]);
        expect(pending.banks.map((b) => b.id)).toEqual([bank.id]);
        expect(pending.transactions.map((t) => t.id).sort()).toEqual([tx.id, removed.id].sort());
        // As categorias padrão não mudam de dono.
        expect((await store.categories.listDefaults()).every((c) => c.workspaceId === null)).toBe(true);
        // O outro workspace não é tocado.
        expect(await store.users.findPersonalWorkspaceId(bruno.userId)).toBe(bruno.workspaceId);
      });

      it('adopt recusa um ID que já é de outro workspace deste aparelho, sem mexer em nada', async () => {
        const bank = await store.banks.insert(bankRow(ana));
        await expect(store.workspaces.adopt(ana.workspaceId, bruno.workspaceId)).rejects.toMatchObject({ code: 'WORKSPACE_IN_USE' });
        expect(await store.banks.find(ana.workspaceId, bank.id)).not.toBeNull();
        expect(await store.users.findPersonalWorkspaceId(ana.userId)).toBe(ana.workspaceId);
      });

      it('adopt para o mesmo ID não faz nada', async () => {
        await store.banks.insert(bankRow(ana));
        await store.workspaces.adopt(ana.workspaceId, ana.workspaceId);
        expect(await store.workspaces.counts(ana.workspaceId)).toMatchObject({ banks: 1 });
      });
    });

    it('schemaName devolve a versão do esquema', () => {
      expect(typeof store.schemaName()).toBe('string');
      expect(store.schemaName()).not.toBe('');
    });
  });
}
