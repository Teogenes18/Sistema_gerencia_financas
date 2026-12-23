import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { createCloud, change, bankData, txData, DEFAULT_CATEGORY } from './cloud.js';

let cloud;
let ana;
let ws;

beforeAll(async () => {
  cloud = await createCloud();
});

beforeEach(async () => {
  await cloud.reset();
  ana = await cloud.createUser('ana@exemplo.com');
  ws = await cloud.createWorkspace(ana);
});

const push = async (changes, user = ana, workspace = ws) => (await cloud.rpc(user, 'sync_push', { p_workspace: workspace, p_changes: changes })).results;
const pull = (since = 0, limit, user = ana, workspace = ws) =>
  cloud.rpc(user, 'sync_pull', { p_workspace: workspace, p_since: since, ...(limit ? { p_limit: limit } : {}) });
const at = (iso) => new Date(iso).toISOString();

/** Grava um banco e devolve a alteração enviada e o resultado. */
async function createBank(overrides = {}) {
  const sent = change('banks', bankData(), { updated_at: at('2026-01-01T10:00:00Z'), created_at: at('2026-01-01T10:00:00Z'), ...overrides });
  const [result] = await push([sent]);
  return { sent, result };
}

/** Edição do aparelho: mesmo registro, partindo da versão `base`. */
const edit = (sent, data, base, updatedAt) => ({ ...sent, base_version: base, updated_at: at(updatedAt), data: { ...sent.data, ...data } });

describe('sync_push: regras de conflito', () => {
  it('registro novo entra com a versão 1', async () => {
    const { result } = await createBank();
    expect(result).toMatchObject({ status: 'accepted', version: 1 });
  });

  it('alteração que parte da versão atual entra e ganha a versão seguinte', async () => {
    const { sent } = await createBank();
    const [result] = await push([edit(sent, { name: 'Nubank PJ' }, 1, '2026-01-02T10:00:00Z')]);
    expect(result).toMatchObject({ status: 'accepted', version: 2 });
    expect((await cloud.row('banks', sent.id)).name).toBe('Nubank PJ');
  });

  it('versão desatualizada e mais antiga é recusada, com o registro da nuvem', async () => {
    const { sent } = await createBank();
    await push([edit(sent, { name: 'Do celular' }, 1, '2026-01-03T10:00:00Z')]);
    const [result] = await push([edit(sent, { name: 'Do desktop (antes)' }, 1, '2026-01-02T10:00:00Z')]);
    expect(result).toMatchObject({ status: 'rejected', reason: 'conflict' });
    expect(result.row).toMatchObject({ id: sent.id, name: 'Do celular', version: 2 });
    expect((await cloud.row('banks', sent.id)).name).toBe('Do celular');
  });

  it('versão desatualizada mas mais recente vence (última escrita vence)', async () => {
    const { sent } = await createBank();
    await push([edit(sent, { name: 'Do celular' }, 1, '2026-01-02T10:00:00Z')]);
    const [result] = await push([edit(sent, { name: 'Do desktop (depois)' }, 1, '2026-01-03T10:00:00Z')]);
    expect(result).toMatchObject({ status: 'accepted', version: 3 });
    expect((await cloud.row('banks', sent.id)).name).toBe('Do desktop (depois)');
  });

  it('no empate de horário, fica a versão da nuvem', async () => {
    const { sent } = await createBank();
    await push([edit(sent, { name: 'Primeiro' }, 1, '2026-01-02T10:00:00Z')]);
    const [result] = await push([edit(sent, { name: 'Segundo' }, 1, '2026-01-02T10:00:00Z')]);
    expect(result.status).toBe('rejected');
  });

  it('a exclusão vence: entra mesmo partindo de versão desatualizada', async () => {
    const { sent } = await createBank();
    await push([edit(sent, { name: 'Editado depois' }, 1, '2026-01-05T10:00:00Z')]);
    const [result] = await push([{ ...sent, base_version: 1, updated_at: at('2026-01-02T10:00:00Z'), deleted_at: at('2026-01-02T10:00:00Z') }]);
    expect(result).toMatchObject({ status: 'accepted', version: 3 });
    expect((await cloud.row('banks', sent.id)).deleted_at).not.toBeNull();
  });

  it('editar um registro já excluído é recusado, e a resposta traz a exclusão', async () => {
    const { sent } = await createBank();
    await push([{ ...sent, base_version: 1, updated_at: at('2026-01-02T10:00:00Z'), deleted_at: at('2026-01-02T10:00:00Z') }]);
    const [result] = await push([edit(sent, { name: 'Editado offline' }, 1, '2026-01-09T10:00:00Z')]);
    expect(result).toMatchObject({ status: 'rejected', reason: 'deleted' });
    expect(result.row.deleted_at).not.toBeNull();
  });

  it('reenviar o mesmo lote (a resposta se perdeu) não duplica nem estraga nada', async () => {
    const bank = change('banks', bankData());
    const tx = change('transactions', txData({ bank_id: bank.id }));
    await push([bank, tx]);
    const again = await push([bank, tx]);
    expect(again.map((r) => r.status)).toEqual(['rejected', 'rejected']);
    expect(again[1].row).toMatchObject({ id: tx.id, amount_cents: 4590, version: 1 });
    expect((await cloud.db.query('select count(*)::int as n from public.transactions')).rows[0].n).toBe(1);
  });

  it('relógio do aparelho adiantado não ganha todos os conflitos', async () => {
    const { sent } = await createBank();
    await push([edit(sent, { name: 'Do futuro' }, 1, '2099-01-01T00:00:00Z')]);
    const stored = await cloud.row('banks', sent.id);
    expect(new Date(stored.updated_at).getTime()).toBeLessThanOrEqual(Date.now() + 5 * 60 * 1000);
  });

  it('guarda os horários do aparelho e não deixa mudar a data de criação', async () => {
    const { sent } = await createBank();
    await push([{ ...edit(sent, { name: 'X' }, 1, '2026-01-02T10:00:00Z'), created_at: at('2020-01-01T00:00:00Z') }]);
    const stored = await cloud.row('banks', sent.id);
    expect(new Date(stored.created_at).toISOString()).toBe(at('2026-01-01T10:00:00Z'));
    expect(new Date(stored.updated_at).toISOString()).toBe(at('2026-01-02T10:00:00Z'));
  });
});

