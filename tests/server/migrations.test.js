import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { Sequelize } = require('sequelize');
// O mesmo driver do app (com criptografia), para testar as migrações exatamente como rodam nele.
const sqliteDriver = require('../../src/server/database/sqliteDriver');
const { runMigrations, MIGRATIONS_TABLE } = require('../../src/server/database/migrator');
const migrations = require('../../src/server/database/migrations');
// Os modelos ficam ligados ao banco em memória dos testes; aqui só lemos suas definições.
const models = require('../../src/server/models');
const { DEFAULT_CATEGORY_IDS: CATEGORY } = require('../../src/server/database/migrations/0005-uuid-e-exclusao-logica');

// Esquema exato que o sequelize.sync({ alter: true }) gerava até a versão 901e697,
// extraído de um banco criado pelo próprio aplicativo.
const SYNC_SCHEMA = {
  banks:
    'CREATE TABLE `banks` (`id` INTEGER PRIMARY KEY AUTOINCREMENT, `name` VARCHAR(255) NOT NULL, `balance` FLOAT NOT NULL, `isActive` TINYINT(1) NOT NULL DEFAULT 1, `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL)',
  categories:
    'CREATE TABLE `categories` (`id` INTEGER PRIMARY KEY AUTOINCREMENT, `name` VARCHAR(255) NOT NULL, `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL)',
  transactions:
    'CREATE TABLE `transactions` (`id` INTEGER PRIMARY KEY AUTOINCREMENT, `transactionType` VARCHAR(255) NOT NULL, `amount` FLOAT NOT NULL, `occurredOn` VARCHAR(255) NOT NULL, `description` VARCHAR(255) NOT NULL, `categoryId` INTEGER NOT NULL REFERENCES `categories` (`id`) ON DELETE SET NULL ON UPDATE CASCADE, `bankId` INTEGER REFERENCES `banks` (`id`) ON DELETE SET NULL ON UPDATE CASCADE, `userEmail` VARCHAR(255) NOT NULL REFERENCES `users` (`email`) ON DELETE NO ACTION ON UPDATE CASCADE, `status` SMALLINT NOT NULL DEFAULT 1, `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL)',
  users:
    'CREATE TABLE `users` (`email` VARCHAR(255) PRIMARY KEY, `fullName` VARCHAR(255) NOT NULL, `passwordHash` VARCHAR(255) NOT NULL, `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL)'
};

// Esquema das versões de nov/2025 (commit df88803): sem categorias e sem categoryId/bankId.
const LEGACY_SCHEMA = [
  'CREATE TABLE `users` (`email` VARCHAR(255) PRIMARY KEY, `fullName` VARCHAR(255) NOT NULL, `passwordHash` VARCHAR(255) NOT NULL, `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL)',
  'CREATE TABLE `banks` (`id` INTEGER PRIMARY KEY AUTOINCREMENT, `name` VARCHAR(255) NOT NULL, `balance` FLOAT NOT NULL, `isActive` TINYINT(1) NOT NULL DEFAULT 1, `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL)',
  'CREATE TABLE `transactions` (`id` INTEGER PRIMARY KEY AUTOINCREMENT, `transactionType` VARCHAR(255) NOT NULL, `amount` FLOAT NOT NULL, `occurredOn` VARCHAR(255) NOT NULL, `description` VARCHAR(255) NOT NULL, `userEmail` VARCHAR(255) NOT NULL REFERENCES `users` (`email`) ON DELETE NO ACTION ON UPDATE CASCADE, `status` SMALLINT NOT NULL DEFAULT 1, `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL)'
];

const NOW = "'2026-01-01 10:00:00.000 +00:00'";

let root;
let open = [];

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'financas-migracoes-'));
});

afterEach(async () => {
  for (const db of open) await db.close();
  open = [];
  fs.rmSync(root, { recursive: true, force: true });
});

function openDatabase(name = 'finance.sqlite') {
  const db = new Sequelize({ dialect: 'sqlite', dialectModule: sqliteDriver, storage: path.join(root, name), logging: false });
  open.push(db);
  return db;
}

const silentLogger = { warn: vi.fn(), info: vi.fn() };
const upTo = (name) => migrations.slice(0, migrations.findIndex((m) => m.name === name) + 1);
const migrate = (db, options = {}) =>
  runMigrations(db, { migrations, backupDir: path.join(root, 'backups'), logger: silentLogger, ...options });

async function tableSql(db) {
  const [rows] = await db.query(
    `SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> '${MIGRATIONS_TABLE}'`
  );
  return Object.fromEntries(rows.map((r) => [r.name, r.sql]));
}

async function appliedNames(db) {
  const [rows] = await db.query(`SELECT name FROM ${MIGRATIONS_TABLE} ORDER BY name`);
  return rows.map((r) => r.name);
}

const count = async (db, table) => (await db.query(`SELECT COUNT(*) AS n FROM ${table}`))[0][0].n;

async function seedCurrentSchemaWithData(db) {
  for (const sql of Object.values(SYNC_SCHEMA)) await db.query(sql);
  await db.query(`INSERT INTO users VALUES ('ana@exemplo.com', 'Ana', 'hash', ${NOW}, ${NOW})`);
  await db.query(`INSERT INTO categories VALUES (3, 'Alimentação', ${NOW}, ${NOW})`);
  await db.query(`INSERT INTO banks VALUES (1, 'Nubank', 100, 1, ${NOW}, ${NOW})`);
  await db.query(
    `INSERT INTO transactions VALUES (1, 'despesa', 45.9, '2026-01-05', 'Mercado', 3, 1, 'ana@exemplo.com', 1, ${NOW}, ${NOW})`
  );
}

