import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    // Cada arquivo de teste roda em um processo próprio, com seu próprio banco em memória.
    pool: 'forks',
    // Os testes da nuvem e da sincronização sobem um PostgreSQL embutido (PGlite) por arquivo.
    // Com todos os arquivos rodando em paralelo, isso pode passar dos 10 s padrão; acima do
    // limite, o Vitest pula os testes do arquivo em vez de rodá-los.
    hookTimeout: 60000,
    testTimeout: 60000,
    env: {
      FINANCE_DB_STORAGE: ':memory:'
    }
  }
});
