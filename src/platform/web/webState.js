/**
 * Onde a versão web guarda o banco do navegador: o IndexedDB (que, ao contrário do
 * localStorage, guarda objetos com Map e Date e aguenta dados maiores).
 *
 * Cada conta da nuvem tem a sua chave. "Sair" apaga a chave quando não há nada
 * pendente de envio (para não deixar dados financeiros num computador compartilhado).
 */
const DB_NAME = 'gerenciador-financas';
const STORE = 'estado';

function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run(mode, action) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = action(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request && request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

/** Persistência no formato que o runtime da web espera. */
export const indexedDbState = {
  load: (key) => run('readonly', (store) => store.get(key)).then((value) => value || null),
  save: (key, value) => run('readwrite', (store) => store.put(value, key)),
  remove: (key) => run('readwrite', (store) => store.delete(key)),
  /** Apaga as chaves que começam com `prefix` (as cópias de segurança de uma conta). */
  removePrefix: (prefix) => run('readwrite', (store) => store.delete(IDBKeyRange.bound(prefix, `${prefix}\uffff`)))
};

/** Persistência só em memória (testes e navegadores sem IndexedDB). */
export function memoryState() {
  const values = new Map();
  return {
    values,
    load: async (key) => (values.has(key) ? structuredClone(values.get(key)) : null),
    save: async (key, value) => {
      values.set(key, structuredClone(value));
    },
    remove: async (key) => {
      values.delete(key);
    },
    removePrefix: async (prefix) => {
      for (const key of [...values.keys()]) if (key.startsWith(prefix)) values.delete(key);
    }
  };
}