describe('banco novo', () => {
  it('aplica todas as migrações em ordem', async () => {
    const db = openDatabase();
    const result = await migrate(db);

    expect(result.applied).toEqual([
      '0001-esquema-inicial',
      '0002-categorias-padrao',
      '0003-valores-em-centavos',
      '0004-usuarios-e-workspaces',
      '0005-uuid-e-exclusao-logica',
      '0006-categorias-por-workspace',
      '0007-preparar-sincronizacao'
    ]);
    expect(await appliedNames(db)).toEqual(result.applied);
  });

  it('a migração 0001 gera exatamente o mesmo esquema que o sync({ alter: true }) gerava', async () => {
    const db = openDatabase();
    await migrate(db, { migrations: migrations.slice(0, 1) });
    expect(await tableSql(db)).toEqual(SYNC_SCHEMA);
  });

  it('cria as 8 categorias padrão', async () => {
    const db = openDatabase();
    await migrate(db);
    expect(await count(db, 'categories')).toBe(8);
  });

  it('não faz backup de um banco vazio', async () => {
    const db = openDatabase();
    const result = await migrate(db);
    expect(result.backupPath).toBeNull();
  });

  it('não reaplica nada na segunda execução', async () => {
    const db = openDatabase();
    await migrate(db);
    const second = await migrate(db);

    expect(second).toEqual({ applied: [], backupPath: null });
    expect(await count(db, 'categories')).toBe(8);
  });
});

describe('modelos e migrações', () => {
  it('as colunas dos modelos batem com as tabelas criadas pelas migrações', async () => {
    const db = openDatabase();
    await migrate(db);
    const queryInterface = db.getQueryInterface();

    for (const model of Object.values(models)) {
      const columns = await queryInterface.describeTable(model.tableName);
      const attributes = model.getAttributes();

      expect(Object.keys(columns).sort(), model.tableName).toEqual(Object.keys(attributes).sort());
      for (const [name, attribute] of Object.entries(attributes)) {
        const expectedNullable = attribute.primaryKey ? columns[name].allowNull : attribute.allowNull !== false;
        expect(columns[name].allowNull, `${model.tableName}.${name} allowNull`).toBe(expectedNullable);
        expect(Boolean(columns[name].primaryKey), `${model.tableName}.${name} primaryKey`).toBe(
          Boolean(attribute.primaryKey)
        );
      }
    }
  });
});

describe('banco criado pelo sync (versões até 901e697)', () => {
  it('preserva todos os dados, com os valores convertidos para centavos', async () => {
    const db = openDatabase();
    await seedCurrentSchemaWithData(db);

    await migrate(db);

    const [[tx]] = await db.query('SELECT * FROM transactions');
    const [[bank]] = await db.query('SELECT * FROM banks');
    expect(bank).toMatchObject({ name: 'Nubank', balanceCents: 10000 });
    expect(tx).toMatchObject({ description: 'Mercado', amountCents: 4590, categoryId: CATEGORY[3], bankId: bank.id });
    expect(await count(db, 'users')).toBe(1);
    expect(await count(db, 'banks')).toBe(1);
  });

  it('fica com exatamente o mesmo esquema de um banco novo', async () => {
    const upgraded = openDatabase('antigo.sqlite');
    await seedCurrentSchemaWithData(upgraded);
    await migrate(upgraded);

    const fresh = openDatabase('novo.sqlite');
    await migrate(fresh);

    expect(await tableSql(upgraded)).toEqual(await tableSql(fresh));
  });

  it('completa as categorias padrão sem duplicar nem alterar as existentes', async () => {
    const db = openDatabase();
    await seedCurrentSchemaWithData(db);
    await db.query(`UPDATE categories SET name = 'Comida' WHERE id = 3`);

    await migrate(db);

    expect(await count(db, 'categories')).toBe(8);
    const [[cat]] = await db.query('SELECT name FROM categories WHERE legacyId = 3');
    expect(cat.name).toBe('Comida');
  });

  it('faz um backup válido, com os dados, antes de migrar', async () => {
    const db = openDatabase();
    await seedCurrentSchemaWithData(db);

    const { backupPath } = await migrate(db);

    expect(backupPath).toMatch(/backups[\\/]finance-antes-migracao-.*\.sqlite$/);
    const backup = new Sequelize({ dialect: 'sqlite', dialectModule: sqliteDriver, storage: backupPath, logging: false });
    open.push(backup);
    expect(await count(backup, 'transactions')).toBe(1);
  });
});

describe('banco de versões antigas (nov/2025)', () => {
  it('cria o que falta e preserva as transações existentes', async () => {
    const db = openDatabase();
    for (const sql of LEGACY_SCHEMA) await db.query(sql);
    await db.query(`INSERT INTO users VALUES ('ana@exemplo.com', 'Ana', 'hash', ${NOW}, ${NOW})`);
    await db.query(
      `INSERT INTO transactions VALUES (1, 'receita', 3500, '2025-11-05', 'Salário', 'ana@exemplo.com', 1, ${NOW}, ${NOW})`
    );

    await migrate(db);

    expect(await count(db, 'categories')).toBe(8);
    const columns = await db.getQueryInterface().describeTable('transactions');
    expect(columns).toHaveProperty('categoryId');
    expect(columns).toHaveProperty('bankId');

    const [[tx]] = await db.query('SELECT * FROM transactions');
    expect(tx).toMatchObject({ description: 'Salário', amountCents: 350000, categoryId: null, bankId: null });
    expect(silentLogger.warn).toHaveBeenCalledWith(expect.stringMatching(/transactions\.categoryId/));
  });
});

