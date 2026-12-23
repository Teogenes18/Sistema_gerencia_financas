import { describe, it, expect, beforeAll } from 'vitest';
import { createRequire } from 'node:module';
import { createCloud } from '../cloud/cloud.js';
import { createDevice, createClock } from '../helpers/devices.js';

const require = createRequire(import.meta.url);
const { DEFAULT_CATEGORY_IDS: CATEGORY } = require('../../src/server/database/migrations/0005-uuid-e-exclusao-logica');

/**
 * Teste de convergência: três aparelhos (Ana no desktop e no celular, Bruno como
 * editor) fazem operações aleatórias sem internet e sincronizam em ordem aleatória.
 * Depois de todos sincronizarem duas vezes, os três precisam mostrar exatamente
 * a mesma coisa, sem nada pendente. As sementes são fixas: uma falha se repete
 * igual (o nome do teste diz a semente).
 */

/** Gerador de números pseudoaleatórios com semente (mulberry32). */
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let cloud;
beforeAll(async () => {
  cloud = await createCloud();
});

const SEEDS = [1, 7, 42, 2026, 31337];
const OPERATIONS = 180;

describe('convergência entre aparelhos', () => {
  it.each(SEEDS)('semente %i: depois de sincronizar, os três aparelhos ficam iguais', async (seed) => {
    await cloud.reset();
    const rand = random(seed);
    const pick = (list) => list[Math.floor(rand() * list.length)];
    const clock = createClock();
    const workspaceId = globalThis.crypto.randomUUID();
    const ana = await cloud.createUser('ana@exemplo.com');
    const bruno = await cloud.createUser('bruno@exemplo.com');
    await cloud.rpc(ana, 'create_workspace', { p_id: workspaceId, p_name: 'Família' });
    await cloud.addMember(workspaceId, bruno, 'editor');

    const devices = [
      await createDevice(cloud, ana, { workspaceId, clock, name: 'ana-desktop' }),
      await createDevice(cloud, ana, { workspaceId, clock, name: 'ana-celular', pageSize: 3 }),
      await createDevice(cloud, bruno, { workspaceId, clock, name: 'bruno', batchSize: 4 })
    ];
    let n = 0;
    const log = [];

    const live = async (d) => ({
      banks: await d.rules.banks.listBanks(d.session),
      categories: await d.rules.categories.listCategories(d.session),
      transactions: await d.rules.transactions.listTransactions(d.session)
    });

    const operations = {
      async addBank(d) {
        await d.rules.banks.addBank(d.session, { nome: `Banco ${++n}`, saldo: Math.round(rand() * 1000) });
      },
      async addCategory(d) {
        await d.rules.categories.addCategory(d.session, { name: `Categoria ${++n}` });
      },
      async addTransaction(d) {
        const { banks, categories } = await live(d);
        await d.rules.transactions.addTransaction(d.session, {
          transactionType: rand() < 0.3 ? 'receita' : 'despesa',
          amount: Math.round(rand() * 50000) / 100 + 0.01,
          occurredOn: `2026-0${1 + Math.floor(rand() * 9)}-${String(1 + Math.floor(rand() * 28)).padStart(2, '0')}`,
          description: `Lançamento ${++n}`,
          categoryId: pick(categories).id,
          bankId: banks.length && rand() < 0.7 ? pick(banks).id : null,
          status: rand() < 0.5 ? 1 : 0
        });
      },
      async editTransaction(d) {
        const { transactions, banks } = await live(d);
        if (!transactions.length) return;
        const changes = {};
        if (rand() < 0.5) changes.amount = Math.round(rand() * 9000) / 100 + 0.01;
        if (rand() < 0.5) changes.description = `Editado ${++n}`;
        if (rand() < 0.3) changes.bankId = banks.length && rand() < 0.5 ? pick(banks).id : null;
        if (rand() < 0.3) changes.status = rand() < 0.5 ? 0 : 1;
        if (Object.keys(changes).length) await d.rules.transactions.updateTransaction(d.session, pick(transactions).id, changes);
      },
      async deleteTransaction(d) {
        const { transactions } = await live(d);
        if (transactions.length) await d.rules.transactions.deleteTransaction(d.session, pick(transactions).id);
      },
      async toggleBank(d) {
        const { banks } = await live(d);
        if (banks.length) await d.rules.banks.setBankStatus(d.session, pick(banks).id);
      },
      async renameBank(d) {
        const { banks } = await live(d);
        if (banks.length) await d.rules.banks.updateBank(d.session, pick(banks).id, { nome: `Banco ${++n}` });
      },
      async deleteBank(d) {
        const { banks } = await live(d);
        if (banks.length) await d.rules.banks.deleteBank(d.session, pick(banks).id, { transactions: 'unlink' });
      },
      async deleteCategory(d) {
        const own = (await live(d)).categories.filter((c) => !c.isDefault);
        if (own.length) await d.rules.categories.deleteCategory(d.session, pick(own).id, { replacementId: CATEGORY[3] });
      },
      async sync(d) {
        const report = await d.sync();
        expect(report.failed, `${d.name}: alterações recusadas`).toEqual([]);
      }
    };
    const weights = [
      ['addTransaction', 6], ['editTransaction', 4], ['deleteTransaction', 2], ['addBank', 1], ['addCategory', 1],
      ['toggleBank', 1], ['renameBank', 1], ['deleteBank', 1], ['deleteCategory', 1], ['sync', 5]
    ];
    const total = weights.reduce((sum, [, w]) => sum + w, 0);
    const chooseOperation = () => {
      let r = rand() * total;
      for (const [name, w] of weights) if ((r -= w) < 0) return name;
      return 'sync';
    };

    for (let i = 0; i < OPERATIONS; i++) {
      const d = pick(devices);
      const name = chooseOperation();
      log.push(`${d.name}:${name}`);
      await operations[name](d);
      if (rand() < 0.4) clock.advance(Math.floor(rand() * 3));
    }

    for (let round = 0; round < 2; round++) {
      for (const d of devices) {
        const report = await d.sync();
        expect(report.failed, `${d.name}: alterações recusadas`).toEqual([]);
      }
    }

    const [first, ...others] = await Promise.all(devices.map((d) => d.snapshot()));
    for (const [i, other] of others.entries()) {
      expect(other, `${devices[i + 1].name} diferente de ${devices[0].name} (semente ${seed})`).toEqual(first);
    }
    for (const d of devices) expect(await d.pending(), `${d.name} ainda tem pendências`).toBe(0);

    // A nuvem tem exatamente o que os aparelhos mostram.
    const { rows } = await cloud.db.query(
      'select id from public.transactions where workspace_id = $1 and deleted_at is null order by id',
      [workspaceId]
    );
    expect(rows.map((r) => r.id)).toEqual(first.transactions.map((t) => t.id));
    // O teste exercitou o que importa: houve lançamentos, edições, exclusões e sincronizações.
    expect(log.filter((l) => l.endsWith(':sync')).length).toBeGreaterThan(10);
    expect(first.transactions.length).toBeGreaterThan(5);
  });
});
