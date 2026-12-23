import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
import { createCloud } from '../cloud/cloud.js';
import { createDevice, createClock, cloudApi } from '../helpers/devices.js';

const require = createRequire(import.meta.url);
const { DEFAULT_CATEGORY_IDS: CATEGORY } = require('../../src/server/database/migrations/0005-uuid-e-exclusao-logica');

/**
 * Vários aparelhos (bancos em memória, com as regras do app) sincronizando com a
 * mesma nuvem (PostgreSQL embutido com as migrações do Supabase).
 */
let cloud;
let ana;
let clock;
let workspaceId;

beforeAll(async () => {
  cloud = await createCloud();
});

beforeEach(async () => {
  await cloud.reset();
  ana = await cloud.createUser('ana@exemplo.com');
  clock = createClock();
  workspaceId = globalThis.crypto.randomUUID();
});

const device = (name, options = {}) => createDevice(cloud, options.user || ana, { workspaceId, clock, name, ...options });
const tx = (overrides = {}) => ({
  transactionType: 'despesa', amount: 45.9, occurredOn: '2026-03-01', description: 'Mercado', categoryId: CATEGORY[3], bankId: null, status: 1, ...overrides
});
async function addBank(d, nome, saldo = 100) {
  await d.rules.banks.addBank(d.session, { nome, saldo });
  return (await d.rules.banks.listBanks(d.session)).find((b) => b.name === nome);
}
async function addTx(d, overrides) {
  const result = await d.rules.transactions.addTransaction(d.session, tx(overrides));
  expect(result.success).toBe(true);
  return result.transaction;
}
const descriptions = async (d) => (await d.snapshot()).transactions.map((t) => t.description).sort();