describe('sync_push: lote', () => {
  it('a transação pode usar categoria e banco criados no mesmo lote, em qualquer ordem', async () => {
    const category = change('categories', { name: 'Pets' });
    const bank = change('banks', bankData());
    const tx = change('transactions', txData({ category_id: category.id, bank_id: bank.id }));
    const results = await push([tx, bank, category]);
    expect(results.map((r) => [r.table, r.status])).toEqual([['categories', 'accepted'], ['banks', 'accepted'], ['transactions', 'accepted']]);
  });

  it.each([
    ['valor zero', { amount_cents: 0 }],
    ['valor negativo', { amount_cents: -5 }],
    ['tipo inválido', { transaction_type: 'transferência' }],
    ['data inexistente', { occurred_on: '2026-02-30' }],
    ['descrição vazia', { description: '   ' }],
    ['descrição longa demais', { description: 'x'.repeat(256) }],
    ['status inválido', { status: 2 }],
    ['categoria inexistente', { category_id: '00000000-0000-0000-0000-000000000000' }]
  ])('transação com %s é recusada sem impedir as outras', async (_caso, data) => {
    const good = change('transactions', txData());
    const bad = change('transactions', txData(data));
    const results = await push([bad, good]);
    expect(results.find((r) => r.id === bad.id)).toMatchObject({ status: 'invalid' });
    expect(results.find((r) => r.id === good.id)).toMatchObject({ status: 'accepted' });
    expect(await cloud.row('transactions', bad.id)).toBeUndefined();
  });

  it('não usa categoria nem banco de outro workspace', async () => {
    const bruno = await cloud.createUser('bruno@exemplo.com');
    const brunoWs = await cloud.createWorkspace(bruno);
    const brunoCategory = change('categories', { name: 'Do Bruno' });
    const brunoBank = change('banks', bankData({ name: 'Do Bruno' }));
    await push([brunoCategory, brunoBank], bruno, brunoWs);

    const results = await push([
      change('transactions', txData({ category_id: brunoCategory.id })),
      change('transactions', txData({ bank_id: brunoBank.id }))
    ]);
    expect(results.map((r) => r.status)).toEqual(['invalid', 'invalid']);
    expect(results[0].message).toMatch(/Categoria não encontrada/);
    expect(results[1].message).toMatch(/Banco não encontrado/);
  });

  it('não altera registro de outro workspace, mesmo sabendo o ID', async () => {
    const bruno = await cloud.createUser('bruno@exemplo.com');
    const brunoWs = await cloud.createWorkspace(bruno);
    const brunoBank = change('banks', bankData({ name: 'Do Bruno' }));
    await push([brunoBank], bruno, brunoWs);

    const [result] = await push([edit(brunoBank, { name: 'Invadido' }, 1, '2026-12-01T00:00:00Z')]);
    expect(result.status).toBe('forbidden');
    expect((await cloud.row('banks', brunoBank.id)).name).toBe('Do Bruno');
  });

  it('tabela desconhecida e alteração sem id viram invalid', async () => {
    const results = await push([{ ...change('users', {}) }, { ...change('banks', bankData()), id: null }]);
    expect(results.map((r) => r.status)).toEqual(['invalid', 'invalid']);
  });

  it('recusa lote com mais de 500 alterações', async () => {
    const many = Array.from({ length: 501 }, () => change('banks', bankData()));
    await expect(push(many)).rejects.toThrow(/até 500/);
  });

  it('grava o autor da transação (a conta da nuvem)', async () => {
    const tx = change('transactions', txData());
    await push([tx]);
    expect((await cloud.row('transactions', tx.id)).created_by).toBe(ana);
  });
});