describe('0003: valores em centavos', () => {
  // Valores que, gravados como FLOAT, não têm representação exata em binário.
  const CASES = [
    [45.9, 4590],
    [387.42, 38742],
    [0.29, 29],
    [1.15, 115],
    [0.1 + 0.2, 30],
    [1234.56, 123456],
    [4200, 420000],
    [0.01, 1],
    [0, 0]
  ];

  async function oldSchemaWithAmounts(db, amounts, balance) {
    for (const sql of Object.values(SYNC_SCHEMA)) await db.query(sql);
    await db.query(`INSERT INTO users VALUES ('ana@exemplo.com', 'Ana', 'hash', ${NOW}, ${NOW})`);
    await db.query(`INSERT INTO categories VALUES (3, 'Alimentação', ${NOW}, ${NOW})`);
    await db.query(`INSERT INTO banks VALUES (1, 'Itaú', ?, 1, ${NOW}, ${NOW})`, { replacements: [balance] });
    for (const [i, amount] of amounts.entries()) {
      await db.query(
        `INSERT INTO transactions VALUES (?, 'despesa', ?, '2026-01-05', 'x', 3, 1, 'ana@exemplo.com', 1, ${NOW}, ${NOW})`,
        { replacements: [i + 1, amount] }
      );
    }
  }

  it('converte cada valor para o centavo exato', async () => {
    const db = openDatabase();
    await oldSchemaWithAmounts(db, CASES.map(([amount]) => amount), 0);

    await migrate(db, { migrations: upTo('0003-valores-em-centavos') });

    const [rows] = await db.query('SELECT amountCents FROM transactions ORDER BY id');
    expect(rows.map((r) => r.amountCents)).toEqual(CASES.map(([, cents]) => cents));
  });

  it('converte saldos negativos', async () => {
    const db = openDatabase();
    await oldSchemaWithAmounts(db, [], -86.92);

    await migrate(db, { migrations: upTo('0003-valores-em-centavos') });

    const [[bank]] = await db.query('SELECT balanceCents FROM banks');
    expect(bank.balanceCents).toBe(-8692);
  });

  it('a soma em centavos é exata, ao contrário da soma de reais em JavaScript', async () => {
    const amounts = Array(10).fill(0.1);
    // É assim que as telas somam hoje: o resultado não é 1.
    expect(amounts.reduce((total, value) => total + value, 0)).toBe(0.9999999999999999);

    const db = openDatabase();
    await oldSchemaWithAmounts(db, amounts, 0);
    await migrate(db, { migrations: upTo('0003-valores-em-centavos') });

    const [rows] = await db.query('SELECT amountCents FROM transactions');
    expect(rows.reduce((total, row) => total + row.amountCents, 0)).toBe(100);
  });

  it('remove as colunas antigas e grava centavos como INTEGER NOT NULL', async () => {
    const db = openDatabase();
    await migrate(db, { migrations: upTo('0003-valores-em-centavos') });
    const queryInterface = db.getQueryInterface();

    const transactions = await queryInterface.describeTable('transactions');
    const banks = await queryInterface.describeTable('banks');
    expect(transactions).not.toHaveProperty('amount');
    expect(banks).not.toHaveProperty('balance');
    expect(transactions.amountCents).toMatchObject({ type: 'INTEGER', allowNull: false });
    expect(banks.balanceCents).toMatchObject({ type: 'INTEGER', allowNull: false });
  });

  it('não faz nada se o banco já estiver em centavos', async () => {
    const db = openDatabase();
    await migrate(db, { migrations: upTo('0003-valores-em-centavos') });
    const centavos = migrations.find((m) => m.name === '0003-valores-em-centavos');

    await db.transaction((transaction) =>
      centavos.up({ sequelize: db, queryInterface: db.getQueryInterface(), transaction })
    );

    expect(await db.getQueryInterface().describeTable('transactions')).toHaveProperty('amountCents');
  });
});

describe('segurança do executor', () => {
  it('desfaz por completo uma migração que falha e não executa as seguintes', async () => {
    const db = openDatabase();
    const later = vi.fn();
    const custom = [
      {
        name: '0001-ok',
        up: ({ queryInterface, transaction }) =>
          queryInterface.createTable('a', { id: { type: 'INTEGER', primaryKey: true } }, { transaction })
      },
      {
        name: '0002-falha',
        up: async ({ queryInterface, transaction }) => {
          await queryInterface.createTable('b', { id: { type: 'INTEGER', primaryKey: true } }, { transaction });
          throw new Error('falha simulada');
        }
      },
      { name: '0003-depois', up: later }
    ];

    await expect(runMigrations(db, { migrations: custom })).rejects.toThrow('falha simulada');

    expect(Object.keys(await tableSql(db))).toEqual(['a']);
    expect(await appliedNames(db)).toEqual(['0001-ok']);
    expect(later).not.toHaveBeenCalled();
  });

  it('recusa abrir um banco atualizado por uma versão mais nova do app', async () => {
    const db = openDatabase();
    await migrate(db);
    await db.query(`INSERT INTO ${MIGRATIONS_TABLE} VALUES ('9999-versao-futura', ${NOW})`);

    await expect(migrate(db)).rejects.toThrow(/versão mais nova/);
  });

  it('exige migrações em ordem e sem nomes repetidos', async () => {
    const db = openDatabase();
    const up = async () => {};
    await expect(runMigrations(db, { migrations: [{ name: '0002-b', up }, { name: '0001-a', up }] })).rejects.toThrow(
      /ordem/
    );
    await expect(runMigrations(db, { migrations: [{ name: '0001-a', up }, { name: '0001-a', up }] })).rejects.toThrow(
      /repetidos/
    );
  });

  it('mantém apenas os backups mais recentes', async () => {
    const db = openDatabase();
    await seedCurrentSchemaWithData(db);
    const backupDir = path.join(root, 'backups');
    const up = async () => {};

    for (let i = 1; i <= 4; i++) {
      const list = Array.from({ length: i }, (_, n) => ({ name: `000${n + 1}-passo`, up }));
      await runMigrations(db, { migrations: list, backupDir, keepBackups: 2 });
      await new Promise((resolve) => setTimeout(resolve, 5)); // nomes com horários diferentes
    }

    expect(fs.readdirSync(backupDir)).toHaveLength(2);
  });
});

