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

    it('schemaName devolve a versão do esquema', () => {
      expect(typeof store.schemaName()).toBe('string');
      expect(store.schemaName()).not.toBe('');
    });
  });
}