describe('dois aparelhos da mesma pessoa', () => {
  it('o que é criado num aparelho aparece no outro, igual', async () => {
    const desktop = await device('desktop');
    const phone = await device('celular');
    const bank = await addBank(desktop, 'Nubank', 1500);
    await desktop.rules.categories.addCategory(desktop.session, { name: 'Pets' });
    const pets = (await desktop.rules.categories.listCategories(desktop.session)).find((c) => c.name === 'Pets');
    await addTx(desktop, { bankId: bank.id, categoryId: pets.id, description: 'Ração' });
    await addTx(desktop, { transactionType: 'receita', amount: 4200, description: 'Salário', categoryId: CATEGORY[1] });

    expect(await desktop.sync()).toMatchObject({ sent: 4, failed: [] });
    expect(await phone.sync()).toMatchObject({ received: 4 });
    expect(await phone.snapshot()).toEqual(await desktop.snapshot());
    expect(await desktop.pending()).toBe(0);
    expect(await phone.pending()).toBe(0);
  });

  it('cada um altera coisas diferentes sem internet; depois os dois ficam iguais', async () => {
    const desktop = await device('desktop');
    const phone = await device('celular');
    const a = await addTx(desktop, { description: 'Padaria' });
    const b = await addTx(desktop, { description: 'Farmácia' });
    await desktop.sync();
    await phone.sync();

    await desktop.rules.transactions.updateTransaction(desktop.session, a.id, { amount: 12 });
    await phone.rules.transactions.updateTransaction(phone.session, b.id, { description: 'Farmácia (remédio)' });
    await addTx(phone, { description: 'Feira' });

    await desktop.sync();
    await phone.sync();
    await desktop.sync();
    expect(await phone.snapshot()).toEqual(await desktop.snapshot());
    expect(await descriptions(desktop)).toEqual(['Farmácia (remédio)', 'Feira', 'Padaria']);
    expect((await desktop.snapshot()).transactions.find((t) => t.id === a.id).amount).toBe(12);
  });

  it('a mesma transação alterada nos dois: vale a alteração feita por último', async () => {
    const desktop = await device('desktop');
    const phone = await device('celular');
    const t = await addTx(desktop);
    await desktop.sync();
    await phone.sync();

    await phone.rules.transactions.updateTransaction(phone.session, t.id, { description: 'Do celular (antes)' });
    clock.advance(5);
    await desktop.rules.transactions.updateTransaction(desktop.session, t.id, { description: 'Do desktop (depois)' });

    // O celular envia primeiro; o desktop, com a alteração mais recente, vence mesmo enviando depois.
    await phone.sync();
    await desktop.sync();
    await phone.sync();
    expect(await descriptions(phone)).toEqual(['Do desktop (depois)']);
    expect(await phone.snapshot()).toEqual(await desktop.snapshot());
  });

  it('quem envia por último com a alteração mais antiga fica com a versão da nuvem', async () => {
    const desktop = await device('desktop');
    const phone = await device('celular');
    const t = await addTx(desktop);
    await desktop.sync();
    await phone.sync();

    await desktop.rules.transactions.updateTransaction(desktop.session, t.id, { amount: 10 });
    clock.advance(5);
    await phone.rules.transactions.updateTransaction(phone.session, t.id, { amount: 99 });

    await phone.sync();
    const report = await desktop.sync();
    expect(report.replacedByCloud).toBe(1);
    expect((await desktop.snapshot()).transactions[0].amount).toBe(99);
    expect(await desktop.pending()).toBe(0);
  });

  it('a exclusão vence: excluída num aparelho e editada no outro, fica excluída nos dois', async () => {
    const desktop = await device('desktop');
    const phone = await device('celular');
    const t = await addTx(desktop);
    await desktop.sync();
    await phone.sync();

    await desktop.rules.transactions.deleteTransaction(desktop.session, t.id);
    clock.advance(10);
    await phone.rules.transactions.updateTransaction(phone.session, t.id, { description: 'Editada depois, sem internet' });

    await desktop.sync();
    await phone.sync();
    await desktop.sync();
    expect((await phone.snapshot()).transactions).toEqual([]);
    expect((await desktop.snapshot()).transactions).toEqual([]);
    expect(await phone.pending()).toBe(0);
  });

  it('alteração feita durante o envio não se perde', async () => {
    const desktop = await device('desktop');
    const t = await addTx(desktop, { description: 'Original' });
    const real = desktop.api;
    desktop.api = {
      ...real,
      async push(...args) {
        const response = await real.push(...args);
        // A pessoa edita enquanto a resposta da nuvem ainda não chegou.
        await desktop.rules.transactions.updateTransaction(desktop.session, t.id, { description: 'Editada durante o envio' });
        return response;
      }
    };
    await desktop.sync();
    desktop.api = real;
    expect(await desktop.pending()).toBe(1);

    await desktop.sync();
    const phone = await device('celular');
    await phone.sync();
    expect(await descriptions(phone)).toEqual(['Editada durante o envio']);
  });

  it('se a resposta do envio se perder, tentar de novo não duplica nada', async () => {
    const desktop = await device('desktop');
    await addTx(desktop, { description: 'Uma só' });
    const real = desktop.api;
    desktop.api = {
      ...real,
      async push(...args) {
        await real.push(...args);
        throw new Error('A conexão caiu antes da resposta.');
      }
    };
    await expect(desktop.sync()).rejects.toThrow(/conexão caiu/);
    desktop.api = real;
    expect(await desktop.pending()).toBe(1);

    await desktop.sync();
    expect(await desktop.pending()).toBe(0);
    const phone = await device('celular');
    await phone.sync();
    expect(await descriptions(phone)).toEqual(['Uma só']);
    expect((await cloud.db.query('select count(*)::int as n from public.transactions')).rows[0].n).toBe(1);
  });

  it('se o recebimento falhar no meio, a próxima sincronização recebe tudo', async () => {
    const desktop = await device('desktop');
    for (let i = 0; i < 5; i++) await addTx(desktop, { description: `T${i}` });
    await desktop.sync();

    const phone = await device('celular', { pageSize: 2 });
    const real = phone.api;
    let pages = 0;
    phone.api = {
      ...real,
      async pull(...args) {
        if (++pages === 2) throw new Error('Sem internet.');
        return real.pull(...args);
      }
    };
    await expect(phone.sync()).rejects.toThrow(/Sem internet/);
    expect(await phone.store.sync.getCursor(workspaceId)).toBe(0);
    phone.api = real;
    await phone.sync();
    expect(await descriptions(phone)).toEqual(['T0', 'T1', 'T2', 'T3', 'T4']);
  });

  it('muitas alterações: envia em lotes e recebe em páginas', async () => {
    const desktop = await device('desktop', { batchSize: 7 });
    const bank = await addBank(desktop, 'Nubank');
    for (let i = 0; i < 30; i++) await addTx(desktop, { description: `Compra ${String(i).padStart(2, '0')}`, bankId: bank.id });
    expect((await desktop.sync()).sent).toBe(31);

    const phone = await device('celular', { pageSize: 4 });
    expect((await phone.sync()).received).toBe(31);
    expect(await phone.snapshot()).toEqual(await desktop.snapshot());
  });

  it('transação recebida antes da categoria renomeada (número de ordem maior) chega sem erro', async () => {
    const desktop = await device('desktop');
    await desktop.rules.categories.addCategory(desktop.session, { name: 'Pets' });
    const pets = (await desktop.rules.categories.listCategories(desktop.session)).find((c) => c.name === 'Pets');
    await addTx(desktop, { categoryId: pets.id });
    await desktop.sync();
    // Renomear dá à categoria um número de ordem maior que o da transação.
    await desktop.rules.categories.renameCategory(desktop.session, pets.id, { name: 'Animais' });
    await desktop.sync();

    const phone = await device('celular', { pageSize: 1 });
    await phone.sync();
    expect((await phone.snapshot()).transactions[0].category).toBe('Animais');
  });

  it('dado que a nuvem recusa por regra fica pendente e é relatado, sem impedir o resto', async () => {
    const desktop = await device('desktop');
    await addTx(desktop, { description: 'Normal' });
    // Nome de banco acima do limite da nuvem (255), como um app antigo permitia.
    await desktop.store.banks.insert({ id: globalThis.crypto.randomUUID(), workspaceId, name: 'x'.repeat(300), balanceCents: 0, isActive: true });
    const report = await desktop.sync();
    expect(report.sent).toBe(1);
    expect(report.failed).toEqual([expect.objectContaining({ table: 'banks', status: 'invalid' })]);
    expect(await desktop.pending()).toBe(1);
  });
});

