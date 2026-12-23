import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    // Cada arquivo de teste roda em um processo próprio, com seu próprio banco em memória.
    pool: 'forks',
    env: {
      FINANCE_DB_STORAGE: ':memory:'
    }
  }
});
