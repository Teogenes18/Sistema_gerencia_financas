/**
 * Driver SQLite com criptografia para o Sequelize.
 *
 * O Sequelize fala com o SQLite pela interface do pacote `sqlite3` (assíncrona,
 * com callbacks). A criptografia vem do `better-sqlite3-multiple-ciphers`, que
 * tem interface síncrona e binários prontos para Windows, macOS e Linux, no
 * formato N-API (o mesmo binário serve para o Node dos testes e para o Electron).
 *
 * Este módulo imita a parte da interface do `sqlite3` que o Sequelize usa
 * (new Database, run, all, serialize, close e as constantes OPEN_*), por cima
 * do better-sqlite3. É passado ao Sequelize em `dialectModule`.
 *
 * Diferenças tratadas aqui:
 * - Parâmetros nomeados: o Sequelize manda { $1: valor }; o better-sqlite3 quer { 1: valor }.
 * - Tipos: o better-sqlite3 não aceita boolean, Date nem undefined (o sqlite3 aceitava).
 * - run() em comando que devolve linhas (ex.: PRAGMA) e all() em comando que não devolve.
 * - Várias instruções num texto só (sem parâmetros) vão para exec().
 * - Erros ganham o formato do sqlite3 ("SQLITE_CONSTRAINT: ..."), com o código detalhado.
 */
const BetterSqlite3 = require('better-sqlite3-multiple-ciphers');

const OPEN_READONLY = 0x00000001;
const OPEN_READWRITE = 0x00000002;
const OPEN_CREATE = 0x00000004;

function toBindValue(value) {
  if (value === undefined) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value instanceof Date) return value.getTime(); // como o sqlite3 fazia
  return value;
}

function toBindParameters(params) {
  if (params === undefined || params === null) return [];
  if (Array.isArray(params)) return params.map(toBindValue);
  if (typeof params === 'object') {
    const named = {};
    for (const [key, value] of Object.entries(params)) named[key.replace(/^[$:@]/, '')] = toBindValue(value);
    return named;
  }
  return [toBindValue(params)];
}

const hasParameters = (bind) => (Array.isArray(bind) ? bind.length > 0 : Object.keys(bind).length > 0);
const bindArgs = (bind) => (Array.isArray(bind) ? bind : [bind]);

function formatError(error) {
  if (!error || typeof error.code !== 'string' || !error.code.startsWith('SQLITE_')) return error;
  const primary = error.code.split('_').slice(0, 2).join('_');
  if (!error.message.startsWith(primary)) error.message = `${primary}: ${error.message}`;
  return error;
}

/** Resultado de run(): o Sequelize lê lastID e changes (e confere o nome "Statement"). */
class Statement {
  constructor(info) {
    this.lastID = info && info.lastInsertRowid !== undefined ? Number(info.lastInsertRowid) : 0;
    this.changes = info && info.changes !== undefined ? info.changes : 0;
  }
}

class Database {
  constructor(filename, mode, callback) {
    if (typeof mode === 'function') {
      callback = mode;
      mode = OPEN_READWRITE | OPEN_CREATE;
    }
    this.filename = filename;
    try {
      this.db = new BetterSqlite3(filename, {
        readonly: (mode & OPEN_READONLY) !== 0 && (mode & OPEN_READWRITE) === 0,
        fileMustExist: (mode & OPEN_CREATE) === 0
      });
      if (callback) process.nextTick(() => callback.call(this, null));
    } catch (error) {
      if (!callback) throw formatError(error);
      process.nextTick(() => callback.call(this, formatError(error)));
    }
  }

  /** Executa um comando; o callback recebe (erro) com this = { lastID, changes }. */
  run(sql, params, callback) {
    if (typeof params === 'function') {
      callback = params;
      params = undefined;
    }
    let result;
    try {
      result = new Statement(this._execute(sql, params, 'run'));
    } catch (error) {
      if (callback) callback.call(new Statement(), formatError(error));
      return this;
    }
    if (callback) callback.call(result, null);
    return this;
  }

  /** Executa uma consulta; o callback recebe (erro, linhas). */
  all(sql, params, callback) {
    if (typeof params === 'function') {
      callback = params;
      params = undefined;
    }
    let rows;
    try {
      rows = this._execute(sql, params, 'all');
    } catch (error) {
      if (callback) callback.call(new Statement(), formatError(error), []);
      return this;
    }
    if (callback) callback.call(new Statement(), null, rows);
    return this;
  }

  /** Primeira linha de uma consulta; o callback recebe (erro, linha). */
  get(sql, params, callback) {
    if (typeof params === 'function') {
      callback = params;
      params = undefined;
    }
    return this.all(sql, params, (error, rows) => callback && callback(error, error ? undefined : rows[0]));
  }

  /** Várias instruções, sem parâmetros. */
  exec(sql, callback) {
    try {
      this.db.exec(sql);
    } catch (error) {
      if (callback) callback(formatError(error));
      return this;
    }
    if (callback) callback(null);
    return this;
  }

  _execute(sql, params, mode) {
    const bind = toBindParameters(params);
    let statement;
    try {
      statement = this.db.prepare(sql);
    } catch (error) {
      // Texto com várias instruções (ex.: em migrações), sem parâmetros.
      if (/more than one statement/i.test(error.message) && !hasParameters(bind)) {
        this.db.exec(sql);
        return mode === 'all' ? [] : { changes: 0 };
      }
      throw error;
    }
    if (statement.reader) {
      const rows = statement.all(...bindArgs(bind));
      return mode === 'all' ? rows : { changes: 0 };
    }
    const info = statement.run(...bindArgs(bind));
    return mode === 'all' ? [] : info;
  }

  /** O better-sqlite3 já executa em ordem (é síncrono). */
  serialize(callback) {
    if (callback) callback();
    return this;
  }

  close(callback) {
    try {
      if (this.db.open) this.db.close();
      if (callback) process.nextTick(() => callback(null));
    } catch (error) {
      if (!callback) throw formatError(error);
      process.nextTick(() => callback(formatError(error)));
    }
  }
}

module.exports = {
  Database,
  OPEN_READONLY,
  OPEN_READWRITE,
  OPEN_CREATE,
  // Para quem precisar do better-sqlite3 diretamente (ex.: trocar a chave do banco).
  BetterSqlite3
};
