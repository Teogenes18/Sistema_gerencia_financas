import { describeStoreContract } from '../helpers/storeContract.js';
import { createMemoryStore } from '../helpers/memoryStore.js';

// O armazenamento em memória (que simula aparelhos nos testes de sincronização)
// precisa se comportar exatamente como o SQLite do desktop.
let current = createMemoryStore();
const store = new Proxy({}, { get: (_, key) => current[key] });

describeStoreContract('em memória (aparelhos simulados nos testes)', {
  store: () => store,
  setup: async () => {},
  reset: async () => {
    current = createMemoryStore();
  }
});
