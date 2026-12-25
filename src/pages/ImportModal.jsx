import { useEffect, useMemo, useState } from 'react';
import { contar } from '../core/text';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import MenuItem from '@mui/material/MenuItem';
import Stepper from '@mui/material/Stepper';
import Step from '@mui/material/Step';
import StepLabel from '@mui/material/StepLabel';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Paper from '@mui/material/Paper';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import FormControlLabel from '@mui/material/FormControlLabel';
import Checkbox from '@mui/material/Checkbox';
import ResponsiveDialog from '../components/ResponsiveDialog';
import FileUpload from '@mui/icons-material/FileUpload';
import Papa from 'papaparse';
import categoryService from '../services/CategoryService';
import transactionService from '../services/TransactionService';
import { IMPORT_MAX_ROWS, mapImportColumns, normalizeImportRow } from '../core/importing';
import { formatDateBR } from '../core/statement';

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

// Campos que a pessoa pode corrigir na conciliação. Valor e data inválidos não
// têm como ser adivinhados: a linha é recusada e aparece na lista de problemas.
const FIXABLE = ['description', 'categoryId', 'transactionType'];

/**
 * Lê o arquivo como texto. Tenta UTF-8; se não for, usa Windows-1252, que é
 * como o Excel em português salva "CSV (separado por vírgulas)". Sem isso, os
 * acentos (e a coluna "Descrição") viravam caracteres estranhos.
 */
