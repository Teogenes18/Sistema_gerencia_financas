import { useState, useEffect, useMemo, useCallback } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import {
  AccountBalance,
  AddCircleOutline,
  DeleteOutline,
  Logout,
  FilterList,
  CheckCircle,
  AccessTime,
  Edit as EditIcon,
  BarChart as BarChartIcon,
  FileDownload,
  FileUpload,
  Category as CategoryIcon,
  Search,
  Close,
  Backup as BackupIcon,
  CloudSync,
  Add as AddIcon
} from '@mui/icons-material';
import {
  Avatar,
  Box,
  Button,
  Chip,
  Container,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  List,
  ListItem,
  ListItemText,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
  Switch,
  InputAdornment,
  Fab
} from '@mui/material';
import ResponsiveDialog from '../components/ResponsiveDialog';
import TransactionRowMobile from '../components/TransactionRowMobile';
import { useIsMobile } from '../hooks/useIsMobile';
import { useAuth } from '../context/AuthContext';
// No Parcel 2, `import logo from '...png'` não devolve o endereço da imagem (vira um objeto vazio
// e o logo não aparece). new URL(..., import.meta.url) é a forma padrão e funciona em outros empacotadores.
const logo = new URL('../../assets/logo.png', import.meta.url).href;
import { buildStatementCsv, buildStatementPdf, downloadText, statementFileName } from '../export/statementExport';
import { filterByPeriod, filterTransactions, formatDateBR, fullPeriod } from '../core/statement';
import React from 'react';
import ImportModal from '../pages/ImportModal';
import categoryService from '../services/CategoryService';
import bankService from '../services/BankService';
import transactionService from '../services/TransactionService';
import { totalBalance } from '../core/balance';

