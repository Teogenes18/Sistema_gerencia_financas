const fs = require('fs');
const path = require('path');

const DATABASE_FILE_NAME = 'finance.sqlite';

// Nome fixo da pasta de dados. Não depende do nome do produto (productName),
// para que renomear o aplicativo no instalador não "perca" os dados do usuário.
const DATA_DIR_NAME = 'gerencia-financas';

// Arquivo de journal do modo WAL. Pode conter dados ainda não gravados no arquivo
// principal, por isso é copiado junto. O arquivo -shm é recriado pelo SQLite.
const WAL_SUFFIX = '-wal';
const TEMP_SUFFIX = '.migrando';

/**
 * Pasta onde o banco do usuário deve ficar, a partir da pasta de dados de
 * aplicativos do sistema (no Windows, %APPDATA%).
 */
function getDataDirectory(appDataDir) {
  return path.join(appDataDir, DATA_DIR_NAME, 'data');
}

function copyLegacyDatabase(legacyPath, targetPath) {
  const tempPath = targetPath + TEMP_SUFFIX;
  const legacyWal = legacyPath + WAL_SUFFIX;
  const hasWal = fs.existsSync(legacyWal);

  // Copia para arquivos temporários; uma cópia interrompida é refeita na próxima execução.
  fs.copyFileSync(legacyPath, tempPath);
  if (hasWal) fs.copyFileSync(legacyWal, tempPath + WAL_SUFFIX);

  if (fs.statSync(tempPath).size !== fs.statSync(legacyPath).size) {
    throw new Error('A cópia do banco de dados antigo ficou incompleta.');
  }

  // O WAL é posicionado antes do arquivo principal: o banco só "aparece" no
  // destino depois que tudo de que ele precisa já está lá.
  if (hasWal) fs.renameSync(tempPath + WAL_SUFFIX, targetPath + WAL_SUFFIX);
  fs.renameSync(tempPath, targetPath);
}

/**
 * Garante que a pasta de dados existe e devolve o caminho do banco.
 *
 * Se ainda não houver banco no novo local e existir um banco no local antigo
 * (raiz do projeto), ele é copiado. O arquivo antigo nunca é apagado nem
 * alterado, e um banco já existente no novo local nunca é sobrescrito.
 *
 * @returns {{ path: string, migratedFrom: string | null }}
 */
function prepareDatabaseFile({ dataDir, legacyPath }) {
  fs.mkdirSync(dataDir, { recursive: true });
  const targetPath = path.join(dataDir, DATABASE_FILE_NAME);

  if (fs.existsSync(targetPath)) {
    return { path: targetPath, migratedFrom: null };
  }

  if (legacyPath && fs.existsSync(legacyPath)) {
    copyLegacyDatabase(legacyPath, targetPath);
    return { path: targetPath, migratedFrom: legacyPath };
  }

  return { path: targetPath, migratedFrom: null };
}

module.exports = {
  DATABASE_FILE_NAME,
  DATA_DIR_NAME,
  getDataDirectory,
  prepareDatabaseFile
};
