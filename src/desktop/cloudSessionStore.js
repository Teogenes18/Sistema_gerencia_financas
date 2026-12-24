const fs = require('fs');
const path = require('path');

const USER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Guarda o login da nuvem (os tokens do Supabase) de cada conta deste computador,
 * criptografado pelo cofre do sistema (safeStorage, o mesmo que protege a chave do
 * banco), em <pasta>/<id da conta>.bin. As telas nunca veem esses tokens.
 *
 * @param {object} options
 * @param {string} options.dir pasta (data/nuvem)
 * @param {{ encryptString(text): Buffer, decryptString(buffer): string, isEncryptionAvailable(): boolean }} options.protector
 */
function createCloudSessionStore({ dir, protector, logger = console }) {
  const fileOf = (userId) => {
    if (!USER_ID.test(String(userId))) throw new Error('Conta local inválida.');
    return path.join(dir, `${userId}.bin`);
  };

  function read(userId) {
    try {
      return JSON.parse(protector.decryptString(fs.readFileSync(fileOf(userId))));
    } catch (error) {
      if (error.code !== 'ENOENT') logger.warn('Login da nuvem ilegível; será preciso entrar de novo.', error.message);
      return {};
    }
  }

  /** Grava sem deixar arquivo pela metade (temporário + renomear). */
  function write(userId, data) {
    const file = fileOf(userId);
    if (!Object.keys(data).length) {
      fs.rmSync(file, { force: true });
      return;
    }
    if (!protector.isEncryptionAvailable()) throw new Error('O cofre do sistema não está disponível para guardar o login da nuvem.');
    fs.mkdirSync(dir, { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    try {
      fs.writeFileSync(temp, protector.encryptString(JSON.stringify(data)));
      fs.renameSync(temp, file);
    } finally {
      fs.rmSync(temp, { force: true });
    }
  }

  return {
    /** Armazenamento no formato que o cliente do Supabase espera (auth.storage). */
    storageFor(userId) {
      return {
        getItem: (key) => (key in read(userId) ? read(userId)[key] : null),
        setItem: (key, value) => write(userId, { ...read(userId), [key]: value }),
        removeItem: (key) => {
          const data = read(userId);
          delete data[key];
          write(userId, data);
        }
      };
    },
    /** Há um login da nuvem guardado para esta conta? */
    has: (userId) => fs.existsSync(fileOf(userId)),
    /** Esquece o login da nuvem desta conta. */
    clear: (userId) => fs.rmSync(fileOf(userId), { force: true })
  };
}

module.exports = { createCloudSessionStore };