describe('situações entre aparelhos', () => {
  it('categoria excluída num aparelho enquanto o outro lançava nela: a transação fica, sem categoria', async () => {
    const desktop = await device('desktop');
    const phone = await device('celular');
    await desktop.rules.categories.addCategory(desktop.session, { name: 'Pets' });
    const pets = (await desktop.rules.categories.listCategories(desktop.session)).find((c) => c.name === 'Pets');
    await desktop.sync();
    await phone.sync();

    await desktop.rules.categories.deleteCategory(desktop.session, pets.id);
    await addTx(phone, { categoryId: pets.id, description: 'Ração' });
    await desktop.sync();
    await phone.sync();
    await desktop.sync();

    for (const d of [desktop, phone]) {
      const { transactions, categories } = await d.snapshot();
      expect(transactions).toEqual([expect.objectContaining({ description: 'Ração', category: null })]);
      expect(categories.map((c) => c.name)).not.toContain('Pets');
    }
  });

  it('banco excluído num aparelho enquanto o outro lançava nele: a transação fica, sem banco', async () => {
    const desktop = await device('desktop');
    const phone = await device('celular');
    const bank = await addBank(desktop, 'Itaú');
    await desktop.sync();
    await phone.sync();

    await desktop.rules.banks.deleteBank(desktop.session, bank.id);
    await addTx(phone, { bankId: bank.id, description: 'Pix' });
    await desktop.sync();
    await phone.sync();
    await desktop.sync();
    expect(await phone.snapshot()).toEqual(await desktop.snapshot());
    expect((await desktop.snapshot()).transactions).toEqual([expect.objectContaining({ description: 'Pix', bank: null })]);
  });

  it('a mesma categoria criada nos dois aparelhos sem internet fica duplicada (os dois lançamentos preservados)', async () => {
    const desktop = await device('desktop');
    const phone = await device('celular');
    for (const d of [desktop, phone]) {
      await d.rules.categories.addCategory(d.session, { name: 'Pets' });
      const pets = (await d.rules.categories.listCategories(d.session)).find((c) => c.name === 'Pets');
      await addTx(d, { categoryId: pets.id, description: `Ração (${d.name})` });
    }
    await desktop.sync();
    await phone.sync();
    await desktop.sync();
    expect(await phone.snapshot()).toEqual(await desktop.snapshot());
    const { categories, transactions } = await desktop.snapshot();
    expect(categories.filter((c) => c.name === 'Pets')).toHaveLength(2);
    expect(transactions.map((t) => t.category)).toEqual(['Pets', 'Pets']);
  });

  it('família: quem edita (editor) sincroniza; quem só lê (viewer) recebe, e o que altera não sobe', async () => {
    const bruno = await cloud.createUser('bruno@exemplo.com');
    const carla = await cloud.createUser('carla@exemplo.com');
    const anaPhone = await device('ana');
    await addTx(anaPhone, { description: 'Da Ana' });
    await anaPhone.sync();
    await cloud.addMember(workspaceId, bruno, 'editor');
    await cloud.addMember(workspaceId, carla, 'viewer');

    const brunoPhone = await device('bruno', { user: bruno });
    await brunoPhone.sync();
    await addTx(brunoPhone, { description: 'Do Bruno' });
    await brunoPhone.sync();

    const carlaPhone = await device('carla', { user: carla });
    await carlaPhone.sync();
    expect(await descriptions(carlaPhone)).toEqual(['Da Ana', 'Do Bruno']);

    // Se o viewer alterar algo no aparelho, a nuvem recusa o envio e nada sobe.
    // (No plano Família, a tela do viewer não deve permitir alterações.)
    await addTx(carlaPhone, { description: 'Da Carla' });
    await expect(carlaPhone.sync()).rejects.toThrow(/Sem permissão/);
    expect(await carlaPhone.pending()).toBe(1);

    await anaPhone.sync();
    expect(await descriptions(anaPhone)).toEqual(['Da Ana', 'Do Bruno']);
  });

  it('pessoa de fora não recebe nem envia nada do workspace', async () => {
    const intruso = await cloud.createUser('intruso@exemplo.com');
    const anaPhone = await device('ana');
    await addTx(anaPhone);
    await anaPhone.sync();
    const outsider = await device('intruso', { user: intruso });
    await expect(outsider.sync()).rejects.toThrow(/outra conta/);
    expect(await descriptions(outsider)).toEqual([]);
  });
});