export default function Home() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const [transactions, setTransactions] = useState([]);
  const [categories, setCategories] = useState([]);
  const [banks, setBanks] = useState([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState(null);
  const [filterCategoryId, setFilterCategoryId] = useState(null);
  const [filterBankId, setFilterBankId] = useState(null);
  const [filterStatus, setFilterStatus] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStartDate, setFilterStartDate] = useState('');
  const [filterEndDate, setFilterEndDate] = useState('');
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  const getTodayDate = () => {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const getFirstDayOfMonth = () => {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    return `${year}-${month}-01`;
  };

  const [exportStartDate, setExportStartDate] = useState(getFirstDayOfMonth());
  const [exportEndDate, setExportEndDate] = useState(getTodayDate());
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState('csv');
  
  const { control, register, handleSubmit, formState: { errors, isSubmitting }, reset } = useForm({
    defaultValues: {
      tipo: 'receita',
      valor: '',
      data: getTodayDate(),
      descricao: '',
      categoryId: '',
      bankId: '',
      status: 1
    }
  });

  const { control: editControl, register: editRegister, handleSubmit: editHandleSubmit, formState: { errors: editErrors, isSubmitting: editIsSubmitting }, reset: editReset } = useForm();

  const currencyFormatter = useMemo(() => new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  }), []);

  // Saldo calculado em centavos pelo core compartilhado (src/core/balance.js).
  const balance = useMemo(() => totalBalance(banks, transactions), [transactions, banks]);

  const loadTransactions = useCallback(async () => {
    if (!user?.id) return;
    try {
      const data = await transactionService.listTransactions();
      setTransactions(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error(err);
      setTransactions([]);
    }
  }, [user?.id]);

  useEffect(() => {
    async function loadCategories() {
      try {
        const cats = await categoryService.listCategories();
        setCategories(Array.isArray(cats) ? cats : []);
      } catch (e) {
        console.error('Erro ao carregar categorias', e);
        setCategories([]);
      }
    }
    loadCategories();
    async function loadBanks() {
      try {
        const bs = await bankService.listBanks();
        setBanks(Array.isArray(bs) ? bs : []);
      } catch (e) {
        console.error('Erro ao carregar bancos', e);
        setBanks([]);
      }
    }
    loadBanks();
  }, []);

  const onSubmit = async (data) => {
    try {
      const result = await transactionService.addTransaction({
        transactionType: data.tipo,
        amount: parseFloat(data.valor),
        occurredOn: data.data,
        description: data.descricao.trim(),
        categoryId: data.categoryId || null,
        bankId: data.bankId || null,
        status: parseInt(data.status, 10)
      });

      // O back-end valida e pode recusar; nesse caso, a janela fica aberta com o motivo.
      if (!result?.success) {
        alert(result?.message || 'Não foi possível salvar a transação.');
        return;
      }

      reset();
      setIsModalOpen(false);
      loadTransactions();
    } catch (error) {
      console.error('Erro ao salvar transação:', error);
      alert('Erro ao salvar transação. Tente novamente.');
    }
  };

  const handleDelete = async (id) => {
    const confirmed = window.confirm('Tem certeza que deseja excluir esta transação?');
    if (!confirmed) return;

    try {
      const result = await transactionService.deleteTransaction(id);
      if (!result?.success) alert('Não foi possível excluir a transação.');
      loadTransactions();
    } catch (err) {
      console.error('Erro ao excluir transação:', err);
    }
  };

  const handleLogout = async () => {
    const result = await logout();
    navigate('/login', { state: result && result.message ? { notice: result.message } : undefined });
  };

  const goToBank = () => {
    navigate('/bank');
  };

  const openTransactionModal = () => setIsModalOpen(true);
  const closeTransactionModal = () => {
    setIsModalOpen(false);
    reset({
      tipo: 'receita',
      valor: '',
      data: getTodayDate(),
      descricao: '',
      categoryId: '',
      bankId: '',
      status: 1
    });
  };

  const openEditModal = (transaction) => {
    setEditingTransaction(transaction);
    editReset({
      tipo: transaction.transactionType,
      status: transaction.status,
      descricao: transaction.description,
      valor: transaction.amount,
      data: transaction.occurredOn,
      categoryId: transaction.categoryId,
      bankId: transaction.bankId ?? ''
    });
    setIsEditModalOpen(true);
  };

  const closeEditModal = () => {
    setIsEditModalOpen(false);
    setEditingTransaction(null);
    editReset();
  };

  const onEditSubmit = async (data) => {
    try {
      // Tipo, status e "sem banco" agora também podem ser alterados na edição.
      const result = await transactionService.updateTransaction(editingTransaction.id, {
        transactionType: data.tipo,
        status: Number(data.status),
        description: data.descricao.trim(),
        amount: parseFloat(data.valor),
        occurredOn: data.data,
        categoryId: data.categoryId,
        bankId: data.bankId || null
      });

      if (!result?.success) {
        alert(result?.message || 'Não foi possível atualizar a transação.');
        return;
      }

      closeEditModal();
      loadTransactions();
    } catch (error) {
      console.error('Erro ao atualizar transação:', error);
      alert('Erro ao atualizar transação. Tente novamente.');
    }
  };

  useEffect(() => {
    loadTransactions();
  }, [loadTransactions]);

  const balanceColor = balance >= 0 ? 'success.main' : 'error.main';

  const handleSelectCategory = (value) => {
    if (value === null) {
      setFilterCategoryId(null);
    } else {
      setFilterCategoryId(value);
    }
  };
  const handleSelectBank = (value) => {
    if (value === null) {
      setFilterBankId(null);
    } else {
      setFilterBankId(value);
    }
  };

  // Filtros e busca do extrato (src/core/statement.js). Também valem para a exportação.
  const displayedTransactions = filterTransactions(transactions, {
    bankId: filterBankId,
    categoryId: filterCategoryId,
    status: filterStatus,
    search: searchTerm,
    start: filterStartDate,
    end: filterEndDate
  });
  const hasDialogFilters = filterBankId != null || filterCategoryId != null || filterStatus !== 'all' || Boolean(filterStartDate || filterEndDate);
  const isFiltered = hasDialogFilters || Boolean(searchTerm.trim());

  const clearFilters = () => {
    handleSelectBank(null);
    setFilterCategoryId(null);
    setFilterStatus('all');
    setFilterStartDate('');
    setFilterEndDate('');
    setSearchTerm('');
  };

  const periodLabel = () => {
    if (filterStartDate && filterEndDate) return `${formatDateBR(filterStartDate)} a ${formatDateBR(filterEndDate)}`;
    if (filterStartDate) return `A partir de ${formatDateBR(filterStartDate)}`;
    return `Até ${formatDateBR(filterEndDate)}`;
  };

  const handleToggleStatus = async (id, currentStatus) => {
    try {
      const newStatus = currentStatus === 1 ? 0 : 1;
      const result = await transactionService.updateTransactionStatus(id, newStatus);
      if (!result?.success) alert('Não foi possível atualizar o status da transação.');
      loadTransactions();
    } catch (error) {
      console.error('Erro ao atualizar status:', error);
    }
  };

  // Filtros da tela, descritos no PDF para quem lê saber o que está incluído.
  const describeFilters = () => {
    const filters = [];
    if (filterBankId != null) filters.push(`Banco: ${banks.find((b) => b.id === filterBankId)?.name || '—'}`);
    if (filterCategoryId != null) filters.push(`Categoria: ${categories.find((c) => c.id === filterCategoryId)?.name || '—'}`);
    if (filterStatus !== 'all') filters.push(Number(filterStatus) === 1 ? 'Somente efetuadas' : 'Somente pendentes');
    if (searchTerm.trim()) filters.push(`Busca: "${searchTerm.trim()}"`);
    return filters;
  };

  // Preenche o período com a primeira e a última data das transações da tela (com os filtros).
  const exportFullPeriod = fullPeriod(displayedTransactions);
  const applyFullPeriod = () => {
    if (!exportFullPeriod) return;
    setExportStartDate(exportFullPeriod.start);
    setExportEndDate(exportFullPeriod.end);
  };

  // Exporta as transações da tela (com os filtros aplicados) dentro do período escolhido.
  // Antes, o período era ignorado e o PDF perdia as linhas que não cabiam na primeira página.
  const handleExport = () => {
    const period = { start: exportStartDate, end: exportEndDate };
    if (!period.start || !period.end || period.start > period.end) {
      alert('Escolha um período válido: a data de início não pode ser depois da data de fim.');
      return;
    }

    const selected = filterByPeriod(displayedTransactions, period);
    if (selected.length === 0) {
      alert('Nenhuma transação no período escolhido (com os filtros atuais).');
      return;
    }

    try {
      if (exportFormat === 'csv') {
        downloadText(buildStatementCsv(selected), statementFileName(period, 'csv'), 'text/csv;charset=utf-8;');
      } else {
        buildStatementPdf({ transactions: selected, period, filters: describeFilters() }).save(statementFileName(period, 'pdf'));
      }
      setIsExportModalOpen(false);
    } catch (error) {
      console.error('Erro ao exportar:', error);
      alert(`Não foi possível gerar o arquivo: ${error.message}`);
    }
  };

  return (
    <Container maxWidth="lg" sx={{ py: { xs: 2, sm: 4 }, px: { xs: 2, sm: 3 } }}>
      <Paper elevation={2} sx={{ p: { xs: 2, sm: 3 }, mb: 3 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems="center" justifyContent="space-between">
          <Stack direction="row" spacing={2} alignItems="center">
            <Avatar src={logo} alt="Gerenciador de Finanças" sx={{ width: 56, height: 56 }} />
            <Box>
              <Typography variant="h6" component="h1">Gerenciador de Finanças</Typography>
              <Typography variant="body2" color="text.secondary">
                Bem-vindo, {user?.nome || 'usuário'}
              </Typography>
            </Box>
          </Stack>
          {/* No celular, Sincronização, Backup e Sair ficam na barra inferior, em "Mais". */}
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap justifyContent="center" sx={{ display: { xs: 'none', sm: 'flex' } }}>
            <Button variant="outlined" startIcon={<CloudSync />} onClick={() => navigate('/sincronizacao')}>
              Sincronização
            </Button>
            <Button variant="outlined" startIcon={<BackupIcon />} onClick={() => navigate('/backup')}>
              Backup
            </Button>
            <Button
              variant="outlined"
              color="error"
              startIcon={<Logout />}
              onClick={handleLogout}
            >
              Sair
            </Button>
          </Stack>
        </Stack>
      </Paper>

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} mb={3}>
        <Button
          variant="contained"
          color="secondary"
          startIcon={<AddCircleOutline fontSize="large" />}
          size="large"
          sx={{
            display: { xs: 'none', sm: 'inline-flex' },
            flexGrow: { xs: 1, md: 1.4 },
            py: 1.5,
            fontSize: '1rem'
          }}
          onClick={openTransactionModal}
        >
          Adicionar Transação
        </Button>
        <Button
          variant="contained"
          startIcon={<AccountBalance />}
          onClick={goToBank}
          sx={{ display: { xs: 'none', sm: 'inline-flex' }, flexGrow: 1 }}
        >
          Meus Bancos
        </Button>
        <Button
          variant="contained"
          startIcon={<CategoryIcon />}
          onClick={() => navigate('/categories')}
          sx={{ display: { xs: 'none', sm: 'inline-flex' }, flexGrow: 1 }}
        >
          Categorias
        </Button>
        <Button
          variant="contained"
          color="info"
          startIcon={<BarChartIcon />}
          onClick={() => navigate('/charts')}
          sx={{ display: { xs: 'none', sm: 'inline-flex' }, flexGrow: 1 }}
        >
          Gráficos
        </Button>
        <Paper elevation={1} sx={{ px: 3, py: 2 }}>
          <Typography variant="subtitle2" component="p" color="text.secondary">
            Saldo Total
          </Typography>
          <Typography variant="h4" component="p" sx={{ color: balanceColor, fontWeight: 600 }}>
            {currencyFormatter.format(balance)}
          </Typography>
        </Paper>
      </Stack>

      <Paper
        elevation={2}
        sx={{
          p: { xs: 2, sm: 3 },
          minHeight: 480,
          display: 'flex',
          flexDirection: 'column'
        }}
      >
        <Stack direction="row" alignItems="center" justifyContent="space-between" mb={2} flexWrap="wrap" useFlexGap gap={1}>
          <Typography variant="h6" component="h2">Extrato</Typography>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Chip
              label={isFiltered ? `${displayedTransactions.length} de ${transactions.length} item(s)` : `${transactions.length} item(s)`}
              color="primary"
              variant="outlined"
            />
            <Button
              variant={hasDialogFilters ? 'contained' : 'outlined'}
              startIcon={<FilterList />}
              onClick={() => setIsFilterModalOpen(true)}
            >
              Filtrar
            </Button>
            <Button
              variant="outlined"
              startIcon={<FileDownload />}
              onClick={() => setIsExportModalOpen(true)}
            >
              Exportar
            </Button>
            <Button
              variant="outlined"
              startIcon={<FileUpload />}
              onClick={() => setIsImportModalOpen(true)}
            >
              Importar
            </Button>
            {filterBankId != null && (
              <Chip
                label={(() => {
                  const b = banks.find(x => x.id === filterBankId);
                  return b ? b.name : `Banco #${filterBankId}`;
                })()}
                onDelete={() => setFilterBankId(null)}
                color="info"
              />
            )}
            {filterCategoryId != null && (
              <Chip
                label={(() => {
                  const c = categories.find(x => x.id === filterCategoryId);
                  return c ? c.name : `Categoria #${filterCategoryId}`;
                })()}
                onDelete={() => setFilterCategoryId(null)}
                color="info"
              />
            )}
            {(filterStartDate || filterEndDate) && (
              <Chip
                label={periodLabel()}
                onDelete={() => {
                  setFilterStartDate('');
                  setFilterEndDate('');
                }}
                color="info"
              />
            )}
          </Stack>
        </Stack>

        <TextField
          placeholder="Buscar por descrição, categoria ou banco"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          size="small"
          fullWidth
          sx={{ mb: 2 }}
          inputProps={{ 'aria-label': 'Buscar no extrato' }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <Search />
              </InputAdornment>
            ),
            endAdornment: searchTerm ? (
              <InputAdornment position="end">
                <IconButton size="small" aria-label="Limpar busca" onClick={() => setSearchTerm('')}>
                  <Close fontSize="small" />
                </IconButton>
              </InputAdornment>
            ) : null
          }}
        />

        <ResponsiveDialog open={isFilterModalOpen} onClose={() => setIsFilterModalOpen(false)} fullWidth maxWidth="sm">
          <DialogTitle>Filtrar Transações</DialogTitle>
          <DialogContent>
            <TextField
              select
              label="Status"
              fullWidth
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              margin="normal"
            >
              <MenuItem value="all">Todos</MenuItem>
              <MenuItem value="1">Efetuadas</MenuItem>
              <MenuItem value="0">Pendentes</MenuItem>
            </TextField>

            <TextField
              select
              label="Banco"
              fullWidth
              value={filterBankId || ''}
              onChange={(e) => handleSelectBank(e.target.value || null)}
              margin="normal"
              SelectProps={{ displayEmpty: true }}
              InputLabelProps={{ shrink: true }}
            >
              <MenuItem value="">Todos</MenuItem>
              {banks && banks.length > 0 ? (
                banks.map((b) => (
                  <MenuItem key={b.id} value={b.id}>
                    {b.name}
                  </MenuItem>
                ))
              ) : (
                <MenuItem disabled>Nenhum banco</MenuItem>
              )}
            </TextField>

            <TextField
              select
              label="Categoria"
              fullWidth
              value={filterCategoryId || ''}
              onChange={(e) => handleSelectCategory(e.target.value || null)}
              margin="normal"
              SelectProps={{ displayEmpty: true }}
              InputLabelProps={{ shrink: true }}
            >
              <MenuItem value="">Todas</MenuItem>
              {categories && categories.length > 0 ? (
                categories.map((c) => (
                  <MenuItem key={c.id} value={c.id}>
                    {c.name}
                  </MenuItem>
                ))
              ) : (
                <MenuItem disabled>Nenhuma categoria</MenuItem>
              )}
            </TextField>

            <Typography variant="subtitle1" component="h3" sx={{ mt: 2, mb: 1 }}>Período</Typography>
            <Stack direction="row" spacing={2}>
              <TextField
                label="De"
                type="date"
                fullWidth
                value={filterStartDate}
                onChange={(e) => setFilterStartDate(e.target.value)}
                InputLabelProps={{ shrink: true }}
              />
              <TextField
                label="Até"
                type="date"
                fullWidth
                value={filterEndDate}
                onChange={(e) => setFilterEndDate(e.target.value)}
                InputLabelProps={{ shrink: true }}
                error={Boolean(filterStartDate && filterEndDate && filterStartDate > filterEndDate)}
                helperText={filterStartDate && filterEndDate && filterStartDate > filterEndDate ? 'A data final é antes da inicial.' : ''}
              />
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => {
              clearFilters();
              setIsFilterModalOpen(false);
            }} color="inherit">
              Limpar Filtros
            </Button>
            <Button onClick={() => setIsFilterModalOpen(false)} variant="contained">
              Aplicar
            </Button>
          </DialogActions>
        </ResponsiveDialog>

        <ResponsiveDialog open={isExportModalOpen} onClose={() => setIsExportModalOpen(false)} fullWidth maxWidth="sm">
          <DialogTitle>Exportar Transações</DialogTitle>
          <DialogContent>
            <TextField
              select
              label="Formato"
              fullWidth
              value={exportFormat}
              onChange={(e) => setExportFormat(e.target.value)}
              margin="normal"
            >
              <MenuItem value="csv">CSV</MenuItem>
              <MenuItem value="pdf">PDF</MenuItem>
            </TextField>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mt: 2 }}>
              <Typography variant="subtitle1" component="h3">Período</Typography>
              <Button size="small" onClick={applyFullPeriod} disabled={!exportFullPeriod}>
                Todo o período
              </Button>
            </Box>
            <TextField
              label="Data de Início"
              type="date"
              fullWidth
              margin="normal"
              value={exportStartDate}
              onChange={(e) => setExportStartDate(e.target.value)}
              InputLabelProps={{ shrink: true }}
            />
            <TextField
              label="Data de Fim"
              type="date"
              fullWidth
              margin="normal"
              value={exportEndDate}
              onChange={(e) => setExportEndDate(e.target.value)}
              InputLabelProps={{ shrink: true }}
            />
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              Os filtros e a busca do extrato também valem para o arquivo.
            </Typography>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setIsExportModalOpen(false)} color="inherit">
              Cancelar
            </Button>
            <Button onClick={handleExport} variant="contained">
              Exportar
            </Button>
          </DialogActions>
        </ResponsiveDialog>

        {displayedTransactions.length === 0 ? (
          isFiltered ? (
            <Stack spacing={1} alignItems="flex-start" sx={{ mt: 2 }}>
              <Typography color="error.main">Nenhuma transação encontrada com esses filtros.</Typography>
              <Button size="small" onClick={clearFilters}>Limpar filtros e busca</Button>
            </Stack>
          ) : (
            <Typography color="text.secondary">
              Nenhuma transação cadastrada.
            </Typography>
          )
        ) : (
          <List sx={{
            overflowY: 'auto',
            overflowX: 'hidden'
          }} disablePadding>
            {displayedTransactions.map((t, index) => {

              const amount = Number(t.amount) || 0;
              const formattedAmount = currencyFormatter.format(Math.abs(amount));
              const prefix = t.transactionType === 'receita' ? '+' : '-';
              const amountColor = t.transactionType === 'receita' ? 'success.main' : 'error.main';
              const [ano = '', mes = '', dia = ''] = (t.occurredOn || '').split('-');
              const description = t.description?.trim() || 'Sem descrição';
              const categoryName = t.category?.name || 'Sem categoria';
              const bankName = t.bank?.name || 'Sem banco';

              // Celular: linha compacta (tocar edita, deslizar para a esquerda exclui, "⋮" tem as ações).
              if (isMobile) {
                return (
                  <TransactionRowMobile
                    key={t.id || index}
                    transaction={t}
                    description={description}
                    date={`${dia}/${mes}/${ano}`}
                    details={`${categoryName} · ${bankName}`}
                    amountText={`${prefix} ${formattedAmount}`}
                    amountColor={amountColor}
                    divider={index < displayedTransactions.length - 1}
                    onEdit={() => openEditModal(t)}
                    onToggleStatus={() => handleToggleStatus(t.id, t.status)}
                    onDelete={() => handleDelete(t.id)}
                  />
                );
              }

              return (
                <React.Fragment key={t.id || index}>
                  
                  {/* A linha entre os itens é a borda do próprio item (divider): um <Divider> dentro
                      da lista vira um <li role="separator">, que não é item de lista. */}
                  <ListItem
                    disableGutters
                    divider={index < displayedTransactions.length - 1}
                    sx={{ py: 1 }}
                    secondaryAction={
                      <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.5 }}>
                        <IconButton 
                          edge="end" 
                          color="primary" 
                          onClick={() => openEditModal(t)}
                          title="Editar transação"
                          aria-label={`Editar ${description}`}
                          size="small"
                        >
                          <EditIcon fontSize="small" />
                        </IconButton>
                        <Switch
                          edge="end"
                          checked={t.status === 1}
                          onChange={() => handleToggleStatus(t.id, t.status)}
                          color="primary"
                          title={t.status === 1 ? "Marcar como pendente" : "Marcar como efetuada"}
                          /* slotProps.input substitui as propriedades internas do <input>: o role precisa vir junto. */
                          slotProps={{ input: { role: 'switch', 'aria-label': `Transação efetuada: ${description}` } }}
                        />
                        <IconButton 
                          edge="end" 
                          color="error" 
                          onClick={() => handleDelete(t.id)}
                          title="Excluir transação"
                          aria-label={`Excluir ${description}`}
                          size="small"
                        >
                          <DeleteOutline fontSize="small" />
                        </IconButton>
                      </Box>
                    }
                  >
                    <Box sx={{ mr: 2, display: 'flex', alignItems: 'center' }} title={t.status === 1 ? "Efetuada" : "Pendente"}>
                      {t.status === 1 ? (
                        <CheckCircle color="success" fontSize="small" />
                      ) : (
                        <AccessTime color="action" fontSize="small" />
                      )}
                    </Box>

                    <ListItemText
                      primary={`${dia}/${mes}/${ano} - ${description}`}
                      secondary={
                        <>
                          <Typography component="span" variant="body2" color="text.primary" sx={{ display: 'block' }}>
                            Tipo: {t.transactionType === 'receita' ? 'Receita' : 'Despesa'}
                          </Typography>
                          <Typography component="span" variant="body2" color="text.secondary" sx={{ display: 'block' }}>
                            Categoria: {categoryName}
                          </Typography>
                          <Typography component="span" variant="body2" color="text.secondary" sx={{ display: 'block' }}>
                            Banco: {bankName}
                          </Typography>
                        </>
                      }
                    />
                    <Typography variant="subtitle1" component="p" sx={{ color: amountColor, fontWeight: 600, mr: 4 }}>
                      {`${prefix} ${formattedAmount}`}
                    </Typography>
                  </ListItem>
                </React.Fragment>
              );
            })}
          </List>
        )}
      </Paper>

      <ResponsiveDialog open={isModalOpen} onClose={closeTransactionModal} fullWidth maxWidth="sm">
        <Box component="form" onSubmit={handleSubmit(onSubmit)}>
          <DialogTitle>Nova Transação</DialogTitle>
          <DialogContent dividers>
            <TextField
              select
              label="Tipo"
              fullWidth
              margin="normal"
              defaultValue="receita"
              {...register('tipo', {
                required: 'Selecione o tipo de transação'
              })}
              error={Boolean(errors.tipo)}
              helperText={errors.tipo?.message}
            >
              <MenuItem value="receita">Receita</MenuItem>
              <MenuItem value="despesa">Despesa</MenuItem>
            </TextField>

            <TextField
              label="Valor"
              type="number"
              fullWidth
              margin="normal"
              inputProps={{ step: '0.01', min: '0.01', inputMode: 'decimal' }}
              {...register('valor', {
                required: 'Por favor, preencha o valor',
                min: {
                  value: 0.01,
                  message: 'O valor deve ser maior que zero'
                },
                validate: {
                  isPositive: (value) =>
                    parseFloat(value) > 0 || 'O valor deve ser maior que zero'
                }
              })}
              error={Boolean(errors.valor)}
              helperText={errors.valor?.message}
            />

            <TextField
              label="Data"
              type="date"
              fullWidth
              margin="normal"
              InputLabelProps={{ shrink: true }}
              {...register('data', {
                required: 'Por favor, selecione uma data'
              })}
              error={Boolean(errors.data)}
              helperText={errors.data?.message}
            />

            <TextField
              label="Descrição"
              fullWidth
              margin="normal"
              placeholder="Descrição da transação"
              {...register('descricao', {
                required: 'Por favor, preencha a descrição',
                minLength: {
                  value: 3,
                  message: 'A descrição deve ter pelo menos 3 caracteres'
                }
              })}
              error={Boolean(errors.descricao)}
              helperText={errors.descricao?.message}
            />

      <TextField
              select
              label="Status"
              fullWidth
              margin="normal"
              defaultValue={1}
              {...register('status', { required: true })}
            >
              <MenuItem value={1}>Efetuada</MenuItem>
              <MenuItem value={0}>Pendente</MenuItem>
            </TextField>

            <Controller
              name="categoryId"
              control={control}
              rules={{ required: 'Selecione a categoria da transação' }}
              defaultValue={''}
              render={({ field, fieldState }) => (
                <TextField
                  {...field}
                  select
                  label="Categoria"
                  fullWidth
                  margin="normal"
                  error={Boolean(fieldState.error)}
                  helperText={fieldState.error?.message}
                >
                  {categories && categories.length > 0 ? (
                    categories.map((c) => (
                      <MenuItem key={c.id} value={c.id}>
                        {c.name}
                      </MenuItem>
                    ))
                  ) : (
                    <MenuItem disabled>Nenhuma categoria</MenuItem>
                  )}
                </TextField>
              )}
            />

            <Controller
              name="bankId"
              control={control}
              defaultValue={''}
              render={({ field, fieldState }) => (
                <TextField
                  {...field}
                  select
                  label="Banco"
                  fullWidth
                  margin="normal"
                  error={Boolean(fieldState.error)}
                  helperText={fieldState.error?.message}
                >
                  {banks && banks.length > 0 ? (
                    banks
                    .filter(b => b.isActive)
                    .map((b) => (
                      <MenuItem key={b.id} value={b.id}>
                        {b.name}
                      </MenuItem>
                    ))
                  ) : (
                    <MenuItem disabled>Nenhum Banco cadastrado</MenuItem>
                  )}
                </TextField>
              )}
            />

          </DialogContent>
          <DialogActions>
            <Button onClick={closeTransactionModal} color="inherit">
              Cancelar
            </Button>
            <Button type="submit" variant="contained" disabled={isSubmitting}>
              {isSubmitting ? 'Salvando...' : 'Salvar Transação'}
            </Button>
          </DialogActions>
        </Box>
      </ResponsiveDialog>

      <ResponsiveDialog open={isEditModalOpen} onClose={closeEditModal} fullWidth maxWidth="sm">
        <Box component="form" onSubmit={editHandleSubmit(onEditSubmit)}>
          <DialogTitle>Editar Transação</DialogTitle>
          <DialogContent dividers>
            <Controller
              name="tipo"
              control={editControl}
              defaultValue="despesa"
              rules={{ required: 'Selecione o tipo de transação' }}
              render={({ field, fieldState }) => (
                <TextField
                  {...field}
                  select
                  label="Tipo"
                  fullWidth
                  margin="normal"
                  error={Boolean(fieldState.error)}
                  helperText={fieldState.error?.message}
                >
                  <MenuItem value="receita">Receita</MenuItem>
                  <MenuItem value="despesa">Despesa</MenuItem>
                </TextField>
              )}
            />

            <TextField
              label="Descrição"
              fullWidth
              margin="normal"
              placeholder="Descrição da transação"
              {...editRegister('descricao', {
                required: 'Por favor, preencha a descrição',
                minLength: {
                  value: 3,
                  message: 'A descrição deve ter pelo menos 3 caracteres'
                }
              })}
              error={Boolean(editErrors.descricao)}
              helperText={editErrors.descricao?.message}
            />

            <TextField
              label="Valor"
              type="number"
              fullWidth
              margin="normal"
              inputProps={{ step: '0.01', min: '0.01', inputMode: 'decimal' }}
              {...editRegister('valor', {
                required: 'Por favor, preencha o valor',
                min: {
                  value: 0.01,
                  message: 'O valor deve ser maior que zero'
                }
              })}
              error={Boolean(editErrors.valor)}
              helperText={editErrors.valor?.message}
            />

            <TextField
              label="Data"
              type="date"
              fullWidth
              margin="normal"
              InputLabelProps={{ shrink: true }}
              {...editRegister('data', {
                required: 'Por favor, selecione uma data'
              })}
              error={Boolean(editErrors.data)}
              helperText={editErrors.data?.message}
            />

            <Controller
              name="categoryId"
              control={editControl}
              rules={{ required: 'Selecione a categoria' }}
              render={({ field, fieldState }) => (
                <TextField
                  {...field}
                  select
                  label="Categoria"
                  fullWidth
                  margin="normal"
                  error={Boolean(fieldState.error)}
                  helperText={fieldState.error?.message}
                >
                  {categories && categories.length > 0 ? (
                    categories.map((c) => (
                      <MenuItem key={c.id} value={c.id}>
                        {c.name}
                      </MenuItem>
                    ))
                  ) : (
                    <MenuItem disabled>Nenhuma categoria</MenuItem>
                  )}
                </TextField>
              )}
            />

            <Controller
              name="bankId"
              control={editControl}
              defaultValue={''}
              render={({ field, fieldState }) => (
                <TextField
                  {...field}
                  select
                  label="Banco"
                  fullWidth
                  margin="normal"
                  error={Boolean(fieldState.error)}
                  helperText={fieldState.error?.message}
                  // Mostra "Nenhum (sem banco)" quando o valor é vazio, em vez de um campo em branco.
                  SelectProps={{ displayEmpty: true }}
                  InputLabelProps={{ shrink: true }}
                >
                  {/* Antes não havia como tirar o banco de uma transação. */}
                  <MenuItem value="">Nenhum (sem banco)</MenuItem>
                  {(banks || [])
                    // Bancos inativos não aparecem para escolha, exceto o atual desta transação.
                    .filter((b) => b.isActive || b.id === editingTransaction?.bankId)
                    .map((b) => (
                      <MenuItem key={b.id} value={b.id}>
                        {b.isActive ? b.name : `${b.name} (inativo)`}
                      </MenuItem>
                    ))}
                </TextField>
              )}
            />

            <Controller
              name="status"
              control={editControl}
              defaultValue={1}
              render={({ field }) => (
                <TextField {...field} select label="Status" fullWidth margin="normal">
                  <MenuItem value={1}>Efetuada</MenuItem>
                  <MenuItem value={0}>Pendente</MenuItem>
                </TextField>
              )}
            />
          </DialogContent>
          <DialogActions>
            <Button onClick={closeEditModal} color="inherit">
              Cancelar
            </Button>
            <Button type="submit" variant="contained" disabled={editIsSubmitting}>
              {editIsSubmitting ? 'Atualizando...' : 'Atualizar Transação'}
            </Button>
          </DialogActions>
        </Box>
      </ResponsiveDialog>

      <ImportModal
        open={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        banks={banks}
        onImportSuccess={loadTransactions}
      />

      {/* Celular: espaço no fim da tela, para a última transação rolar acima do botão "+". */}
      {isMobile && <Box aria-hidden="true" sx={{ height: 88 }} />}

      {/* Celular: lançar uma transação pelo botão "+", acima da barra de navegação. */}
      {isMobile && (
        <Fab
          color="secondary"
          aria-label="Adicionar transação"
          onClick={openTransactionModal}
          sx={{ position: 'fixed', right: 16, bottom: 'calc(80px + env(safe-area-inset-bottom))', zIndex: (theme) => theme.zIndex.appBar + 1 }}
        >
          <AddIcon />
        </Fab>
      )}
    </Container>
  );
}