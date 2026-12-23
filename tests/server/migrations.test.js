import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { Sequelize } = require('sequelize');
const { runMigrations, MIGRATIONS_TABLE } = require('../../src/server/database/migrator');
const migrations = require('../../src/server/database/migrations');
// Os modelos ficam ligados ao banco em memória dos testes; aqui só lemos suas definições.
const models = require('../../src/server/models');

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
  const db = new Sequelize({ dialect: 'sqlite', storage: path.join(root, name), logging: false });
  open.push(db);
  return db;
}

const silentLogger = { warn: vi.fn(), info: vi.fn() };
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

    expect(result.applied).toEqual(['0001-esquema-inicial', '0002-categorias-padrao', '0003-valores-em-centavos']);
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
    expect(tx).toMatchObject({ description: 'Mercado', amountCents: 4590, categoryId: 3, bankId: 1 });
    const [[bank]] = await db.query('SELECT * FROM banks');
    expect(bank).toMatchObject({ name: 'Nubank', balanceCents: 10000 });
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
    const [[cat]] = await db.query('SELECT name FROM categories WHERE id = 3');
    expect(cat.name).toBe('Comida');
  });

  it('faz um backup válido, com os dados, antes de migrar', async () => {
    const db = openDatabase();
    await seedCurrentSchemaWithData(db);

    const { backupPath } = await migrate(db);

    expect(backupPath).toMatch(/backups[\\/]finance-antes-migracao-.*\.sqlite$/);
    const backup = new Sequelize({ dialect: 'sqlite', storage: backupPath, logging: false });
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

    await migrate(db);

    const [rows] = await db.query('SELECT amountCents FROM transactions ORDER BY id');
    expect(rows.map((r) => r.amountCents)).toEqual(CASES.map(([, cents]) => cents));
  });

  it('converte saldos negativos', async () => {
    const db = openDatabase();
    await oldSchemaWithAmounts(db, [], -86.92);

    await migrate(db);

    const [[bank]] = await db.query('SELECT balanceCents FROM banks');
    expect(bank.balanceCents).toBe(-8692);
  });

  it('a soma em centavos é exata, ao contrário da soma de reais em JavaScript', async () => {
    const amounts = Array(10).fill(0.1);
    // É assim que as telas somam hoje: o resultado não é 1.
    expect(amounts.reduce((total, value) => total + value, 0)).toBe(0.9999999999999999);

    const db = openDatabase();
    await oldSchemaWithAmounts(db, amounts, 0);
    await migrate(db);

    const [rows] = await db.query('SELECT amountCents FROM transactions');
    expect(rows.reduce((total, row) => total + row.amountCents, 0)).toBe(100);
  });

  it('remove as colunas antigas e grava centavos como INTEGER NOT NULL', async () => {
    const db = openDatabase();
    await migrate(db);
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
    await migrate(db);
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