describe('reenviar tudo para a nuvem', () => {
  it('recupera a nuvem que perdeu os dados, e um aparelho novo recebe tudo', async () => {
    const desktop = await device('desktop');
    const bank = await addBank(desktop, 'Nubank', 300);
    await addTx(desktop, { bankId: bank.id, description: 'Antes da perda' });
    const removed = await addTx(desktop, { description: 'Excluída' });
    await desktop.rules.transactions.deleteTransaction(desktop.session, removed.id);
    await desktop.sync();

    // A nuvem perde tudo (o projeto foi recriado). A conta continua a mesma.
    const before = await desktop.snapshot();
    const lost = await createCloud();
    await lost.createUser('ana@exemplo.com', ana);
    desktop.api = cloudApi(lost, ana);
    await desktop.sync();
    expect((await lost.db.query('select count(*)::int as n from public.transactions')).rows[0].n).toBe(0);

    const report = await desktop.resendAll();
    expect(report.failed).toEqual([]);
    expect(await desktop.snapshot()).toEqual(before);
    expect(await desktop.pending()).toBe(0);

    const phone = await createDevice(lost, ana, { workspaceId, clock, name: 'celular' });
    await phone.sync();
    expect(await phone.snapshot()).toEqual(before);
  });

  it('com a nuvem intacta, não duplica nem muda nada', async () => {
    const desktop = await device('desktop');
    const phone = await device('celular');
    await addTx(desktop, { description: 'Uma' });
    await desktop.sync();
    await phone.sync();
    await addTx(phone, { description: 'Outra' });
    await phone.sync();

    await desktop.resendAll();
    await phone.sync();
    expect(await phone.snapshot()).toEqual(await desktop.snapshot());
    expect(await descriptions(desktop)).toEqual(['Outra', 'Uma']);
    expect((await cloud.db.query('select count(*)::int as n from public.transactions')).rows[0].n).toBe(2);
    expect(await desktop.pending()).toBe(0);
  });
});

describe('uma sincronização por vez', () => {
  it('chamar de novo durante uma sincronização devolve a mesma', async () => {
    const desktop = await device('desktop');
    await addTx(desktop);
    const first = desktop.sync();
    const second = desktop.sync();
    expect(second).toBe(first);
    await first;
  });
});