async function readCsvText(file) {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

export default function ImportModal({ open, onClose, banks, onImportSuccess }) {
  const [step, setStep] = useState(0);
  const [file, setFile] = useState(null);
  const [selectedBankId, setSelectedBankId] = useState('');
  const [rows, setRows] = useState([]);
  const [rejected, setRejected] = useState([]);
  const [message, setMessage] = useState('');
  const [messageSeverity, setMessageSeverity] = useState('info');
  const [isLoading, setIsLoading] = useState(false);
  const [importResults, setImportResults] = useState(null);
  const [categories, setCategories] = useState([]);
  const [duplicates, setDuplicates] = useState([]);
  const [importDuplicates, setImportDuplicates] = useState(false);

  const steps = ['Selecionar Arquivo', 'Revisar Dados', 'Conciliação', 'Selecionar Banco', 'Confirmar'];

  useEffect(() => {
    if (!open) return;

    const loadCategories = async () => {
      try {
        const cats = await categoryService.listCategories();
        setCategories(cats || []);
      } catch (error) {
        console.error('Erro ao carregar categorias:', error);
      }
    };

    loadCategories();
  }, [open]);

  // Cada linha é conferida pelas mesmas regras do back-end (src/core/importing.js).
  const checked = useMemo(
    () => rows.map((row) => ({ ...row, errors: normalizeImportRow(row, categories).errors })),
    [rows, categories]
  );
  const ready = checked.filter((row) => Object.keys(row.errors).length === 0);
  const pending = checked.filter((row) => Object.keys(row.errors).length > 0);
  const toImport = ready.map(({ errors, categoryText, ...row }) => row);
  const duplicateSet = new Set(duplicates);
  const newCount = importDuplicates ? toImport.length : toImport.length - duplicates.length;

  const reset = () => {
    setStep(0);
    setFile(null);
    setSelectedBankId('');
    setRows([]);
    setRejected([]);
    setMessage('');
    setImportResults(null);
    setDuplicates([]);
    setImportDuplicates(false);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleFileSelect = async (event) => {
    const selectedFile = event.target.files?.[0];
    event.target.value = '';
    if (!selectedFile) return;

    if (!selectedFile.name.toLowerCase().endsWith('.csv')) {
      setMessage('❌ Por favor, selecione um arquivo CSV válido.');
      setMessageSeverity('error');
      return;
    }

    try {
      const text = await readCsvText(selectedFile);
      const { data } = Papa.parse(text, { header: true, skipEmptyLines: 'greedy' });
      if (!data || data.length === 0) {
        setMessage('❌ Arquivo vazio.');
        setMessageSeverity('error');
        return;
      }
      if (data.length > IMPORT_MAX_ROWS) {
        setMessage(`❌ O arquivo tem ${data.length} linhas; o máximo é ${IMPORT_MAX_ROWS}. Divida-o em partes menores.`);
        setMessageSeverity('error');
        return;
      }

      const accepted = [];
      const refused = [];
      data.forEach((record, index) => {
        const line = index + 2; // a linha 1 é o cabeçalho
        const mapped = mapImportColumns(record);
        const { transaction, errors } = normalizeImportRow(mapped, categories);
        const fatal = Object.entries(errors).filter(([field]) => !FIXABLE.includes(field));
        if (fatal.length) {
          refused.push({ line, reason: fatal.map(([, msg]) => msg).join(' '), text: Object.values(record).join(' | ') });
        } else {
          accepted.push({ ...transaction, line, categoryText: String(mapped.categoryId || '').trim() });
        }
      });

      if (accepted.length === 0) {
        setRejected(refused);
        setMessage(
          '❌ Nenhuma linha pôde ser lida.\n\n' +
            'O arquivo precisa das colunas Data e Valor (em português ou inglês). ' +
            'Datas como 15/02/2026 ou 2026-02-15; valores como 1.234,56 ou -50,00.'
        );
        setMessageSeverity('error');
        return;
      }

      setFile(selectedFile);
      setRows(accepted);
      setRejected(refused);
      const pendingCount = accepted.filter((row) => Object.keys(normalizeImportRow(row, categories).errors).length).length;
      setMessage(
        `✅ ${contar(accepted.length, 'transação encontrada', 'transações encontradas')} no arquivo. ${contar(pendingCount, 'pendente', 'pendentes')} de conciliação.` +
          (refused.length ? `\n⚠️ ${contar(refused.length, 'linha recusada', 'linhas recusadas')} por valor ou data inválidos (veja abaixo).` : '')
      );
      setMessageSeverity(refused.length ? 'warning' : 'success');
      setStep(1);
    } catch (error) {
      setMessage('❌ Erro ao ler arquivo: ' + error.message);
      setMessageSeverity('error');
    }
  };

  // Antes do resumo, pergunta ao back-end quais linhas já existem.
  const checkDuplicates = async () => {
    setDuplicates([]);
    setImportDuplicates(false);
    if (toImport.length === 0) return;
    try {
      const result = await transactionService.checkImportDuplicates(toImport, selectedBankId || null);
      if (result?.success) setDuplicates(result.duplicates || []);
    } catch (error) {
      console.error('Erro ao procurar transações repetidas:', error);
    }
  };

  const handleNext = async () => {
    if (step === 1) {
      setStep(2);
    } else if (step === 2) {
      if (pending.length > 0) {
        setMessage(`⚠️ ${contar(pending.length, 'transação pendente', 'transações pendentes')} de conciliação. ${contar(ready.length, 'pronta', 'prontas')} para importação.`);
        setMessageSeverity('warning');
      } else {
        setMessage(`✅ Todas as transações foram conciliadas. ${contar(ready.length, 'pronta', 'prontas')} para importação.`);
        setMessageSeverity('success');
      }
      setStep(3);
    } else if (step === 3) {
      setIsLoading(true);
      await checkDuplicates();
      setIsLoading(false);
      setStep(4);
    }
  };

  const handleBack = () => {
    setStep(Math.max(0, step - 1));
  };

  const handleImport = async () => {
    if (toImport.length === 0) {
      setMessage('❌ Nenhuma transação conciliada para importar. Preencha o que falta na etapa de conciliação.');
      setMessageSeverity('error');
      return;
    }

    setIsLoading(true);
    try {
      const result = await transactionService.importTransactions(toImport, selectedBankId || null, { importDuplicates });

      setImportResults(result.results || null);
      const details = result.results?.errors?.length ? `\n${result.results.errors.slice(0, 10).join('\n')}` : '';
      const skipped = rows.length - toImport.length;
      const notice = result.success && skipped > 0 ? `\n⚠️ ${contar(skipped, 'transação não foi importada', 'transações não foram importadas')} por falta de conciliação.` : '';
      setMessage(`${result.message}${details}${notice}`);
      setMessageSeverity(result.success ? (notice ? 'warning' : 'success') : 'error');

      if (result.success) {
        setTimeout(() => {
          onImportSuccess?.();
          handleClose();
        }, 1500);
      }
    } catch (error) {
      setMessage('❌ Erro ao importar: ' + error.message);
      setMessageSeverity('error');
    } finally {
      setIsLoading(false);
    }
  };

  const handleConciliationFieldChange = (index, field, value) => {
    setRows((prev) => prev.map((row, rowIndex) => (rowIndex === index ? { ...row, [field]: value } : row)));
  };

  // Preencher em lote: num extrato com dezenas de linhas, escolher a categoria uma a uma
  // cansa (achado do teste simulado). Só preenche o que está faltando em cada linha.
  const [bulkType, setBulkType] = useState('');
  const [bulkCategory, setBulkCategory] = useState('');
  const missingType = checked.filter((row) => !row.transactionType).length;
  const missingCategory = checked.filter((row) => !row.categoryId).length;
  const applyBulk = () => {
    setRows((prev) =>
      prev.map((row) => ({
        ...row,
        transactionType: row.transactionType || bulkType || row.transactionType,
        categoryId: row.categoryId || bulkCategory || row.categoryId
      }))
    );
    setBulkType('');
    setBulkCategory('');
  };

  const typeLabel = (type) => (type === 'receita' ? '📈 Receita' : type === 'despesa' ? '📉 Despesa' : '—');

  return (
    <ResponsiveDialog open={open} onClose={handleClose} fullWidth maxWidth="md">
      <DialogTitle>📥 Importar Transações</DialogTitle>
      <DialogContent dividers sx={{ minHeight: 400 }}>
        <Stepper activeStep={step} sx={{ mb: 3 }}>
          {steps.map((label) => (
            <Step key={label}>
              <StepLabel>{label}</StepLabel>
            </Step>
          ))}
        </Stepper>

        {message && (
          <Alert severity={messageSeverity} sx={{ mb: 2, whiteSpace: 'pre-wrap' }}>
            {message}
          </Alert>
        )}

        {step === 0 && (
          <Box sx={{ textAlign: 'center', py: 4 }}>
            <Typography variant="h6" component="h3" sx={{ mb: 2 }}>
              📄 Selecione um arquivo CSV
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
              Colunas em português ou inglês, separadas por ponto e vírgula ou vírgula. Valores como 1.234,56 ou -50,00
              (negativo é despesa); datas como 15/02/2026. A categoria pode vir pelo nome. O CSV exportado pelo
              próprio app também pode ser importado.
            </Typography>
            {/* Fundo do tema: o cinza fixo (#f5f5f5) deixava o exemplo ilegível no modo escuro. */}
            <Paper variant="outlined" sx={{ p: 2, mb: 3, bgcolor: 'action.hover', color: 'text.primary' }}>
              <Typography variant="caption" component="div" sx={{ mb: 1, fontFamily: 'monospace' }}>
                <strong>Exemplo de arquivo:</strong>
              </Typography>
              <code style={{ fontSize: '11px', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
{`Data;Descrição;Valor;Tipo;Categoria
15/01/2026;Salário;1.500,00;receita;Salário
16/01/2026;Supermercado;-50,90;;Alimentação
20/01/2026;Aluguel;1.200,00;despesa;Aluguel`}
              </code>
            </Paper>

            <Button variant="contained" component="label" startIcon={<FileUpload />} size="large">
              Escolher Arquivo CSV
              <input hidden accept=".csv" type="file" onChange={handleFileSelect} />
            </Button>
          </Box>
        )}

        {step === 0 && rejected.length > 0 && <RejectedLines rejected={rejected} />}

        {step === 1 && rows.length > 0 && (
          <Box>
            <Typography variant="subtitle2" component="p" sx={{ mb: 2 }}>
              ✓ Primeiras transações encontradas:
            </Typography>
            <TableContainer component={Paper} variant="outlined">
              <Table size="small">
                <TableHead>
                  <TableRow sx={{ bgcolor: 'action.hover' }}>
                    <TableCell><strong>Data</strong></TableCell>
                    <TableCell><strong>Descrição</strong></TableCell>
                    <TableCell><strong>Tipo</strong></TableCell>
                    <TableCell align="right"><strong>Valor</strong></TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.slice(0, 5).map((row) => (
                    <TableRow key={row.line}>
                      <TableCell>{formatDateBR(row.occurredOn)}</TableCell>
                      <TableCell>{row.description || '—'}</TableCell>
                      <TableCell>
                        <strong style={{ color: row.transactionType === 'receita' ? '#2e7d32' : '#d32f2f' }}>
                          {typeLabel(row.transactionType)}
                        </strong>
                      </TableCell>
                      <TableCell align="right">{currency.format(row.amount)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
            {rejected.length > 0 && <RejectedLines rejected={rejected} />}
          </Box>
        )}

        {step === 2 && (
          <Box>
            <Typography variant="subtitle2" component="p" sx={{ mb: 2 }}>
              🧩 Conciliação de pendências
            </Typography>
            {pending.length === 0 ? (
              <Alert severity="success" sx={{ mb: 2 }}>
                Todas as transações já estão conciliadas. Você ainda pode editar descrição, tipo e categoria antes de prosseguir.
              </Alert>
            ) : (
              <Alert severity="warning" sx={{ mb: 2 }}>
                {contar(pending.length, 'transação', 'transações')} com descrição, tipo ou categoria faltando. Só as conciliadas serão importadas.
              </Alert>
            )}
            {(missingType > 0 || missingCategory > 0) && (
              <Paper variant="outlined" sx={{ p: 2, mb: 2 }} component="section" aria-labelledby="preencher-em-lote">
                <Typography id="preencher-em-lote" variant="subtitle2" component="h3" sx={{ mb: 0.5 }}>
                  Preencher as que faltam
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                  Vale só para as linhas sem tipo ou sem categoria. Depois você ainda pode mudar qualquer linha na tabela.
                </Typography>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ xs: 'stretch', sm: 'center' }} useFlexGap flexWrap="wrap">
                  {missingType > 0 && (
                    <TextField
                      select
                      size="small"
                      label={`Tipo (${missingType} sem tipo)`}
                      value={bulkType}
                      onChange={(e) => setBulkType(e.target.value)}
                      sx={{ minWidth: 220, flex: '1 1 220px' }}
                    >
                      <MenuItem value="">Não preencher</MenuItem>
                      <MenuItem value="receita">📈 Receita</MenuItem>
                      <MenuItem value="despesa">📉 Despesa</MenuItem>
                    </TextField>
                  )}
                  {missingCategory > 0 && (
                    <TextField
                      select
                      size="small"
                      label={`Categoria (${missingCategory} sem categoria)`}
                      value={bulkCategory}
                      onChange={(e) => setBulkCategory(e.target.value)}
                      sx={{ minWidth: 260, flex: '1 1 260px' }}
                    >
                      <MenuItem value="">Não preencher</MenuItem>
                      {categories.map((category) => (
                        <MenuItem key={category.id} value={category.id}>
                          {category.name}
                        </MenuItem>
                      ))}
                    </TextField>
                  )}
                  <Button variant="outlined" onClick={applyBulk} disabled={!bulkType && !bulkCategory}>
                    Aplicar
                  </Button>
                </Stack>
                {missingType > 0 && (
                  <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
                    Valor positivo sem tipo: no extrato da conta, costuma ser receita; na fatura do cartão, é despesa.
                  </Typography>
                )}
              </Paper>
            )}
            <TableContainer component={Paper} variant="outlined">
              <Table size="small">
                <TableHead>
                  <TableRow sx={{ bgcolor: 'action.hover' }}>
                    <TableCell><strong>Data</strong></TableCell>
                    <TableCell><strong>Tipo</strong></TableCell>
                    <TableCell align="right"><strong>Valor</strong></TableCell>
                    <TableCell><strong>Descrição</strong></TableCell>
                    <TableCell><strong>Categoria</strong></TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {checked.map((row, idx) => (
                    <TableRow key={row.line}>
                      <TableCell>{formatDateBR(row.occurredOn)}</TableCell>
                      <TableCell sx={{ minWidth: 140 }}>
                        <TextField
                          size="small"
                          select
                          fullWidth
                          value={row.transactionType || ''}
                          onChange={(e) => handleConciliationFieldChange(idx, 'transactionType', e.target.value)}
                          error={Boolean(row.errors.transactionType)}
                          SelectProps={{ inputProps: { 'aria-label': `Tipo da linha ${row.line}` } }}
                        >
                          <MenuItem value="">Selecione</MenuItem>
                          <MenuItem value="receita">📈 Receita</MenuItem>
                          <MenuItem value="despesa">📉 Despesa</MenuItem>
                        </TextField>
                      </TableCell>
                      <TableCell align="right">{currency.format(row.amount)}</TableCell>
                      <TableCell sx={{ minWidth: 200 }}>
                        <TextField
                          size="small"
                          fullWidth
                          value={row.description || ''}
                          onChange={(e) => handleConciliationFieldChange(idx, 'description', e.target.value)}
                          placeholder="Descrição obrigatória"
                          error={Boolean(row.errors.description)}
                          inputProps={{ 'aria-label': `Descrição da linha ${row.line}` }}
                        />
                      </TableCell>
                      <TableCell sx={{ minWidth: 200 }}>
                        <TextField
                          size="small"
                          select
                          fullWidth
                          value={row.categoryId || ''}
                          onChange={(e) => handleConciliationFieldChange(idx, 'categoryId', e.target.value)}
                          error={Boolean(row.errors.categoryId)}
                          helperText={!row.categoryId && row.categoryText ? `"${row.categoryText}" não existe` : ''}
                          SelectProps={{ inputProps: { 'aria-label': `Categoria da linha ${row.line}` } }}
                        >
                          <MenuItem value="">Selecione uma categoria</MenuItem>
                          {categories.map((category) => (
                            <MenuItem key={category.id} value={category.id}>
                              {category.name}
                            </MenuItem>
                          ))}
                        </TextField>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Box>
        )}

        {step === 3 && (
          <Box>
            <Typography variant="subtitle2" component="p" sx={{ mb: 2 }}>
              🏦 Selecione um banco para vincular as transações:
            </Typography>
            <TextField
              select
              fullWidth
              value={selectedBankId}
              onChange={(e) => setSelectedBankId(e.target.value)}
              label="Banco"
              margin="normal"
            >
              <MenuItem value="">Nenhum - Não vincular a banco</MenuItem>
              {banks?.map((bank) => (
                <MenuItem key={bank.id} value={bank.id}>
                  {bank.name}
                </MenuItem>
              ))}
            </TextField>
            <Alert severity="info" sx={{ mt: 2 }}>
              Se nenhum banco for selecionado, as transações serão importadas sem vínculo a uma conta.
            </Alert>
          </Box>
        )}

        {step === 4 && (
          <Box>
            <Typography variant="subtitle2" component="p" sx={{ mb: 2 }}>
              ✓ Resumo da importação:
            </Typography>
            <Stack spacing={2}>
              <Paper variant="outlined" sx={{ p: 2 }}>
                <Typography variant="body2">
                  📄 <strong>Arquivo:</strong> {file?.name}
                </Typography>
                <Typography variant="body2">
                  📊 <strong>Lidas do arquivo:</strong> {rows.length + rejected.length}
                </Typography>
                <Typography variant="body2">
                  ✅ <strong>Serão importadas:</strong> {newCount}
                </Typography>
                {duplicates.length > 0 && (
                  <Typography variant="body2">
                    🔁 <strong>Já existem no app:</strong> {duplicates.length}
                  </Typography>
                )}
                <Typography variant="body2">
                  ⚠️ <strong>Não conciliadas (não serão importadas):</strong> {pending.length}
                </Typography>
                {rejected.length > 0 && (
                  <Typography variant="body2">
                    ❌ <strong>Recusadas (valor ou data inválidos):</strong> {rejected.length}
                  </Typography>
                )}
                <Typography variant="body2">
                  🏦 <strong>Banco:</strong> {selectedBankId ? banks?.find((b) => b.id === selectedBankId)?.name : 'Nenhum'}
                </Typography>
              </Paper>

              {duplicates.length > 0 && (
                <Alert severity="info">
                  <Typography variant="body2" gutterBottom>
                    {duplicates.length === 1 ? '1 transação já existe' : `${duplicates.length} transações já existem`} no app, com a mesma data, valor, tipo, banco e descrição,
                    e {duplicates.length === 1 ? 'será ignorada' : 'serão ignoradas'} para não duplicar o extrato:
                  </Typography>
                  <Box component="ul" sx={{ m: 0, pl: 3 }}>
                    {toImport
                      .filter((_, index) => duplicateSet.has(index))
                      .slice(0, 5)
                      .map((row) => (
                        <li key={row.line}>
                          <Typography variant="body2">
                            {formatDateBR(row.occurredOn)} · {row.description} · {currency.format(row.amount)}
                          </Typography>
                        </li>
                      ))}
                  </Box>
                  <FormControlLabel
                    control={<Checkbox checked={importDuplicates} onChange={(e) => setImportDuplicates(e.target.checked)} />}
                    label="Importar mesmo assim (são transações diferentes)"
                  />
                </Alert>
              )}

              {isLoading && (
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 2 }}>
                  <CircularProgress size={24} />
                  <Typography>Importando transações...</Typography>
                </Box>
              )}
            </Stack>
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={handleClose}>{step === 4 && importResults ? 'Fechar' : 'Cancelar'}</Button>
        {step > 0 && step < 4 && <Button onClick={handleBack}>Voltar</Button>}
        {step < 4 && (
          <Button onClick={handleNext} variant="contained" disabled={(step === 0 && !file) || isLoading}>
            Próximo
          </Button>
        )}
        {step === 4 && (
          <Button onClick={handleImport} variant="contained" disabled={isLoading || newCount === 0}>
            {isLoading ? '⏳ Importando...' : '✓ Importar'}
          </Button>
        )}
      </DialogActions>
    </ResponsiveDialog>
  );
}

function RejectedLines({ rejected }) {
  return (
    <Alert severity="warning" sx={{ mt: 2, textAlign: 'left' }}>
      <Typography variant="body2" gutterBottom>
        {rejected.length === 1 ? '1 linha do arquivo não pôde ser lida e não será importada:' : `${rejected.length} linhas do arquivo não puderam ser lidas e não serão importadas:`}
      </Typography>
      <Box component="ul" sx={{ m: 0, pl: 3 }}>
        {rejected.slice(0, 10).map((item) => (
          <li key={item.line}>
            <Typography variant="body2">
              Linha {item.line}: {item.reason} <span style={{ color: '#666' }}>({item.text.slice(0, 60)})</span>
            </Typography>
          </li>
        ))}
      </Box>
      {rejected.length > 10 && <Typography variant="body2">… e mais {rejected.length - 10}.</Typography>}
    </Alert>
  );
}
