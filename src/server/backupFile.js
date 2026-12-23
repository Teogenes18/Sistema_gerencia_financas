const fs = require('fs');
const path = require('path');

/** Tamanho máximo de um arquivo de backup (proteção contra arquivos errados ou enormes). */
const MAX_BACKUP_BYTES = 50 * 1024 * 1024;

/** Nome sugerido: financas-backup-2026-12-23.json (data local). */
function suggestedBackupName(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `financas-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;
}

/**
 * Grava o backup sem deixar arquivo pela metade: escreve num temporário na
 * mesma pasta e só então o renomeia para o nome final.
 */
function writeBackupFile(filePath, backup) {
  const temp = path.join(path.dirname(filePath), `.${path.basename(filePath)}.${process.pid}.tmp`);
  try {
    fs.writeFileSync(temp, JSON.stringify(backup, null, 2), 'utf8');
    fs.renameSync(temp, filePath);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

/**
 * Lê um arquivo de backup.
 * @throws {Error} com mensagem pronta para a tela, se o arquivo for grande demais ou não for JSON
 */
function readBackupFile(filePath) {
  const { size } = fs.statSync(filePath);
  if (size > MAX_BACKUP_BYTES) {
    throw new Error('O arquivo é grande demais para ser um backup do app.');
  }
  const text = fs.readFileSync(filePath, 'utf8').replace(/^﻿/, '');
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('Este arquivo não é um backup do Gerenciador de Finanças (não está no formato esperado).');
  }
}

module.exports = { MAX_BACKUP_BYTES, suggestedBackupName, writeBackupFile, readBackupFile };
