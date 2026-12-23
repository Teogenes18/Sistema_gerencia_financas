import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const driver = require('../../src/server/database/sqliteDriver');
const { Sequelize, DataTypes } = require('sequelize');

// O driver imita a interface do pacote sqlite3 (callbacks) por cima do better-sqlite3.
const call = (db, method, ...args) =>
  new Promise((resolve, reject) =>
    db[method](...args, function done(err, rows) {
      if (err) reject(err);
      else resolve({ rows, meta: this });
    })
  );
const openDb = (file, mode) => new Promise((resolve, reject) => {
  const db = new driver.Database(file, mode, (err) => (err ? reject(err) : resolve(db)));
});

const dirs = [];
const tempDir = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'financas-driver-'));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('interface do sqlite3', () => {
  it('run devolve lastID e changes; all e get devolvem linhas', async () => {
    const db = await openDb(':memory:');
    await call(db, 'run', 'CREATE TABLE t (id INTEGER PRIMARY KEY, nome TEXT, ativo INTEGER, quando INTEGER)');
    const { meta } = await call(db, 'run', 'INSERT INTO t (nome) VALUES (?)', ['a']);
    expect(meta).toMatchObject({ lastID: 1, changes: 1 });
    expect(meta.constructor.name).toBe('Statement');
    expect((await call(db, 'all', 'SELECT nome FROM t', [])).rows).toEqual([{ nome: 'a' }]);
    expect((await call(db, 'get', 'SELECT nome FROM t', [])).rows).toEqual({ nome: 'a' });
    db.close();
  });

  it('aceita parâmetros nomeados no formato do Sequelize ($1, $nome) e converte boolean, Date e undefined', async () => {
    const db = await openDb(':memory:');
    await call(db, 'run', 'CREATE TABLE t (nome TEXT, ativo INTEGER, quando INTEGER, extra TEXT)');
    const data = new Date('2026-01-02T03:04:05Z');
    await call(db, 'run', 'INSERT INTO t VALUES ($1, $2, $3, $4)', { $1: 'x', $2: true, $3: data, $4: undefined });
    await call(db, 'run', 'INSERT INTO t VALUES ($nome, $ativo, NULL, NULL)', { $nome: 'y', $ativo: false });
    expect((await call(db, 'all', 'SELECT * FROM t ORDER BY nome', [])).rows).toEqual([
      { nome: 'x', ativo: 1, quando: data.getTime(), extra: null },
      { nome: 'y', ativo: 0, quando: null, extra: null }
    ]);
    db.close();
  });

  it('run em comando que devolve linhas (PRAGMA) e all em comando que não devolve funcionam', async () => {
    const db = await openDb(':memory:');
    await expect(call(db, 'run', 'PRAGMA foreign_keys = ON')).resolves.toBeDefined();
    expect((await call(db, 'all', 'CREATE TABLE t (x)', [])).rows).toEqual([]);
    expect((await call(db, 'all', 'PRAGMA foreign_keys', [])).rows).toEqual([{ foreign_keys: 1 }]);
    db.close();
  });

  it('executa várias instruções num texto só', async () => {
    const db = await openDb(':memory:');
    await call(db, 'run', 'CREATE TABLE a (x); CREATE TABLE b (y); INSERT INTO a VALUES (1);');
    expect((await call(db, 'all', 'SELECT * FROM a', [])).rows).toEqual([{ x: 1 }]);
    db.close();
  });

  it('erros têm o formato do sqlite3 (código e "SQLITE_CONSTRAINT: ...")', async () => {
    const db = await openDb(':memory:');
    await call(db, 'run', 'CREATE TABLE t (x UNIQUE)');
    await call(db, 'run', 'INSERT INTO t VALUES (1)');
    const error = await call(db, 'run', 'INSERT INTO t VALUES (1)').catch((e) => e);
    expect(error.code).toBe('SQLITE_CONSTRAINT_UNIQUE');
    expect(error.message).toMatch(/^SQLITE_CONSTRAINT: UNIQUE constraint failed/);
    db.close();
  });

  it('respeita o modo somente leitura e o "não criar"', async () => {
    const file = path.join(tempDir(), 'x.sqlite');
    await expect(openDb(file, driver.OPEN_READWRITE)).rejects.toMatchObject({ code: 'SQLITE_CANTOPEN' });
    const db = await openDb(file, driver.OPEN_READWRITE | driver.OPEN_CREATE);
    await call(db, 'run', 'CREATE TABLE t (x)');
    db.close();
    const ro = await openDb(file, driver.OPEN_READONLY);
    await expect(call(ro, 'run', 'INSERT INTO t VALUES (1)')).rejects.toMatchObject({ code: 'SQLITE_READONLY' });
    ro.close();
  });
});

describe('Sequelize com o driver', () => {
  it('CRUD, transação desfeita e erro de chave estrangeira funcionam como antes', async () => {
    const sequelize = new Sequelize({ dialect: 'sqlite', dialectModule: driver, storage: path.join(tempDir(), 'db.sqlite'), logging: false });
    const Pai = sequelize.define('Pai', { nome: DataTypes.STRING, ativo: DataTypes.BOOLEAN });
    const Filho = sequelize.define('Filho', { nome: DataTypes.STRING });
    Filho.belongsTo(Pai, { foreignKey: { allowNull: false } });
    await sequelize.sync();

    const pai = await Pai.create({ nome: 'A', ativo: true });
    expect(await Pai.findByPk(pai.id, { raw: true })).toMatchObject({ nome: 'A', ativo: 1 });
    await expect(sequelize.transaction(async (t) => {
      await Filho.create({ nome: 'x', PaiId: pai.id }, { transaction: t });
      throw new Error('desfaz');
    })).rejects.toThrow('desfaz');
    expect(await Filho.count()).toBe(0);
    await expect(Filho.create({ nome: 'órfão', PaiId: 999 })).rejects.toMatchObject({ name: 'SequelizeForeignKeyConstraintError' });
    const [updated] = await Pai.update({ nome: 'B' }, { where: { id: pai.id } });
    expect(updated).toBe(1);
    await sequelize.close();
  });

  it('com senha (password), o arquivo fica criptografado e só abre com ela', async () => {
    const file = path.join(tempDir(), 'cifrado.sqlite');
    const key = 'a'.repeat(64);
    const sequelize = new Sequelize({ dialect: 'sqlite', dialectModule: driver, storage: file, password: key, logging: false });
    const Nota = sequelize.define('Nota', { texto: DataTypes.STRING });
    await sequelize.sync();
    await Nota.create({ texto: 'segredo financeiro' });
    await sequelize.close();

    const bytes = fs.readFileSync(file);
    expect(bytes.subarray(0, 15).toString()).not.toBe('SQLite format 3');
    expect(bytes.includes('segredo financeiro')).toBe(false);

    const outra = new Sequelize({ dialect: 'sqlite', dialectModule: driver, storage: file, password: 'b'.repeat(64), logging: false });
    await expect(outra.query('SELECT * FROM Nota')).rejects.toThrow(/file is not a database/);
    await outra.close();
    const certa = new Sequelize({ dialect: 'sqlite', dialectModule: driver, storage: file, password: key, logging: false });
    expect((await certa.query('SELECT texto FROM Nota'))[0]).toEqual([{ texto: 'segredo financeiro' }]);
    await certa.close();
  });
});
