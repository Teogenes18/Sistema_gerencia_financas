import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
import { setupDatabase, resetData, createUser, controllers, CATEGORY } from '../helpers/db.js';
import { createCloud } from '../cloud/cloud.js';
import { createDevice, createClock, cloudApi, snapshot } from '../helpers/devices.js';

const require = createRequire(import.meta.url);
const store = require('../../src/server/store/sequelizeStore');
const { createSyncEngine } = require('../../src/core/sync/engine');

/**
 * O desktop de verdade (SQLite, com o gatilho da migração 0007 e as regras ligadas
 * aos controllers) sincronizando com um aparelho simulado pela mesma nuvem.
 */
const rules = { transactions: controllers.transactionController, banks: controllers.bankController, categories: controllers.categoryController };

let cloud;
let ana;
let session;
let desktop;

beforeAll(async () => {
  await setupDatabase();
  cloud = await createCloud();
});

beforeEach(async () => {
  await resetData();
  await cloud.reset();
  ana = await cloud.createUser('ana@exemplo.com');
  session = await createUser('ana@exemplo.com');
  desktop = createSyncEngine({ store, api: cloudApi(cloud, ana) });
});

const phone = () => createDevice(cloud, ana, { workspaceId: session.workspaceId, clock: createClock(), name: 'celular' });
const pendingCount = async () => {
  const p = await store.sync.listPending(session.workspaceId);
  return p.categories.length + p.banks.length + p.transactions.length;
};

describe('desktop (SQLite) e celular sincronizando', () => {
  it('ida e volta: o que um faz aparece no outro, igual', async () => {
    await controllers.bankController.addBank(session, { nome: 'Nubank', saldo: 1500 });
    const [bank] = await controllers.bankController.listBanks(session);
    await controllers.categoryController.addCategory(session, { name: 'Pets' });
    const pets = (await controllers.categoryController.listCategories(session)).find((c) => c.name === 'Pets');
    await controllers.transactionController.addTransaction(session, {
      transactionType: 'despesa', amount: 89.9, occurredOn: '2026-03-02', description: 'Ração', categoryId: pets.id, bankId: bank.id, status: 1
    });
    expect(await desktop.sync(session.workspaceId)).toMatchObject({ sent: 3, failed: [] });
    expect(await pendingCount()).toBe(0);

    const cel = await phone();
    await cel.sync();
    expect(await cel.snapshot()).toEqual(await snapshot(rules, session));

    const [t] = (await cel.snapshot()).transactions;
    await cel.rules.transactions.updateTransaction(cel.session, t.id, { amount: 99.5, description: 'Ração (pacote maior)' });
    await cel.rules.transactions.addTransaction(cel.session, {
      transactionType: 'receita', amount: 4200, occurredOn: '2026-03-05', description: 'Salário', categoryId: CATEGORY[1], bankId: bank.id, status: 1
    });
    await cel.rules.banks.setBankStatus(cel.session, bank.id);
    await cel.sync();

    expect((await desktop.sync(session.workspaceId)).received).toBe(3);
    expect(await snapshot(rules, session)).toEqual(await cel.snapshot());
    // Gravar o que veio da nuvem não conta como alteração do desktop.
    expect(await pendingCount()).toBe(0);
  });

  it('exclusões e transações movidas no desktop chegam ao celular', async () => {
    await controllers.bankController.addBank(session, { nome: 'Itaú', saldo: 0 });
    await controllers.bankController.addBank(session, { nome: 'Nubank', saldo: 0 });
    const banks = await controllers.bankController.listBanks(session);
    const itau = banks.find((b) => b.name === 'Itaú');
    const nubank = banks.find((b) => b.name === 'Nubank');
    await controllers.transactionController.addTransaction(session, {
      transactionType: 'despesa', amount: 10, occurredOn: '2026-03-02', description: 'Pix', categoryId: CATEGORY[3], bankId: itau.id, status: 1
    });
    await desktop.sync(session.workspaceId);
    const cel = await phone();
    await cel.sync();

    await controllers.bankController.deleteBank(session, itau.id, { transactions: 'move', targetBankId: nubank.id });
    await desktop.sync(session.workspaceId);
    await cel.sync();
    const seen = await cel.snapshot();
    expect(seen.banks.map((b) => b.name)).toEqual(['Nubank']);
    expect(seen.transactions[0]).toMatchObject({ description: 'Pix', bank: 'Nubank' });
    expect(seen).toEqual(await snapshot(rules, session));
  });

  it('reenviar tudo recupera uma nuvem vazia a partir do desktop', async () => {
    await controllers.bankController.addBank(session, { nome: 'Nubank', saldo: 100 });
    await controllers.transactionController.addTransaction(session, {
      transactionType: 'despesa', amount: 10, occurredOn: '2026-03-02', description: 'Café', categoryId: CATEGORY[3], bankId: null, status: 1
    });
    await desktop.sync(session.workspaceId);

    const lost = await createCloud();
    await lost.createUser('ana@exemplo.com', ana);
    const recovered = createSyncEngine({ store, api: cloudApi(lost, ana) });
    await recovered.resendAll(session.workspaceId);
    expect(await pendingCount()).toBe(0);

    const cel = await createDevice(lost, ana, { workspaceId: session.workspaceId, clock: createClock(), name: 'celular' });
    await cel.sync();
    expect(await cel.snapshot()).toEqual(await snapshot(rules, session));
  });
});
