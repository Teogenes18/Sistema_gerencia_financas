import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Sequelize } = require('sequelize');
const driver = require('../../src/server/database/sqliteDriver');
const { loadOrCreateKey, keyFilePath } = require('../../src/server/database/encryptionKey');
const { isPlainDatabase, verifyKey, encryptDatabaseFile, encryptPlainBackups } = require('../../src/server/database/encryption');
const { runMigrations } = require('../../src/server/database/migrator');
const migrations = require('../../src/server/database/migrations');

const dirs = [];
const tempDir = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'financas-cripto-'));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

// Cofre de mentira: "protege" invertendo os bytes e marcando o começo.
const fakeVault = (available = true) => ({
  isEncryptionAvailable: () => available,
  encryptString: (text) => Buffer.concat([Buffer.from('COFRE:'), Buffer.from(text).reverse()]),
  decryptString: (buffer) => {
    if (!buffer.subarray(0, 6).equals(Buffer.from('COFRE:'))) throw new Error('não é deste cofre');
    return Buffer.from(buffer.subarray(6)).reverse().toString();
  }
});

const KEY = '1'.repeat(64);
const OTHER_KEY = '2'.repeat(64);
const silent = { warn: () => {}, info: () => {} };

/** Banco sem criptografia, como as versões anteriores criavam, com dados. */
async function plainDatabaseWithData(file) {
  const db = new Sequelize({ dialect: 'sqlite', dialectModule: driver, storage: file, logging: false });
  await runMigrations(db, { migrations, logger: silent });
  await db.query("INSERT INTO workspaces (id, name, createdAt, updatedAt) VALUES ('w1', 'Ana', '2026-01-01', '2026-01-01')");
  await db.query(
    "INSERT INTO banks (id, workspaceId, name, balanceCents, isActive, createdAt, updatedAt) VALUES ('b1', 'w1', 'Banco Secreto', 123456, 1, '2026-01-01', '2026-01-01')"
  );
  await db.close();
}

const readable = (file, text) => fs.readFileSync(file).includes(text);

describe('chave de criptografia', () => {
  it('cria uma chave aleatória de 256 bits, guardada protegida (não em texto)', () => {
    const dataDir = tempDir();
    const { key, created } = loadOrCreateKey({ dataDir, protector: fakeVault() });
    expect(created).toBe(true);
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    const saved = fs.readFileSync(keyFilePath(dataDir));
    expect(saved.includes(key)).toBe(false);
    expect(fs.readdirSync(dataDir)).toEqual(['chave.bin']);
  });

  it('nas próximas aberturas, usa a mesma chave', () => {
    const dataDir = tempDir();
    const first = loadOrCreateKey({ dataDir, protector: fakeVault() });
    expect(loadOrCreateKey({ dataDir, protector: fakeVault() })).toEqual({ key: first.key, created: false });
  });

  it('cada instalação tem uma chave diferente', () => {
    expect(loadOrCreateKey({ dataDir: tempDir(), protector: fakeVault() }).key).not.toBe(
      loadOrCreateKey({ dataDir: tempDir(), protector: fakeVault() }).key
    );
  });

  it('recusa abrir se a chave não puder ser lida (outra conta do Windows, arquivo corrompido)', () => {
    const dataDir = tempDir();
    fs.writeFileSync(keyFilePath(dataDir), 'lixo');
    expect(() => loadOrCreateKey({ dataDir, protector: fakeVault() })).toThrow(expect.objectContaining({ code: 'KEY_UNREADABLE' }));
    // E não troca a chave: o arquivo continua como estava.
    expect(fs.readFileSync(keyFilePath(dataDir), 'utf8')).toBe('lixo');
  });

  it('recusa se o cofre do sistema não estiver disponível', () => {
    expect(() => loadOrCreateKey({ dataDir: tempDir(), protector: fakeVault(false) })).toThrow(
      expect.objectContaining({ code: 'KEY_PROTECTION_UNAVAILABLE' })
    );
  });
});