describe('sync_pull', () => {
  it('devolve o que mudou depois do cursor, em ordem, com o cursor novo', async () => {
    const category = change('categories', { name: 'Pets' });
    const bank = change('banks', bankData());
    const tx = change('transactions', txData({ category_id: category.id, bank_id: bank.id }));
    await push([category, bank, tx]);

    const first = await pull(0);
    expect(first.changes.map((c) => [c.table, c.row.id])).toEqual([['categories', category.id], ['banks', bank.id], ['transactions', tx.id]]);
    expect(first.has_more).toBe(false);
    expect(first.cursor).toBe(Number(first.changes[2].row.server_seq));

    expect(await pull(first.cursor)).toEqual({ changes: [], cursor: first.cursor, has_more: false });

    await push([edit(bank, { name: 'Renomeado' }, 1, '2026-12-01T00:00:00Z')]);
    const next = await pull(first.cursor);
    expect(next.changes.map((c) => c.row.name)).toEqual(['Renomeado']);
    expect(next.cursor).toBeGreaterThan(first.cursor);
  });

  it('pagina: has_more avisa que há mais, e o cursor continua de onde parou', async () => {
    const banks = Array.from({ length: 5 }, (_, i) => change('banks', bankData({ name: `Banco ${i}` })));
    await push(banks);
    const seen = [];
    let cursor = 0;
    let pages = 0;
    for (;;) {
      const page = await pull(cursor, 2);
      pages++;
      seen.push(...page.changes.map((c) => c.row.name));
      cursor = page.cursor;
      if (!page.has_more) break;
    }
    expect(seen).toEqual(['Banco 0', 'Banco 1', 'Banco 2', 'Banco 3', 'Banco 4']);
    expect(pages).toBe(3);
  });

  it('inclui as exclusões, para os outros aparelhos excluírem também', async () => {
    const { sent } = await createBank();
    const { cursor } = await pull(0);
    await push([{ ...sent, base_version: 1, updated_at: at('2026-01-02T10:00:00Z'), deleted_at: at('2026-01-02T10:00:00Z') }]);
    const { changes } = await pull(cursor);
    expect(changes).toHaveLength(1);
    expect(changes[0].row.deleted_at).not.toBeNull();
  });

  it('só devolve dados do workspace pedido; as categorias padrão não vêm (todos já as têm)', async () => {
    const other = await cloud.createWorkspace(ana, 'Outro');
    await push([change('banks', bankData({ name: 'Do outro' }))], ana, other);
    await push([change('transactions', txData({ category_id: DEFAULT_CATEGORY }))]);
    const { changes } = await pull(0);
    expect(changes.map((c) => c.table)).toEqual(['transactions']);
  });

  it('uma alteração gravada depois sempre tem número maior que o cursor já entregue', async () => {
    await createBank();
    const { cursor } = await pull(0);
    for (let i = 0; i < 5; i++) await push([change('banks', bankData({ name: `Novo ${i}` }))]);
    const { changes } = await pull(cursor);
    expect(changes).toHaveLength(5);
    expect(changes.every((c) => Number(c.row.server_seq) > cursor)).toBe(true);
  });
});
