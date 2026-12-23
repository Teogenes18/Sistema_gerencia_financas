/**
 * Conversão entre os registros do aparelho (camelCase, src/core/rules/STORE.md) e
 * os da nuvem (snake_case, supabase/migrations). Um teste confere que a nuvem
 * tem todos estes campos (tests/cloud/schema.test.js).
 */

/** Tabelas sincronizadas, na ordem em que precisam ser gravadas (uma transação usa categoria e banco). */
const SYNC_TABLES = ['categories', 'banks', 'transactions'];

/** Campos de cada tabela: nome no aparelho → nome na nuvem. */
const FIELDS = {
  categories: { name: 'name' },
  banks: { name: 'name', balanceCents: 'balance_cents', isActive: 'is_active' },
  transactions: {
    transactionType: 'transaction_type',
    amountCents: 'amount_cents',
    occurredOn: 'occurred_on',
    description: 'description',
    categoryId: 'category_id',
    bankId: 'bank_id',
    status: 'status'
  }
};

const iso = (value) => (value === null || value === undefined ? null : new Date(value).toISOString());

function fieldsOf(table) {
  const fields = FIELDS[table];
  if (!fields) throw new Error(`Tabela sem sincronização: ${table}`);
  return fields;
}

/** Registro pendente do aparelho → alteração para o sync_push. */
function toChange(table, row) {
  const fields = fieldsOf(table);
  return {
    table,
    id: row.id,
    base_version: row.version,
    created_at: iso(row.createdAt),
    updated_at: iso(row.updatedAt),
    deleted_at: iso(row.deletedAt),
    data: Object.fromEntries(Object.entries(fields).map(([local, remote]) => [remote, row[local] === undefined ? null : row[local]]))
  };
}

/** Registro da nuvem (sync_pull ou envio recusado) → formato do aparelho, para store.sync.applyRemote. */
function fromRemote(table, remote) {
  const fields = fieldsOf(table);
  const row = {
    id: remote.id,
    createdAt: iso(remote.created_at),
    updatedAt: iso(remote.updated_at),
    deletedAt: iso(remote.deleted_at),
    version: Number(remote.version)
  };
  for (const [local, cloud] of Object.entries(fields)) row[local] = remote[cloud];
  if (table === 'banks') {
    row.isActive = Boolean(row.isActive);
    row.balanceCents = Number(row.balanceCents);
  }
  if (table === 'transactions') {
    row.amountCents = Number(row.amountCents);
    row.status = Number(row.status);
    row.occurredOn = String(row.occurredOn).slice(0, 10);
  }
  return row;
}

module.exports = { SYNC_TABLES, FIELDS, toChange, fromRemote };