describe('executor: migrações que recriam tabelas (rebuildsTables)', () => {
  // Pai e filho com ON DELETE SET NULL, como transactions -> banks.
  async function parentAndChild(db) {
    await db.query('CREATE TABLE pai (id INTEGER PRIMARY KEY, nome TEXT)');
    await db.query(
      'CREATE TABLE filho (id INTEGER PRIMARY KEY, paiId INTEGER REFERENCES pai (id) ON DELETE SET NULL)'
    );
    await db.query("INSERT INTO pai VALUES (1, 'a'), (2, 'b')");
    await db.query('INSERT INTO filho VALUES (10, 1), (20, 2)');
  }

  const rebuildParent = {
    name: '0001-recria-pai',
    rebuildsTables: true,
    up: async ({ sequelize }) => {
      await sequelize.query('CREATE TABLE pai_novo (id INTEGER PRIMARY KEY, nome TEXT NOT NULL)');
      await sequelize.query('INSERT INTO pai_novo SELECT id, nome FROM pai');
      await sequelize.query('DROP TABLE pai');
      await sequelize.query('ALTER TABLE pai_novo RENAME TO pai');
    }
  };

  it('recria uma tabela sem disparar o ON DELETE SET NULL das tabelas que a referenciam', async () => {
    const db = openDatabase();
    await parentAndChild(db);

    await runMigrations(db, { migrations: [rebuildParent] });

    const [rows] = await db.query('SELECT id, paiId FROM filho ORDER BY id');
    expect(rows).toEqual([
      { id: 10, paiId: 1 },
      { id: 20, paiId: 2 }
    ]);
  });

  it('religa as chaves estrangeiras ao terminar', async () => {
    const db = openDatabase();
    await parentAndChild(db);
    await runMigrations(db, { migrations: [rebuildParent] });

    const { foreign_keys } = await db.query('PRAGMA foreign_keys', { plain: true });
    expect(foreign_keys).toBe(1);
  });

  it('desfaz tudo e religa as chaves estrangeiras se a migração falhar', async () => {
    const db = openDatabase();
    const failing = {
      name: '0001-falha',
      rebuildsTables: true,
      up: async ({ sequelize }) => {
        await sequelize.query('CREATE TABLE criada_antes_da_falha (id INTEGER PRIMARY KEY)');
        throw new Error('falha simulada');
      }
    };

    await expect(runMigrations(db, { migrations: [failing] })).rejects.toThrow('falha simulada');

    expect(Object.keys(await tableSql(db))).toEqual([]);
    expect(await appliedNames(db)).toEqual([]);
    const { foreign_keys } = await db.query('PRAGMA foreign_keys', { plain: true });
    expect(foreign_keys).toBe(1);
  });

  it('recusa gravar se a migração deixar referências quebradas', async () => {
    const db = openDatabase();
    await parentAndChild(db);
    const breaksReferences = {
      name: '0001-quebra',
      rebuildsTables: true,
      up: ({ sequelize }) => sequelize.query('DELETE FROM pai WHERE id = 1')
    };

    await expect(runMigrations(db, { migrations: [breaksReferences] })).rejects.toThrow(/referências quebradas/);

    const [pais] = await db.query('SELECT id FROM pai ORDER BY id');
    expect(pais.map((p) => p.id)).toEqual([1, 2]);
    expect(await appliedNames(db)).toEqual([]);
  });
});

