import { BackupRepository } from '../BackupRepository';
import { loadRuntime, withRules } from './webRules';
import { contar } from '../../core/text';

/** O mesmo limite do desktop (src/server/backupFile.js). */
const MAX_BACKUP_BYTES = 50 * 1024 * 1024;

/** Nome sugerido: financas-backup-2026-12-23.json (data local), como no desktop. */
function suggestedBackupName(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `financas-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;
}

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** Abre a escolha de arquivo do navegador. null se a pessoa desistir. */
function chooseFile() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.style.display = 'none';
    input.addEventListener('change', () => {
      resolve(input.files && input.files[0] ? input.files[0] : null);
      input.remove();
    });
    input.addEventListener('cancel', () => {
      resolve(null);
      input.remove();
    });
    document.body.appendChild(input);
    input.click();
  });
}

let pendingRestore = null;

/**
 * Backup na web: o arquivo é baixado pelo navegador, e a restauração abre a escolha
 * de arquivo. As regras (formato, conferência, restauração tudo ou nada) são as
 * mesmas do desktop (src/core/rules/backup.js).
 */
export class WebBackupRepository extends BackupRepository {
  async createBackup() {
    try {
      const backup = await withRules((rules, session) => rules.backup.exportWorkspace(session));
      const name = suggestedBackupName();
      download(name, JSON.stringify(backup, null, 2));
      const { categories, banks, transactions } = backup.data;
      return {
        success: true,
        message: `Backup baixado como ${name} (${contar(transactions.length, 'transação', 'transações')}, ${contar(banks.length, 'banco', 'bancos')}, ${contar(categories.length, 'categoria própria', 'categorias próprias')}).`
      };
    } catch (error) {
      console.error('Erro ao fazer o backup:', error);
      return { success: false, message: `Não foi possível fazer o backup: ${error.message}` };
    }
  }

  async chooseBackupToRestore() {
    const file = await chooseFile();
    if (!file) return { success: false, canceled: true };
    pendingRestore = null;
    if (file.size > MAX_BACKUP_BYTES) return { success: false, message: 'O arquivo é grande demais para ser um backup do app.', errors: [] };
    let backup;
    try {
      backup = JSON.parse((await file.text()).replace(/^﻿/, ''));
    } catch {
      return { success: false, message: 'Este arquivo não é um backup do Gerenciador de Finanças (não está no formato esperado).', errors: [] };
    }
    const result = await withRules((rules, session) => rules.backup.inspectBackup(session, backup));
    if (!result.success) return result;
    const { session } = (await loadRuntime()).open();
    pendingRestore = { token: globalThis.crypto.randomUUID(), userId: session.userId, backup, fileName: file.name };
    return { ...result, token: pendingRestore.token, fileName: file.name };
  }

  async restoreBackup(token) {
    const pending = pendingRestore;
    const { session } = (await loadRuntime()).open();
    if (!pending || pending.token !== token || pending.userId !== session.userId) {
      return { success: false, message: 'Escolha o arquivo de backup de novo.' };
    }
    pendingRestore = null;
    try {
      return await withRules((rules, current) => rules.backup.restoreWorkspace(current, pending.backup), { write: true });
    } catch (error) {
      console.error('Erro ao restaurar o backup:', error);
      return { success: false, message: 'Erro ao restaurar o backup. Nada foi alterado.' };
    }
  }
}

export default WebBackupRepository;
