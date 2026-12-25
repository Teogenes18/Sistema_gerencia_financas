/**
 * Exportação do extrato em PDF e CSV, a partir das transações já filtradas na tela.
 *
 * As regras (período, ordem, totais, formato do CSV) ficam no core
 * (src/core/statement.js); aqui só se monta o arquivo.
 */
import { jsPDF } from 'jspdf';
// No jspdf-autotable 5, importar o pacote não acrescenta mais doc.autoTable:
// é preciso chamar a função. Antes, a tela caía num plano B que escrevia uma
// linha a cada 10 mm sem criar páginas novas, e as transações que não cabiam
// na primeira página sumiam do PDF.
import { autoTable } from 'jspdf-autotable';
import { formatDateBR, sortChronologically, statementSummary, toCsv } from '../core/statement';
import { contar } from '../core/text';

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const money = (value) => currency.format(value);

const BLUE = [41, 128, 185];
const RED = [200, 0, 0];
const GREEN = [0, 150, 0];
const GRAY = [110, 110, 110];

/**
 * Monta o PDF do extrato.
 * @param {object} options
 * @param {object[]} options.transactions transações já filtradas pelo período e pelos filtros da tela
 * @param {{ start: string, end: string }} options.period período escolhido (AAAA-MM-DD)
 * @param {string[]} [options.filters] descrição dos filtros aplicados, ex.: ['Banco: Nubank']
 * @param {Date} [options.generatedAt]
 * @returns {jsPDF}
 */
export function buildStatementPdf({ transactions, period, filters = [], generatedAt = new Date() }) {
  const doc = new jsPDF();
  const rows = sortChronologically(transactions);
  const summary = statementSummary(rows);
  const left = 14;

  doc.setFontSize(18);
  doc.text('Relatório Financeiro', left, 20);

  doc.setFontSize(10);
  doc.text(`Período: ${formatDateBR(period.start)} a ${formatDateBR(period.end)}`, left, 28);
  doc.text(`Filtros: ${filters.length ? filters.join(' · ') : 'nenhum (todas as transações do período)'}`, left, 34);
  doc.setTextColor(...GRAY);
  doc.text(
    `Gerado em: ${generatedAt.toLocaleDateString('pt-BR')} às ${generatedAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`,
    left,
    40
  );
  doc.setTextColor(0, 0, 0);

  autoTable(doc, {
    startY: 46,
    theme: 'plain',
    styles: { fontSize: 10, cellPadding: 1.5 },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 60 }, 1: { halign: 'right', cellWidth: 40 } },
    body: [
      ['Receitas efetuadas', money(summary.income)],
      ['Despesas efetuadas', money(summary.expense)],
      ['Resultado do período', money(summary.result)]
    ],
    didParseCell(data) {
      if (data.column.index !== 1) return;
      if (data.row.index === 0) data.cell.styles.textColor = GREEN;
      if (data.row.index === 1) data.cell.styles.textColor = RED;
      if (data.row.index === 2) data.cell.styles.textColor = summary.result < 0 ? RED : GREEN;
    }
  });

  let y = doc.lastAutoTable.finalY + 4;
  doc.setFontSize(9);
  doc.setTextColor(...GRAY);
  const counts = `${contar(summary.count, 'transação', 'transações')} no período.`;
  const pending = summary.pendingCount ? ` ${contar(summary.pendingCount, 'pendente, que não entra', 'pendentes, que não entram')} nos totais.` : '';
  doc.text(counts + pending, left, y);
  doc.setTextColor(0, 0, 0);

  autoTable(doc, {
    startY: y + 4,
    head: [['Data', 'Descrição', 'Categoria', 'Banco', 'Tipo', 'Status', 'Valor']],
    body: rows.map((t) => [
      formatDateBR(t.occurredOn),
      t.description || '',
      (t.category && t.category.name) || '',
      (t.bank && t.bank.name) || '',
      t.transactionType === 'receita' ? 'Receita' : 'Despesa',
      t.status === 1 ? 'Efetuada' : 'Pendente',
      money(Number(t.amount) || 0)
    ]),
    styles: { fontSize: 8 },
    headStyles: { fillColor: BLUE },
    columnStyles: { 6: { halign: 'right' } },
    showHead: 'everyPage',
    didParseCell(data) {
      if (data.section === 'body' && data.column.index === 6) {
        data.cell.styles.textColor = data.row.raw[4] === 'Despesa' ? RED : GREEN;
      }
    }
  });

  const pages = doc.getNumberOfPages();
  const height = doc.internal.pageSize.getHeight();
  const width = doc.internal.pageSize.getWidth();
  doc.setFontSize(8);
  doc.setTextColor(...GRAY);
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.text(`Página ${page} de ${pages}`, width - left, height - 8, { align: 'right' });
  }
  doc.setTextColor(0, 0, 0);

  return doc;
}

/** Nome do arquivo: extrato_2026-12-01_a_2026-12-23.pdf */
export const statementFileName = (period, extension) => `extrato_${period.start}_a_${period.end}.${extension}`;

/** Conteúdo do CSV, com o BOM que faz o Excel reconhecer os acentos. */
export function buildStatementCsv(transactions) {
  return '﻿' + toCsv(sortChronologically(transactions));
}

/** Baixa um texto como arquivo (só nas telas). */
export function downloadText(content, fileName, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}
