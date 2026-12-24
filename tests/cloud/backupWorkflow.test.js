import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * O workflow do backup diário da nuvem (.github/workflows/backup-nuvem.yml) só roda
 * no GitHub, com os segredos do repositório. Este teste confere, no próprio arquivo,
 * as proteções que não podem se perder numa edição.
 */
const root = path.resolve(__dirname, '../..');
const workflow = fs.readFileSync(path.join(root, '.github/workflows/backup-nuvem.yml'), 'utf8');
const commands = workflow
  .split('\n')
  .filter((line) => !line.trim().startsWith('#'))
  .join('\n');

describe('backup diário da nuvem (GitHub Actions)', () => {
  it('roda todo dia e também sob demanda', () => {
    expect(workflow).toMatch(/schedule:\s*\n\s*- cron: '\d+ \d+ \* \* \*'/);
    expect(workflow).toMatch(/workflow_dispatch:/);
  });

  it('só roda no repositório do projeto, com permissão só de leitura', () => {
    expect(workflow).toMatch(/if: github\.repository == 'Teogenes18\/Sistema_gerencia_financas'/);
    expect(workflow).toMatch(/permissions:\s*\n\s*contents: read/);
  });

  it('lê o endereço do banco e a senha só dos segredos, sem nunca imprimi-los', () => {
    expect(workflow).toMatch(/SUPABASE_DB_URL: \$\{\{ secrets\.SUPABASE_DB_URL \}\}/);
    expect(workflow).toMatch(/BACKUP_PASSPHRASE: \$\{\{ secrets\.BACKUP_PASSPHRASE \}\}/);
    expect(commands).not.toMatch(/echo[^\n]*\$(SUPABASE_DB_URL|BACKUP_PASSPHRASE|\{SUPABASE_DB_URL\}|\{BACKUP_PASSPHRASE\})/);
    expect(commands).not.toMatch(/set -x|set -o xtrace/);
    // A senha vai para o gpg por um descritor de arquivo, não pela linha de comando (que aparece nos processos).
    expect(commands).toMatch(/--passphrase-fd 3 [\s\S]*3<<< "\$BACKUP_PASSPHRASE"/);
    expect(commands).not.toMatch(/--passphrase "/);
  });

  it('nenhum endereço de banco com senha ou chave secreta no repositório', () => {
    expect(workflow).not.toMatch(/postgres(ql)?:\/\/[^\s'"]*:[^\s'"@]+@/);
    expect(workflow).not.toMatch(/sb_secret_/);
  });

  it('criptografa com AES-256 e não deixa cópia sem criptografia', () => {
    expect(commands).toMatch(/--symmetric --cipher-algo AES256/);
    expect(commands).toMatch(/umask 077/);
    expect(commands).toMatch(/shred -u app\.dump contas\.dump backup\.tar/);
    expect(commands).toMatch(/path: financas-nuvem-\*\.tar\.gpg/);
  });

  it('confere os segredos antes (e exige uma senha longa)', () => {
    expect(commands).toMatch(/-lt 20/);
  });

  it('tira espaços e quebras de linha do endereço colado no segredo', () => {
    expect(commands).toMatch(/DB_URL="\$\(printf '%s' "\$SUPABASE_DB_URL" \| tr -d '\[:space:\]'\)"/);
    expect(commands.match(/"\$PG_DUMP" "\$DB_URL"/g)).toHaveLength(2);
    expect(commands).not.toMatch(/"\$PG_DUMP" "\$SUPABASE_DB_URL"/);
  });

  it('guarda as cópias por no máximo 30 dias e falha se nada for gerado', () => {
    const days = Number((workflow.match(/retention-days: (\d+)/) || [])[1]);
    expect(days).toBeGreaterThan(0);
    expect(days).toBeLessThanOrEqual(30);
    expect(workflow).toMatch(/if-no-files-found: error/);
  });

  it('copia as tabelas, as funções do app e as contas', () => {
    expect(commands).toMatch(/--schema=public --schema=private/);
    expect(commands).toMatch(/--data-only --table=auth\.users/);
    expect(commands).toMatch(/set -euo pipefail/);
  });
});
