import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
// O mesmo driver do app, com a interface do pacote sqlite3.
const sqlite3 = require('../../src/server/database/sqliteDriver');
const {
  getDataDirectory,
  prepareDatabaseFile,
  DATABASE_FILE_NAME
} = require('../../src/server/database/location');

let root;
let dataDir;
let legacyPath;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'financas-teste-'));
  dataDir = path.join(root, 'AppData', 'gerencia-financas', 'data');
  legacyPath = path.join(root, 'projeto', DATABASE_FILE_NAME);
  fs.mkdirSync(path.dirname(legacyPath), { recursive: true });
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

// Pequenos utilitários para usar o sqlite3 com async/await.
const open = (file) =>
  new Promise((resolve, reject) => {
    const db = new sqlite3.Database(file, (err) => (err ? reject(err) : resolve(db)));
  });
const run = (db, sql) => new Promise((resolve, reject) => db.run(sql, (err) => (err ? reject(err) : resolve())));
const all = (db, sql) => new Promise((resolve, reject) => db.all(sql, (err, rows) => (err ? reject(err) : resolve(rows))));
const close = (db) => new Promise((resolve, reject) => db.close((err) => (err ? reject(err) : resolve())));

describe('getDataDirectory', () => {
  it('usa uma pasta de nome fixo dentro da pasta de dados do sistema', () => {
    expect(getDataDirectory(path.join('C:', 'Users', 'ana', 'AppData', 'Roaming'))).toBe(
      path.join('C:', 'Users', 'ana', 'AppData', 'Roaming', 'gerencia-financas', 'data')
    );
  });
});

describe('prepareDatabaseFile', () => {
  it('cria a pasta de dados e aponta o banco para ela na primeira execução', () => {
    const result = prepareDatabaseFile({ dataDir, legacyPath });

    expect(result).toEqual({ path: path.join(dataDir, DATABASE_FILE_NAME), migratedFrom: null });
    expect(fs.existsSync(dataDir)).toBe(true);
    // O arquivo em si é criado pelo SQLite ao abrir a conexão, não aqui.
    expect(fs.existsSync(result.path)).toBe(false);
  });

  it('copia o banco antigo para o novo local e mantém o original', () => {
    fs.writeFileSync(legacyPath, 'conteudo-do-banco-antigo');

    const result = prepareDatabaseFile({ dataDir, legacyPath });

    expect(result.migratedFrom).toBe(legacyPath);
    expect(fs.readFileSync(result.path, 'utf8')).toBe('conteudo-do-banco-antigo');
    expect(fs.readFileSync(legacyPath, 'utf8')).toBe('conteudo-do-banco-antigo');
  });

  it('copia também o arquivo -wal, que pode conter dados ainda não gravados', () => {
    fs.writeFileSync(legacyPath, 'principal');
    fs.writeFileSync(legacyPath + '-wal', 'journal');

    const result = prepareDatabaseFile({ dataDir, legacyPath });

    expect(fs.readFileSync(result.path + '-wal', 'utf8')).toBe('journal');
  });

  it('nunca sobrescreve um banco que já existe no novo local', () => {
    fs.mkdirSync(dataDir, { recursive: true });
    const target = path.join(dataDir, DATABASE_FILE_NAME);
    fs.writeFileSync(target, 'dados-novos');
    fs.writeFileSync(legacyPath, 'dados-antigos');

    const result = prepareDatabaseFile({ dataDir, legacyPath });

    expect(result.migratedFrom).toBeNull();
    expect(fs.readFileSync(target, 'utf8')).toBe('dados-novos');
  });

  it('refaz a cópia se uma migração anterior foi interrompida', () => {
    fs.mkdirSync(dataDir, { recursive: true });
    const target = path.join(dataDir, DATABASE_FILE_NAME);
    fs.writeFileSync(target + '.migrando', 'pedaco-incompleto');
    fs.writeFileSync(legacyPath, 'banco-completo');

    const result = prepareDatabaseFile({ dataDir, legacyPath });

    expect(result.migratedFrom).toBe(legacyPath);
    expect(fs.readFileSync(target, 'utf8')).toBe('banco-completo');
    expect(fs.existsSync(target + '.migrando')).toBe(false);
  });

  it('funciona sem caminho antigo (aplicativo instalado)', () => {
    const result = prepareDatabaseFile({ dataDir, legacyPath: null });
    expect(result.migratedFrom).toBeNull();
  });

  it('preserva os dados de um banco SQLite real em modo WAL, mesmo sem checkpoint', async () => {
    // Simula o app antigo fechado à força: os registros ainda estão só no arquivo -wal.
    const legacy = await open(legacyPath);
    await run(legacy, 'PRAGMA journal_mode = WAL');
    await run(legacy, 'CREATE TABLE transactions (id INTEGER PRIMARY KEY, description TEXT)');
    await run(legacy, "INSERT INTO transactions (description) VALUES ('Salário'), ('Mercado')");
    expect(fs.statSync(legacyPath + '-wal').size).toBeGreaterThan(0);

    const result = prepareDatabaseFile({ dataDir, legacyPath });
    await close(legacy);

    const migrated = await open(result.path);
    const rows = await all(migrated, 'SELECT description FROM transactions ORDER BY id');
    await close(migrated);

    expect(rows.map((r) => r.description)).toEqual(['Salário', 'Mercado']);
  });
});
