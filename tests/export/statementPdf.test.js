import { describe, expect, it } from 'vitest';
import { buildStatementCsv, buildStatementPdf, statementFileName } from '../../src/export/statementExport.js';

const period = { start: '2026-12-01', end: '2026-12-23' };
const many = (n) =>
  Array.from({ length: n }, (_, i) => ({
    id: `tx-${i}`,
    occurredOn: `2026-12-${String((i % 23) + 1).padStart(2, '0')}`,
    transactionType: i % 5 === 0 ? 'receita' : 'despesa',
    amount: 10 + i,
    description: `Item ${String(i + 1).padStart(3, '0')}`,
    category: { name: 'Lazer' },
    bank: { name: 'Nubank' },
    status: i % 7 === 0 ? 0 : 1
  }));

// O jsPDF grava o texto sem compressão: cada trecho aparece como "(texto) Tj",
// com os acentos como caracteres Latin-1 e os parênteses do texto como \( e \).
const pdfText = (doc) => doc.output();

describe('buildStatementPdf', () => {
  it('inclui todas as transações, em várias páginas (antes, as que não cabiam na 1ª página sumiam)', () => {
    const doc = buildStatementPdf({ transactions: many(120), period });
    const text = pdfText(doc);
    expect(doc.getNumberOfPages()).toBeGreaterThan(2);
    for (let i = 1; i <= 120; i += 1) expect(text).toContain(`(Item ${String(i).padStart(3, '0')})`);
    expect(text).toContain(`(Página ${doc.getNumberOfPages()} de ${doc.getNumberOfPages()})`);
  });

  it('mostra o período, os filtros e os totais (só efetuadas)', () => {
    const doc = buildStatementPdf({
      transactions: [
        { occurredOn: '2026-12-02', transactionType: 'receita', amount: 1000, description: 'Salario', status: 1 },
        { occurredOn: '2026-12-03', transactionType: 'despesa', amount: 250.5, description: 'Mercado', status: 1 },
        { occurredOn: '2026-12-04', transactionType: 'despesa', amount: 80, description: 'Dentista', status: 0 }
      ],
      period,
      filters: ['Banco: Nubank']
    });
    const text = pdfText(doc);
    expect(text).toContain('01/12/2026 a 23/12/2026');
    expect(text).toContain('(Filtros: Banco: Nubank)');
    expect(text).toMatch(/\(R\$\s1\.000,00\)/);
    expect(text).toMatch(/\(R\$\s250,50\)/);
    expect(text).toMatch(/\(R\$\s749,50\)/);
    expect(text).toContain('1 pendente\\(s\\), que não entram nos totais.');
  });

  it('não altera a lista recebida', () => {
    const list = many(5).reverse();
    const before = list.map((t) => t.id);
    buildStatementPdf({ transactions: list, period });
    expect(list.map((t) => t.id)).toEqual(before);
  });
});

describe('CSV e nome do arquivo', () => {
  it('o CSV começa com o BOM para o Excel reconhecer os acentos', () => {
    const csv = buildStatementCsv(many(2));
    expect(csv.startsWith('﻿"Data";')).toBe(true);
    expect(csv.split('\r\n')).toHaveLength(3);
  });

  it('o nome do arquivo traz o período', () => {
    expect(statementFileName(period, 'pdf')).toBe('extrato_2026-12-01_a_2026-12-23.pdf');
  });
});