describe('0004: usuários e workspaces', () => {
  const stamp = (day) => `'2026-01-0${day} 10:00:00.000 +00:00'`;

  /**
   * Banco no esquema do sync (como as versões antigas deixavam), com usuários,
   * bancos e transações. `orphans` são transações cujo e-mail não tem usuário.
   */
  async function seedSync(db, { users = [], banks = [], transactions = [], orphans = [] }) {
    for (const sql of Object.values(SYNC_SCHEMA)) await db.query(sql);
    await db.query(`INSERT INTO categories VALUES (3, 'Alimentação', ${NOW}, ${NOW})`);
    for (const [i, email] of users.entries()) {
      await db.query(`INSERT INTO users VALUES (?, ?, 'hash', ${stamp(i + 1)}, ${stamp(i + 1)})`, {
        replacements: [email, email.split('@')[0]]
      });
    }
    for (const [id, name, balance] of banks) {
      await db.query(`INSERT INTO banks VALUES (?, ?, ?, 1, ${NOW}, ${NOW})`, { replacements: [id, name, balance] });
    }
    const insertTx = ([id, email, bankId, amount]) =>
      db.query(
        `INSERT INTO transactions VALUES (?, 'despesa', ?, '2026-01-05', ?, 3, ?, ?, 1, ${NOW}, ${NOW})`,
        { replacements: [id, amount, `tx${id}`, bankId, email] }
      );
    for (const tx of transactions) await insertTx(tx);
    if (orphans.length) {
      await db.query('PRAGMA foreign_keys = OFF');
      for (const tx of orphans) await insertTx(tx);
      await db.query('PRAGMA foreign_keys = ON');
    }
  }

  const one = async (db, sql) => (await db.query(sql))[0][0];
  const all = async (db, sql) => (await db.query(sql))[0];

  it('dá um UUID a cada usuário, grava o e-mail em minúsculas e cria o workspace pessoal', async () => {
    const db = openDatabase();
    await seedSync(db, { users: ['Ana@Exemplo.com'] });

    await migrate(db, { migrations: upTo('0004-usuarios-e-workspaces') });

    const user = await one(db, 'SELECT * FROM users');
    expect(user.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(user.email).toBe('ana@exemplo.com');
    const member = await one(db, 'SELECT * FROM workspace_members');
    expect(member).toMatchObject({ userId: user.id, role: 'owner' });
    expect(await one(db, 'SELECT name FROM workspaces')).toEqual({ name: 'Pessoal' });
  });

  it('com um usuário, os bancos e transações passam a ser dele, mantendo os IDs e valores', async () => {
    const db = openDatabase();
    await seedSync(db, {
      users: ['ana@exemplo.com'],
      banks: [[7, 'Nubank', 100]],
      transactions: [[42, 'ana@exemplo.com', 7, 45.9]]
    });

    await migrate(db, { migrations: upTo('0004-usuarios-e-workspaces') });

    const { id: userId } = await one(db, 'SELECT id FROM users');
    const { workspaceId } = await one(db, 'SELECT workspaceId FROM workspace_members');
    expect(await one(db, 'SELECT * FROM banks')).toMatchObject({ id: 7, workspaceId, name: 'Nubank', balanceCents: 10000 });
    expect(await one(db, 'SELECT * FROM transactions')).toMatchObject({
      id: 42,
      workspaceId,
      userId,
      bankId: 7,
      amountCents: 4590,
      description: 'tx42'
    });
    expect(await db.getQueryInterface().describeTable('transactions')).not.toHaveProperty('userEmail');
  });

  it('com vários usuários, cada um fica com os mesmos bancos que via e as próprias transações', async () => {
    const db = openDatabase();
    await seedSync(db, {
      users: ['ana@exemplo.com', 'bruno@exemplo.com'],
      banks: [[1, 'Nubank', 100]],
      transactions: [
        [1, 'ana@exemplo.com', 1, 10],
        [2, 'bruno@exemplo.com', 1, 20]
      ]
    });

    await migrate(db, { migrations: upTo('0004-usuarios-e-workspaces') });

    const members = await all(
      db,
      'SELECT u.email, m.workspaceId FROM workspace_members m JOIN users u ON u.id = m.userId ORDER BY u.email'
    );
    const ws = Object.fromEntries(members.map((m) => [m.email.split('@')[0], m.workspaceId]));
    expect(ws.ana).not.toBe(ws.bruno);

    const banks = await all(db, 'SELECT id, workspaceId, name, balanceCents FROM banks ORDER BY id');
    expect(banks).toHaveLength(2);
    const bancoAna = banks.find((b) => b.workspaceId === ws.ana);
    const bancoBruno = banks.find((b) => b.workspaceId === ws.bruno);
    expect(bancoAna).toMatchObject({ id: 1, name: 'Nubank', balanceCents: 10000 });
    expect(bancoBruno).toMatchObject({ name: 'Nubank', balanceCents: 10000 });

    const txs = await all(db, 'SELECT id, workspaceId, bankId FROM transactions ORDER BY id');
    expect(txs).toEqual([
      { id: 1, workspaceId: ws.ana, bankId: bancoAna.id },
      { id: 2, workspaceId: ws.bruno, bankId: bancoBruno.id }
    ]);
  });

  it('mantém como estavam e-mails que só diferem em maiúsculas', async () => {
    const db = openDatabase();
    await seedSync(db, { users: ['Ana@Exemplo.com', 'ana@exemplo.com'] });

    await migrate(db, { migrations: upTo('0004-usuarios-e-workspaces') });

    const emails = (await all(db, 'SELECT email FROM users ORDER BY email')).map((u) => u.email);
    expect(emails).toEqual(['Ana@Exemplo.com', 'ana@exemplo.com']);
    expect(silentLogger.warn).toHaveBeenCalledWith(expect.stringMatching(/maiúsculas/));
  });

  it('guarda transações sem usuário correspondente no workspace mais antigo, sem autor', async () => {
    const db = openDatabase();
    await seedSync(db, {
      users: ['ana@exemplo.com'],
      orphans: [[5, 'fantasma@exemplo.com', null, 30]]
    });

    await migrate(db, { migrations: upTo('0004-usuarios-e-workspaces') });

    const { workspaceId } = await one(db, 'SELECT workspaceId FROM workspace_members');
    expect(await one(db, 'SELECT * FROM transactions')).toMatchObject({ id: 5, workspaceId, userId: null, amountCents: 3000 });
    expect(silentLogger.warn).toHaveBeenCalledWith(expect.stringMatching(/sem usuário correspondente/));
  });

  it('guarda bancos existentes sem nenhum usuário num workspace sem membros', async () => {
    const db = openDatabase();
    await seedSync(db, { banks: [[1, 'Nubank', 10]] });

    await migrate(db, { migrations: upTo('0004-usuarios-e-workspaces') });

    const workspace = await one(db, 'SELECT * FROM workspaces');
    expect(workspace.name).toBe('Dados sem usuário');
    expect(await one(db, 'SELECT workspaceId FROM banks')).toEqual({ workspaceId: workspace.id });
    expect(await count(db, 'workspace_members')).toBe(0);
  });

  it('termina sem nenhuma referência quebrada', async () => {
    const db = openDatabase();
    await seedSync(db, {
      users: ['ana@exemplo.com', 'bruno@exemplo.com'],
      banks: [[1, 'Nubank', 100], [2, 'Itaú', 50]],
      transactions: [
        [1, 'ana@exemplo.com', 1, 10],
        [2, 'bruno@exemplo.com', 2, 20],
        [3, 'bruno@exemplo.com', null, 5]
      ]
    });

    await migrate(db, { migrations: upTo('0004-usuarios-e-workspaces') });

    expect(await all(db, 'PRAGMA foreign_key_check')).toEqual([]);
  });
});

describe('0005: UUID e exclusão lógica', () => {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const all = async (db, sql) => (await db.query(sql))[0];

  it('dá às categorias padrão UUIDs fixos e guarda o número antigo', async () => {
    const db = openDatabase();
    await migrate(db);

    const categories = await all(db, 'SELECT id, legacyId, name FROM categories ORDER BY legacyId');
    expect(categories).toHaveLength(8);
    for (const c of categories) expect(c.id).toBe(CATEGORY[c.legacyId]);
  });

  it('troca as chaves de categorias, bancos e transações por UUID e cria deletedAt', async () => {
    const db = openDatabase();
    await migrate(db);
    const queryInterface = db.getQueryInterface();

    for (const table of ['categories', 'banks', 'transactions']) {
      const columns = await queryInterface.describeTable(table);
      expect(columns.id, table).toMatchObject({ type: 'VARCHAR(36)', primaryKey: true });
      expect(columns.deletedAt, table).toMatchObject({ allowNull: true });
    }
    const transactions = await queryInterface.describeTable('transactions');
    expect(transactions.categoryId.type).toBe('VARCHAR(36)');
    expect(transactions.bankId.type).toBe('VARCHAR(36)');
  });

  it('mantém cada transação ligada ao seu banco e à sua categoria', async () => {
    const db = openDatabase();
    await seedCurrentSchemaWithData(db);

    await migrate(db);

    const [tx] = await all(
      db,
      'SELECT t.id, t.amountCents, t.deletedAt, b.name AS banco, c.name AS categoria FROM transactions t JOIN banks b ON b.id = t.bankId JOIN categories c ON c.id = t.categoryId'
    );
    expect(tx).toMatchObject({ amountCents: 4590, deletedAt: null, banco: 'Nubank', categoria: 'Alimentação' });
    expect(tx.id).toMatch(UUID);
  });

  it('com vários usuários, cada transação continua no banco do próprio workspace', async () => {
    const db = openDatabase();
    for (const sql of Object.values(SYNC_SCHEMA)) await db.query(sql);
    await db.query(`INSERT INTO categories VALUES (3, 'Alimentação', ${NOW}, ${NOW})`);
    await db.query(`INSERT INTO users VALUES ('ana@exemplo.com', 'Ana', 'h', '2026-01-01 10:00:00.000 +00:00', ${NOW})`);
    await db.query(`INSERT INTO users VALUES ('bruno@exemplo.com', 'Bruno', 'h', '2026-01-02 10:00:00.000 +00:00', ${NOW})`);
    await db.query(`INSERT INTO banks VALUES (1, 'Nubank', 100, 1, ${NOW}, ${NOW})`);
    await db.query(`INSERT INTO transactions VALUES (1, 'despesa', 10, '2026-01-05', 'da Ana', 3, 1, 'ana@exemplo.com', 1, ${NOW}, ${NOW})`);
    await db.query(`INSERT INTO transactions VALUES (2, 'despesa', 20, '2026-01-05', 'do Bruno', 3, 1, 'bruno@exemplo.com', 1, ${NOW}, ${NOW})`);

    await migrate(db);

    const rows = await all(
      db,
      'SELECT t.description, t.workspaceId = b.workspaceId AS mesmoWorkspace FROM transactions t JOIN banks b ON b.id = t.bankId ORDER BY t.description'
    );
    expect(rows).toEqual([
      { description: 'da Ana', mesmoWorkspace: 1 },
      { description: 'do Bruno', mesmoWorkspace: 1 }
    ]);
    expect(await all(db, 'PRAGMA foreign_key_check')).toEqual([]);
  });

  it('dá UUID aleatório a categorias que não são padrão, guardando o número antigo', async () => {
    const db = openDatabase();
    await seedCurrentSchemaWithData(db);
    await db.query(`INSERT INTO categories VALUES (9, 'Pets', ${NOW}, ${NOW})`);
    await db.query(`UPDATE transactions SET categoryId = 9`);

    await migrate(db);

    const [pets] = await all(db, "SELECT id, legacyId FROM categories WHERE name = 'Pets'");
    expect(pets.legacyId).toBe(9);
    expect(pets.id).toMatch(UUID);
    expect(Object.values(CATEGORY)).not.toContain(pets.id);
    const [tx] = await all(db, 'SELECT categoryId FROM transactions');
    expect(tx.categoryId).toBe(pets.id);
  });

  it('recria os índices por workspace', async () => {
    const db = openDatabase();
    await migrate(db);
    const indexes = (await all(db, "SELECT name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%' ORDER BY name")).map((i) => i.name);
    // Os índices *_pendentes são da 0007 (sincronização).
    expect(indexes.filter((name) => !name.endsWith('_pendentes'))).toEqual(['banks_workspace', 'categories_workspace', 'transactions_workspace_date']);
  });
});

describe('0006: categorias por workspace', () => {
  const all = async (db, sql) => (await db.query(sql))[0];

  it('as 8 categorias padrão continuam sem dono (comuns a todos)', async () => {
    const db = openDatabase();
    await migrate(db);
    const rows = await all(db, 'SELECT id, workspaceId FROM categories ORDER BY legacyId');
    expect(rows).toHaveLength(8);
    expect(rows.every((r) => r.workspaceId === null)).toBe(true);
    expect(rows.map((r) => r.id)).toEqual(Object.values(CATEGORY));
  });

  it('preserva categorias e transações de um banco já migrado até a 0005', async () => {
    const db = openDatabase();
    await migrate(db, { migrations: upTo('0005-uuid-e-exclusao-logica') });
    await db.query(`INSERT INTO users (id, email, fullName, passwordHash, createdAt, updatedAt) VALUES ('u1', 'a@b.com', 'A', 'x', ${NOW}, ${NOW})`);
    await db.query(`INSERT INTO workspaces (id, name, createdAt, updatedAt) VALUES ('w1', 'A', ${NOW}, ${NOW})`);
    await db.query(
      `INSERT INTO transactions (id, workspaceId, userId, transactionType, amountCents, occurredOn, description, categoryId, status, createdAt, updatedAt)
       VALUES ('t1', 'w1', 'u1', 'despesa', 1000, '2026-01-10', 'Mercado', '${CATEGORY[3]}', 1, ${NOW}, ${NOW})`
    );

    await migrate(db);
    expect(await all(db, 'SELECT id, categoryId FROM transactions')).toEqual([{ id: 't1', categoryId: CATEGORY[3] }]);
    expect(await count(db, 'categories')).toBe(8);
  });

  it('excluir o workspace apaga as categorias dele, e só as dele', async () => {
    const db = openDatabase();
    await migrate(db);
    await db.query('PRAGMA foreign_keys = ON');
    for (const w of ['w1', 'w2']) await db.query(`INSERT INTO workspaces (id, name, createdAt, updatedAt) VALUES ('${w}', '${w}', ${NOW}, ${NOW})`);
    await db.query(`INSERT INTO categories (id, name, workspaceId, createdAt, updatedAt) VALUES ('c1', 'Pets', 'w1', ${NOW}, ${NOW}), ('c2', 'Viagem', 'w2', ${NOW}, ${NOW})`);

    await db.query("DELETE FROM workspaces WHERE id = 'w1'");
    expect((await all(db, 'SELECT id FROM categories WHERE workspaceId IS NOT NULL')).map((r) => r.id)).toEqual(['c2']);
    expect(await count(db, 'categories')).toBe(9);
  });

  it('recusa categoria de um workspace que não existe', async () => {
    const db = openDatabase();
    await migrate(db);
    await db.query('PRAGMA foreign_keys = ON');
    await expect(
      db.query(`INSERT INTO categories (id, name, workspaceId, createdAt, updatedAt) VALUES ('c1', 'Pets', 'nao-existe', ${NOW}, ${NOW})`)
    ).rejects.toThrow(/FOREIGN KEY/);
  });
});

describe('0007: preparar a sincronização', () => {
  const all = async (db, sql) => (await db.query(sql))[0];
  const TABLES = ['categories', 'banks', 'transactions'];

  /** Banco migrado até a 0006, com dados: um de cada, mais um banco e uma transação já excluídos. */
  async function seedUntil0006(db) {
    await migrate(db, { migrations: upTo('0006-categorias-por-workspace') });
    await db.query(`INSERT INTO users (id, email, fullName, passwordHash, createdAt, updatedAt) VALUES ('u1', 'a@b.com', 'A', 'x', ${NOW}, ${NOW})`);
    await db.query(`INSERT INTO workspaces (id, name, createdAt, updatedAt) VALUES ('w1', 'A', ${NOW}, ${NOW})`);
    await db.query(`INSERT INTO categories (id, name, workspaceId, createdAt, updatedAt) VALUES ('c1', 'Pets', 'w1', ${NOW}, ${NOW})`);
    await db.query(
      `INSERT INTO banks (id, workspaceId, name, balanceCents, isActive, createdAt, updatedAt, deletedAt)
       VALUES ('b1', 'w1', 'Nubank', 100, 1, ${NOW}, ${NOW}, NULL), ('b2', 'w1', 'Antigo', 0, 1, ${NOW}, ${NOW}, ${NOW})`
    );
    await db.query(
      `INSERT INTO transactions (id, workspaceId, userId, transactionType, amountCents, occurredOn, description, categoryId, bankId, status, createdAt, updatedAt, deletedAt)
       VALUES ('t1', 'w1', 'u1', 'despesa', 1000, '2026-01-10', 'Mercado', 'c1', 'b1', 1, ${NOW}, ${NOW}, NULL),
              ('t2', 'w1', 'u1', 'despesa', 500, '2026-01-11', 'Excluída', '${CATEGORY[3]}', NULL, 1, ${NOW}, ${NOW}, ${NOW})`
    );
  }

  const revisions = (db, table) => all(db, `SELECT id, version, localRevision, syncedRevision FROM ${table} ORDER BY id`);

  it('dados existentes ficam pendentes de envio; excluídos e categorias padrão não', async () => {
    const db = openDatabase();
    await seedUntil0006(db);
    await migrate(db);

    expect(await revisions(db, 'banks')).toEqual([
      { id: 'b1', version: 0, localRevision: 1, syncedRevision: 0 },
      { id: 'b2', version: 0, localRevision: 0, syncedRevision: 0 }
    ]);
    expect(await revisions(db, 'transactions')).toEqual([
      { id: 't1', version: 0, localRevision: 1, syncedRevision: 0 },
      { id: 't2', version: 0, localRevision: 0, syncedRevision: 0 }
    ]);
    const categories = await all(db, 'SELECT id, workspaceId, localRevision FROM categories');
    expect(categories.filter((c) => c.workspaceId === null).every((c) => c.localRevision === 0)).toBe(true);
    expect(categories.find((c) => c.id === 'c1').localRevision).toBe(1);
  });

  it('preserva os dados', async () => {
    const db = openDatabase();
    await seedUntil0006(db);
    await migrate(db);
    expect(await all(db, 'SELECT id, amountCents, categoryId, bankId, deletedAt IS NOT NULL AS deleted FROM transactions ORDER BY id')).toEqual([
      { id: 't1', amountCents: 1000, categoryId: 'c1', bankId: 'b1', deleted: 0 },
      { id: 't2', amountCents: 500, categoryId: CATEGORY[3], bankId: null, deleted: 1 }
    ]);
    expect(await count(db, 'categories')).toBe(9);
  });

  it.each(TABLES)('em %s, toda alteração local sobe o localRevision (inclusive excluir)', async (table) => {
    const db = openDatabase();
    await seedUntil0006(db);
    await migrate(db);
    const id = { categories: 'c1', banks: 'b1', transactions: 't1' }[table];

    await db.query(`UPDATE ${table} SET updatedAt = ${NOW} WHERE id = '${id}'`);
    await db.query(`UPDATE ${table} SET updatedAt = ${NOW} WHERE id = '${id}'`);
    await db.query(`UPDATE ${table} SET deletedAt = ${NOW} WHERE id = '${id}'`);
    const [row] = await all(db, `SELECT localRevision, syncedRevision, version FROM ${table} WHERE id = '${id}'`);
    expect(row).toEqual({ localRevision: 4, syncedRevision: 0, version: 0 });
  });

  it.each(TABLES)('em %s, gravações da sincronização (version ou syncedRevision) não contam como alteração local', async (table) => {
    const db = openDatabase();
    await seedUntil0006(db);
    await migrate(db);
    const id = { categories: 'c1', banks: 'b1', transactions: 't1' }[table];

    await db.query(`UPDATE ${table} SET version = 7, syncedRevision = 1 WHERE id = '${id}'`);
    let [row] = await all(db, `SELECT localRevision, syncedRevision, version FROM ${table} WHERE id = '${id}'`);
    expect(row).toEqual({ localRevision: 1, syncedRevision: 1, version: 7 });

    await db.query(`UPDATE ${table} SET version = 8, updatedAt = ${NOW} WHERE id = '${id}'`);
    [row] = await all(db, `SELECT localRevision, version FROM ${table} WHERE id = '${id}'`);
    expect(row).toEqual({ localRevision: 1, version: 8 });
  });

  it('cria sync_state, ligada ao workspace', async () => {
    const db = openDatabase();
    await seedUntil0006(db);
    await migrate(db);
    await db.query('PRAGMA foreign_keys = ON');
    await db.query("INSERT INTO sync_state (workspaceId) VALUES ('w1')");
    expect(await all(db, 'SELECT workspaceId, cursor, lastSyncedAt FROM sync_state')).toEqual([{ workspaceId: 'w1', cursor: 0, lastSyncedAt: null }]);
    await expect(db.query("INSERT INTO sync_state (workspaceId) VALUES ('nao-existe')")).rejects.toThrow(/FOREIGN KEY/);
    // Excluir um workspace apaga o estado da sincronização dele (w2: sem dados).
    await db.query(`INSERT INTO workspaces (id, name, createdAt, updatedAt) VALUES ('w2', 'B', ${NOW}, ${NOW})`);
    await db.query("INSERT INTO sync_state (workspaceId, cursor) VALUES ('w2', 5)");
    await db.query("DELETE FROM workspaces WHERE id = 'w2'");
    expect(await all(db, 'SELECT workspaceId FROM sync_state')).toEqual([{ workspaceId: 'w1' }]);
  });

  it('banco novo e banco migrado ficam com os mesmos gatilhos', async () => {
    const fresh = openDatabase('novo.sqlite');
    await migrate(fresh);
    const old = openDatabase('antigo.sqlite');
    await seedUntil0006(old);
    await migrate(old);
    const triggers = async (db) => all(db, "SELECT name, sql FROM sqlite_master WHERE type = 'trigger' ORDER BY name");
    const freshTriggers = await triggers(fresh);
    expect(freshTriggers.map((t) => t.name)).toEqual(['banks_alteracao_local', 'categories_alteracao_local', 'transactions_alteracao_local']);
    expect(await triggers(old)).toEqual(freshTriggers);
  });
});