describe('criptografar um banco antigo', () => {
  it('criptografa no lugar, mantém os dados e guarda uma cópia de segurança (criptografada)', async () => {
    const dir = tempDir();
    const file = path.join(dir, 'finance.sqlite');
    const backupDir = path.join(dir, 'backups');
    await plainDatabaseWithData(file);
    expect(isPlainDatabase(file)).toBe(true);
    expect(readable(file, 'Banco Secreto')).toBe(true);

    const result = encryptDatabaseFile(file, KEY, { backupDir });
    expect(result).toMatchObject({ encrypted: true, backupsEncrypted: 1 });
    expect(isPlainDatabase(file)).toBe(false);
    expect(readable(file, 'Banco Secreto')).toBe(false);
    expect(isPlainDatabase(result.safetyCopy)).toBe(false);
    expect(readable(result.safetyCopy, 'Banco Secreto')).toBe(false);

    const db = new Sequelize({ dialect: 'sqlite', dialectModule: driver, storage: file, password: KEY, logging: false });
    expect((await db.query('SELECT name, balanceCents FROM banks'))[0]).toEqual([{ name: 'Banco Secreto', balanceCents: 123456 }]);
    // As migrações já aplicadas continuam registradas: nada é reaplicado.
    expect((await runMigrations(db, { migrations, logger: silent })).applied).toEqual([]);
    await db.close();
  });

  it('banco já criptografado ou inexistente: não faz nada', async () => {
    const dir = tempDir();
    const file = path.join(dir, 'finance.sqlite');
    expect(encryptDatabaseFile(file, KEY, { backupDir: path.join(dir, 'b') })).toEqual({ encrypted: false });
    await plainDatabaseWithData(file);
    encryptDatabaseFile(file, KEY, { backupDir: path.join(dir, 'b') });
    expect(encryptDatabaseFile(file, KEY, { backupDir: path.join(dir, 'b') })).toEqual({ encrypted: false });
    expect(fs.readdirSync(path.join(dir, 'b'))).toHaveLength(1);
  });

  it('banco que ficou com -wal (o app fechou de repente): nada se perde, nem na cópia de segurança', async () => {
    const dir = tempDir();
    const original = path.join(dir, 'original.sqlite');
    await plainDatabaseWithData(original);
    // Grava com o -wal ativo e, com a conexão ainda aberta, copia os arquivos: é o estado
    // que fica no disco quando o app fecha de repente.
    const db = new driver.BetterSqlite3(original);
    db.pragma('journal_mode = WAL');
    db.pragma('wal_autocheckpoint = 0');
    db.prepare("UPDATE banks SET name = 'Nome so no WAL'").run();
    const file = path.join(dir, 'finance.sqlite');
    fs.copyFileSync(original, file);
    fs.copyFileSync(`${original}-wal`, `${file}-wal`);
    db.close();
    expect(readable(file, 'Nome so no WAL')).toBe(false); // a mudança está só no -wal
    expect(readable(`${file}-wal`, 'Nome so no WAL')).toBe(true);

    const result = encryptDatabaseFile(file, KEY, { backupDir: path.join(dir, 'backups') });
    for (const f of [file, `${file}-wal`, result.safetyCopy].filter((f) => fs.existsSync(f))) {
      expect(readable(f, 'Nome so no WAL')).toBe(false);
    }
    for (const f of [file, result.safetyCopy]) {
      const check = new driver.BetterSqlite3(f);
      check.pragma(`key='${KEY}'`);
      expect(check.prepare('SELECT name FROM banks').get()).toEqual({ name: 'Nome so no WAL' });
      check.close();
    }
  });

  it('se a conferência falhar, devolve o arquivo original intacto', async () => {
    const dir = tempDir();
    const file = path.join(dir, 'finance.sqlite');
    await plainDatabaseWithData(file);
    const original = fs.readFileSync(file);
    const encryption = require('../../src/server/database/encryption');
    // Simula a falha trocando o integrity_check por uma resposta ruim só durante a chamada.
    const realPragma = driver.BetterSqlite3.prototype.pragma;
    driver.BetterSqlite3.prototype.pragma = function (source, options) {
      if (/^integrity_check/.test(source)) return 'falha simulada';
      return realPragma.call(this, source, options);
    };
    try {
      expect(() => encryption.encryptDatabaseFile(file, KEY, { backupDir: path.join(dir, 'backups') })).toThrow(/integridade/);
    } finally {
      driver.BetterSqlite3.prototype.pragma = realPragma;
    }
    expect(isPlainDatabase(file)).toBe(true);
    expect(fs.readFileSync(file).equals(original)).toBe(true);
  });
});

describe('conferir a chave', () => {
  it('aceita a chave certa e recusa outra (dados de outra instalação)', async () => {
    const dir = tempDir();
    const file = path.join(dir, 'finance.sqlite');
    await plainDatabaseWithData(file);
    encryptDatabaseFile(file, KEY, {});
    expect(() => verifyKey(file, KEY)).not.toThrow();
    expect(() => verifyKey(file, OTHER_KEY)).toThrow(expect.objectContaining({ code: 'KEY_MISMATCH' }));
  });
});

describe('cópias de segurança', () => {
  it('criptografa as cópias antigas sem criptografia e deixa as já criptografadas como estão', async () => {
    const dir = tempDir();
    const backupDir = path.join(dir, 'backups');
    fs.mkdirSync(backupDir);
    await plainDatabaseWithData(path.join(backupDir, 'finance-antes-migracao-1.sqlite'));
    await plainDatabaseWithData(path.join(backupDir, 'finance-antes-migracao-2.sqlite'));
    fs.writeFileSync(path.join(backupDir, 'leia-me.txt'), 'não é banco');

    expect(encryptPlainBackups(backupDir, KEY)).toBe(2);
    expect(encryptPlainBackups(backupDir, KEY)).toBe(0);
    for (const n of ['finance-antes-migracao-1.sqlite', 'finance-antes-migracao-2.sqlite']) {
      expect(readable(path.join(backupDir, n), 'Banco Secreto')).toBe(false);
    }
    expect(fs.readFileSync(path.join(backupDir, 'leia-me.txt'), 'utf8')).toBe('não é banco');
  });

  it('as cópias feitas pelo app (VACUUM INTO) num banco criptografado saem criptografadas', async () => {
    const dir = tempDir();
    const file = path.join(dir, 'finance.sqlite');
    await plainDatabaseWithData(file);
    encryptDatabaseFile(file, KEY, {});
    const db = new Sequelize({ dialect: 'sqlite', dialectModule: driver, storage: file, password: KEY, logging: false });
    const { backupDatabase } = require('../../src/server/database/migrator');
    const copy = await backupDatabase(db, path.join(dir, 'backups'), 5, 'finance-antes-restaurar-');
    await db.close();
    expect(isPlainDatabase(copy)).toBe(false);
    expect(readable(copy, 'Banco Secreto')).toBe(false);
    expect(() => verifyKey(copy, KEY)).not.toThrow();
  });
});
