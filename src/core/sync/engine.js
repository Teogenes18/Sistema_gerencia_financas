const { SYNC_TABLES, toChange, fromRemote } = require('./fields');

/**
 * Motor de sincronização de um aparelho: envia o que mudou aqui e recebe o que mudou
 * nos outros aparelhos. Funciona com qualquer armazenamento que cumpra o contrato
 * (src/core/rules/STORE.md) e qualquer nuvem que fale a API de supabase/README.md.
 *
 * @param {object} deps
 * @param {object} deps.store o armazenamento do aparelho
 * @param {object} deps.api a nuvem:
 *   - ensureWorkspace(workspaceId): garante que o workspace existe na nuvem (create_workspace);
 *   - push(workspaceId, changes) → { results } (sync_push);
 *   - pull(workspaceId, since, limit) → { changes, cursor, has_more } (sync_pull).
 * @param {number} [deps.batchSize] alterações por envio (a nuvem aceita até 500)
 * @param {number} [deps.pageSize] registros por página no recebimento (até 1000)
 */
function createSyncEngine({ store, api, batchSize = 500, pageSize = 500 }) {
  if (!store || !store.sync) throw new Error('O motor de sincronização precisa de um armazenamento com operações de sync.');
  if (!api || typeof api.push !== 'function' || typeof api.pull !== 'function' || typeof api.ensureWorkspace !== 'function') {
    throw new Error('O motor de sincronização precisa da API da nuvem (ensureWorkspace, push e pull).');
  }

  /**
   * 1. Envia as pendências, em lotes. Aceitas: marcadas como enviadas. Recusadas:
   *    o aparelho fica com a versão da nuvem, a menos que a pessoa tenha mexido no
   *    registro durante o envio (aí a alteração nova vai no próximo envio).
   *    forbidden/invalid: continuam pendentes e voltam no relatório.
   */
  async function push(workspaceId, report) {
    const pending = await store.sync.listPending(workspaceId);
    const queue = SYNC_TABLES.flatMap((table) => pending[table].map((row) => ({ table, row })));

    for (let start = 0; start < queue.length; start += batchSize) {
      const batch = queue.slice(start, start + batchSize);
      const sent = new Map(batch.map((item) => [`${item.table}:${item.row.id}`, item.row]));
      const { results } = await api.push(workspaceId, batch.map(({ table, row }) => toChange(table, row)));

      for (const result of results) {
        const row = sent.get(`${result.table}:${result.id}`);
        if (!row) continue;
        if (result.status === 'accepted') {
          await store.sync.markSynced(workspaceId, result.table, result.id, { localRevision: row.localRevision, version: Number(result.version) });
          report.sent++;
        } else if (result.status === 'rejected') {
          const outcome = await store.sync.applyRemote(workspaceId, result.table, fromRemote(result.table, result.row), {
            expectedLocalRevision: row.localRevision
          });
          report.replacedByCloud += outcome === 'applied' ? 1 : 0;
        } else {
          report.failed.push({ table: result.table, id: result.id, status: result.status, message: result.message || null });
        }
      }
    }
  }

  /**
   * 2. Recebe tudo o que mudou desde o cursor (todas as páginas) e grava na ordem
   *    categorias → bancos → transações, para nenhuma transação chegar antes da
   *    categoria ou do banco dela. Só então guarda o cursor novo: se algo falhar no
   *    meio, a próxima sincronização recebe tudo de novo (gravar duas vezes não
   *    muda nada).
   */
  async function pull(workspaceId, report) {
    let cursor = await store.sync.getCursor(workspaceId);
    const received = [];
    for (;;) {
      const page = await api.pull(workspaceId, cursor, pageSize);
      received.push(...page.changes);
      cursor = Number(page.cursor);
      if (!page.has_more) break;
    }

    for (const table of SYNC_TABLES) {
      for (const change of received) {
        if (change.table !== table) continue;
        const outcome = await store.sync.applyRemote(workspaceId, table, fromRemote(table, change.row));
        if (outcome === 'inserted' || outcome === 'applied') report.received++;
      }
    }
    await store.sync.setCursor(workspaceId, cursor);
  }

  const running = new Map();

  /**
   * Sincroniza o workspace: envia e depois recebe. Se já houver uma sincronização
   * em andamento para ele, devolve a mesma (não roda duas ao mesmo tempo).
   *
   * @returns {Promise<{ sent: number, replacedByCloud: number, received: number, failed: object[] }>}
   *   sent: alterações aceitas pela nuvem; replacedByCloud: registros em que valeu a
   *   versão da nuvem; received: registros novos ou alterados vindos da nuvem;
   *   failed: alterações recusadas por regra (continuam pendentes).
   */
  function sync(workspaceId) {
    if (running.has(workspaceId)) return running.get(workspaceId);
    const task = (async () => {
      const report = { sent: 0, replacedByCloud: 0, received: 0, failed: [] };
      await api.ensureWorkspace(workspaceId);
      await push(workspaceId, report);
      await pull(workspaceId, report);
      return report;
    })().finally(() => running.delete(workspaceId));
    running.set(workspaceId, task);
    return task;
  }

  /**
   * "Reenviar tudo para a nuvem": manda de novo todos os dados do aparelho e recebe
   * tudo desde o começo. Recupera a nuvem se ela tiver perdido dados; se não tiver,
   * nada muda (os registros iguais voltam como estão).
   */
  async function resendAll(workspaceId) {
    await store.sync.markAllForResend(workspaceId);
    return sync(workspaceId);
  }

  return { sync, resendAll };
}

module.exports = { createSyncEngine };
