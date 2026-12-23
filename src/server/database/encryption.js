const fs = require('fs');
const path = require('path');
const { BetterSqlite3 } = require('./sqliteDriver');
const { KEY_PATTERN, EncryptionKeyError } = require('./encryptionKey');

/**
 * Criptografia do arquivo do banco (SQLite3 Multiple Ciphers).
 *
 * Bancos criados a partir desta versão já nascem criptografados: o Sequelize
 * envia PRAGMA KEY ao abrir cada conexão (veja ./index.js). Este módulo cuida
 * dos bancos que já existiam sem criptografia e das cópias de segurança deles.
 */
const PLAIN_HEADER = Buffer.from('SQLite format 3\0', 'latin1');
const SAFETY_PREFIX = 'finance-antes-criptografia-';

function assertKey(key) {
  if (typeof key !== 'string' || !KEY_PATTERN.test(key)) throw new Error('Chave de criptografia inválida.');
}

/** O arquivo é um banco SQLite sem criptografia? (Arquivo vazio ou inexistente: não.) */
function isPlainDatabase(file) {
  if (!fs.existsSync(file) || fs.statSync(file).size < PLAIN_HEADER.length) return false;
  const fd = fs.openSync(file, 'r');
  try {
    const header = Buffer.alloc(PLAIN_HEADER.length);
    fs.readSync(fd, header, 0, header.length, 0);
    return header.equals(PLAIN_HEADER);
  } finally {
    fs.closeSync(fd);
  }
}

function open(file, key) {
  const db = new BetterSqlite3(file, { fileMustExist: true });
  if (key) db.pragma(`key='${key}'`);
  return db;
}

/** Quantidade de linhas de cada tabela (para conferir que nada se perdeu). */
function countRows(db) {
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all()
    .map((t) => t.name);
  return Object.fromEntries(tables.map((t) => [t, db.prepare(`SELECT COUNT(*) AS n FROM "${t.replace(/"/g, '""')}"`).get().n]));
}

/** Criptografa um arquivo sem criptografia, no lugar. Devolve as contagens de linhas. */
function rekeyPlainFile(file, key) {
  const db = open(file, null);
  try {
    const counts = countRows(db);
    // Leva para o arquivo principal o que estiver no -wal antes de criptografar.
    db.pragma('wal_checkpoint(TRUNCATE)');
    db.pragma(`rekey='${key}'`);
    return counts;
  } finally {
    db.close();
  }
}

/**
 * Confere que o banco abre com a chave. Um banco de outra instalação, ou com a
 * chave trocada, não abre.
 * @throws {EncryptionKeyError} KEY_MISMATCH
 */
function verifyKey(file, key) {
  assertKey(key);
  if (!fs.existsSync(file) || fs.statSync(file).size === 0 || isPlainDatabase(file)) return;
  let db;
  try {
    db = open(file, key);
    db.prepare('SELECT COUNT(*) FROM sqlite_master').get();
  } catch (error) {
    if (error && error.code === 'SQLITE_NOTADB') {
      throw new EncryptionKeyError(
        'KEY_MISMATCH',
        'Os dados estão protegidos por uma chave diferente da guardada neste computador.'
      );
    }
    throw error;
  } finally {
    if (db) db.close();
  }
}

/**
 * Criptografa um banco que ainda não é criptografado (bancos de versões anteriores).
 *
 * 1. Guarda uma cópia de segurança em backups/finance-antes-criptografia-*.sqlite.
 * 2. Criptografa o arquivo (PRAGMA rekey).
 * 3. Confere: abre com a chave, integrity_check e as mesmas contagens de linhas.
 * 4. Se algo falhar, devolve o arquivo original e lança o erro.
 * 5. Se der certo, criptografa também a cópia de segurança (e as demais cópias
 *    antigas da pasta de backups), para nenhum dado ficar exposto.
 *
 * @returns {{ encrypted: boolean, safetyCopy?: string, backupsEncrypted?: number }}
 */
function encryptDatabaseFile(file, key, { backupDir } = {}) {
  assertKey(key);
  if (!isPlainDatabase(file)) return { encrypted: false };

  // Leva o -wal para o arquivo principal antes da cópia, para ela ficar completa.
  const checkpoint = open(file, null);
  checkpoint.pragma('wal_checkpoint(TRUNCATE)');
  checkpoint.close();

  let safetyCopy = null;
  if (backupDir) {
    fs.mkdirSync(backupDir, { recursive: true });
    safetyCopy = path.join(backupDir, `${SAFETY_PREFIX}${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`);
    fs.copyFileSync(file, safetyCopy);
  }

  try {
    const before = rekeyPlainFile(file, key);
    const db = open(file, key);
    try {
      const integrity = db.pragma('integrity_check', { simple: true });
      if (integrity !== 'ok') throw new Error(`Verificação de integridade falhou após criptografar: ${integrity}`);
      const after = countRows(db);
      if (JSON.stringify(after) !== JSON.stringify(before)) {
        throw new Error('As contagens de registros mudaram ao criptografar.');
      }
    } finally {
      db.close();
    }
  } catch (error) {
    if (safetyCopy) {
      for (const suffix of ['-wal', '-shm']) fs.rmSync(file + suffix, { force: true });
      fs.copyFileSync(safetyCopy, file);
    }
    throw error;
  }

  const backupsEncrypted = backupDir ? encryptPlainBackups(backupDir, key) : 0;
  return { encrypted: true, safetyCopy, backupsEncrypted };
}

/** Criptografa as cópias de segurança antigas (sem criptografia) da pasta de backups. */
function encryptPlainBackups(backupDir, key) {
  assertKey(key);
  if (!fs.existsSync(backupDir)) return 0;
  let count = 0;
  for (const name of fs.readdirSync(backupDir)) {
    const file = path.join(backupDir, name);
    if (!name.endsWith('.sqlite') || !isPlainDatabase(file)) continue;
    rekeyPlainFile(file, key);
    count += 1;
  }
  return count;
}

module.exports = { PLAIN_HEADER, SAFETY_PREFIX, isPlainDatabase, verifyKey, encryptDatabaseFile, encryptPlainBackups, countRows };
