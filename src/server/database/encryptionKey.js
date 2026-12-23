const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

/**
 * Chave de criptografia do banco de dados.
 *
 * O app gera uma chave aleatória (256 bits) na primeira vez e a guarda em
 * data/chave.bin, protegida pelo cofre do sistema operacional (no Windows, a
 * proteção da conta do usuário do Windows). A chave nunca é gravada em texto
 * puro nem sai do processo principal.
 *
 * Quem protege a chave (`protector`) é passado por quem chama: no app, o
 * safeStorage do Electron; nos testes, um cofre de mentira.
 *   protector = { isEncryptionAvailable(): boolean, encryptString(text): Buffer, decryptString(buffer): string }
 */
const KEY_FILE_NAME = 'chave.bin';
const KEY_PATTERN = /^[0-9a-f]{64}$/;

class EncryptionKeyError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'EncryptionKeyError';
    this.code = code;
  }
}

const keyFilePath = (dataDir) => path.join(dataDir, KEY_FILE_NAME);

/**
 * Lê a chave existente ou cria uma nova.
 * @returns {{ key: string, created: boolean }}
 * @throws {EncryptionKeyError} KEY_PROTECTION_UNAVAILABLE ou KEY_UNREADABLE
 */
function loadOrCreateKey({ dataDir, protector }) {
  if (!protector || !protector.isEncryptionAvailable()) {
    throw new EncryptionKeyError(
      'KEY_PROTECTION_UNAVAILABLE',
      'O cofre do sistema operacional não está disponível para proteger a chave dos dados.'
    );
  }

  const file = keyFilePath(dataDir);
  if (fs.existsSync(file)) {
    let key;
    try {
      key = protector.decryptString(fs.readFileSync(file));
    } catch {
      key = null;
    }
    if (!key || !KEY_PATTERN.test(key)) {
      throw new EncryptionKeyError(
        'KEY_UNREADABLE',
        'Não foi possível ler a chave que protege os dados. Isso acontece quando a conta do Windows foi recriada ' +
          'ou os arquivos vieram de outro computador.'
      );
    }
    return { key, created: false };
  }

  const key = crypto.randomBytes(32).toString('hex');
  fs.mkdirSync(dataDir, { recursive: true });
  // Grava num temporário e renomeia: uma chave pela metade tornaria os dados ilegíveis.
  const temp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(temp, protector.encryptString(key));
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
  return { key, created: true };
}

module.exports = { KEY_FILE_NAME, KEY_PATTERN, EncryptionKeyError, keyFilePath, loadOrCreateKey };
