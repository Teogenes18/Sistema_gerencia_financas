import { createRequire } from 'node:module';

// O armazenamento em memória fica no core (é também o banco da versão web).
const require = createRequire(import.meta.url);
export const { createMemoryStore } = require('../../src/core/store/memoryStore');
