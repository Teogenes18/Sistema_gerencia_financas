import { useState, useEffect, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Container from '@mui/material/Container';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import Switch from '@mui/material/Switch';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import MenuItem from '@mui/material/MenuItem';
import RadioGroup from '@mui/material/RadioGroup';
import Radio from '@mui/material/Radio';
import FormControlLabel from '@mui/material/FormControlLabel';
import ResponsiveDialog from '../components/ResponsiveDialog';
import MoneyField, { balanceMoneyRules } from '../components/MoneyField';
import { parseMoneyInput, formatMoneyInput } from '../core/money';
import { usePreferences } from '../context/PreferencesContext';
import ArrowBack from '@mui/icons-material/ArrowBack';
import Savings from '@mui/icons-material/Savings';
import Add from '@mui/icons-material/Add';
import Edit from '@mui/icons-material/Edit';
import Delete from '@mui/icons-material/Delete';
import { useAuth } from '../context/AuthContext';
import { contar } from '../core/text';
import { bankService } from '../services/BankService';
import { transactionService } from '../services/TransactionService';
import { bankBalance } from '../core/balance';
import React from 'react';

export default function Bank() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [banks, setBanks] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [apiMessage, setApiMessage] = useState('');
  const [messageSeverity, setMessageSeverity] = useState('success');
  // Mensagens de ações feitas fora das janelas (ativar, editar, excluir).
  const [pageMessage, setPageMessage] = useState(null);
  const [editingBank, setEditingBank] = useState(null);
  const [deletingBank, setDeletingBank] = useState(null);

  const { register, handleSubmit, formState: { errors, isSubmitting }, reset } = useForm();

  useEffect(() => {
    if (user?.id) {
      loadData();
    }
  }, [user]);

  const loadData = async () => {
    await Promise.all([loadBanks(), loadTransactions()]);
  };

  const loadBanks = async () => {
    try {
      const result = await bankService.listBanks();
      setBanks(result || []);
    } catch (error) {
      console.error("Erro ao carregar bancos", error);
    }
  };

  const loadTransactions = async () => {
    try {
      const data = await transactionService.listTransactions();
      setTransactions(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Erro ao carregar transações", error);
    }
  };

  // Saldo calculado em centavos pelo core compartilhado (src/core/balance.js).
  const getBankCurrentBalance = (bank) => bankBalance(bank, transactions);

  // Antes, a mensagem de ativar/desativar ia para a janela de cadastro, que está fechada.
  const handleToggleStatus = async (id) => {
    try {
      const result = await bankService.setBankStatus(id);
      setPageMessage({ severity: result.success ? 'success' : 'error', text: result.message || 'Erro ao alterar status' });
      if (result.success) await loadBanks();
    } catch (error) {
      console.error('Erro ao alterar status:', error);
      setPageMessage({ severity: 'error', text: 'Erro ao alterar status do banco' });
    }
  };

  const usageOf = (bank) => transactions.filter((t) => t.bankId === bank.id).length;

  const handleSaved = async (message) => {
    setEditingBank(null);
    setDeletingBank(null);
    setPageMessage({ severity: 'success', text: message });
    await loadData();
  };

  const handleOpenModal = () => {
    setApiMessage('');
    reset();
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
  };

  const onSubmit = async (data) => {
    try {
      setApiMessage('');
      const result = await bankService.addBank({
        nome: data.nome.trim(),
        saldo: parseMoneyInput(data.saldo)
      });

      if (result.success) {
        setApiMessage('Banco cadastrado com sucesso!');
        setMessageSeverity('success');
        reset();
        loadBanks();
        setTimeout(() => {
          setIsModalOpen(false);
          setApiMessage('');
        }, 1500);
      } else {
        setApiMessage(result.message || 'Não foi possível cadastrar o banco.');
        setMessageSeverity('error');
      }
    } catch (error) {
      console.error(error);
      setMessageSeverity('error');
      setApiMessage('Erro ao cadastrar banco.');
    }
  };

  // Com "esconder valores" ligado (o olho da tela inicial), os saldos aparecem como R$ •••••.
  const { money } = usePreferences();

  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" mb={4}>
        <Box>
          <Stack direction="row" spacing={1} alignItems="center">
            <Savings color="primary" fontSize="large" />
            <Typography variant="h4" component="h1" fontWeight={600}>
              Meus Bancos
            </Typography>
          </Stack>
          <Typography variant="body1" color="text.secondary">
            Gerencie seus bancos e acompanhe os saldos atualizados.
          </Typography>
        </Box>
        <Button 
          variant="contained" 
          startIcon={<Add />} 
          onClick={handleOpenModal}
          size="large"
        >
          Novo Banco
        </Button>
      </Stack>

      {pageMessage && (
        <Alert severity={pageMessage.severity} sx={{ mb: 2 }} onClose={() => setPageMessage(null)}>
          {pageMessage.text}
        </Alert>
      )}

      <Paper elevation={2}>
        <List disablePadding>
          {banks.map((bank, index) => {
            const currentBalance = getBankCurrentBalance(bank);
            const isPositive = currentBalance >= 0;

            return (
              <React.Fragment key={bank.id}>
                
                <ListItem
                  divider={index < banks.length - 1}
                  sx={{ py: 2, pr: 30 }}
                  secondaryAction={
                    <Stack direction="row" alignItems="center" spacing={1}>
                      <Tooltip title="Editar banco">
                        <IconButton aria-label={`Editar ${bank.name}`} onClick={() => setEditingBank(bank)}>
                          <Edit />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Excluir banco">
                        <IconButton aria-label={`Excluir ${bank.name}`} color="error" onClick={() => setDeletingBank(bank)}>
                          <Delete />
                        </IconButton>
                      </Tooltip>
                      <Typography variant="caption" color="text.secondary">
                        {bank.isActive ? 'Ativa' : 'Inativa'}
                      </Typography>
                      <Switch
                        edge="end"
                        onChange={() => handleToggleStatus(bank.id)}
                        checked={Boolean(bank.isActive)}
                        color="success"
                        slotProps={{ input: { role: 'switch', 'aria-label': `Banco ativo: ${bank.name}` } }}
                      />
                    </Stack>
                  }
                >
                  <ListItemText
                    primary={
                      <Typography variant="h6" component="p" color={bank.isActive ? 'text.primary' : 'text.secondary'}>
                        {bank.name}
                      </Typography>
                    }
                    secondaryTypographyProps={{ component: 'div' }}
                    secondary={
                      <Stack direction="column" spacing={0.5} mt={0.5} sx={{ color: bank.isActive ? 'text.primary' : 'text.secondary' }}>
                        <Typography variant="body2" component="span">
                          Saldo Inicial: {money(bank.balance)}
                        </Typography>
                        <Stack direction="row" alignItems="center" spacing={1}>
                          <Typography variant="body2" component="span" fontWeight="bold">
                            Saldo Atual:
                          </Typography>
                          <Chip
                            label={money(currentBalance)} 
                            color={isPositive ? "success" : "error"} 
                            size="small" 
                            variant={bank.isActive ? "filled" : "outlined"}
                          />
                        </Stack>
                      </Stack>
                    }
                  />
                </ListItem>
              </React.Fragment>
            );
          })}
        </List>
        {banks.length === 0 && (
          <Box p={4} textAlign="center">
            <Typography color="text.secondary">
              Você ainda não cadastrou nenhum banco. Use o botão "Novo Banco" para começar.
            </Typography>
          </Box>
        )}
      </Paper>

      <Box mt={3}>
        <Button variant="text" startIcon={<ArrowBack />} onClick={() => navigate('/home')}>
          Voltar para o início
        </Button>
      </Box>

      {editingBank && <EditBankDialog bank={editingBank} onClose={() => setEditingBank(null)} onSaved={handleSaved} />}
      {deletingBank && (
        <DeleteBankDialog
          bank={deletingBank}
          banks={banks}
          inUse={usageOf(deletingBank)}
          onClose={() => setDeletingBank(null)}
          onDeleted={handleSaved}
        />
      )}

      <ResponsiveDialog open={isModalOpen} onClose={handleCloseModal} fullWidth maxWidth="sm">
        <DialogTitle>Cadastrar Novo Banco</DialogTitle>
        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <DialogContent dividers>
            {apiMessage && (
              <Alert severity={messageSeverity} sx={{ mb: 2 }}>
                {apiMessage}
              </Alert>
            )}
            
            <TextField
              label="Nome do Banco"
              placeholder="Ex: Nubank, Itaú, Carteira..."
              fullWidth
              margin="normal"
              {...register('nome', { 
                required: 'O nome é obrigatório', 
                minLength: { value: 2, message: 'Mínimo 2 caracteres' } 
              })}
              error={Boolean(errors.nome)}
              helperText={errors.nome?.message}
            />
            <MoneyField
              label="Saldo Inicial"
              fullWidth
              margin="normal"
              {...register('saldo', balanceMoneyRules)}
              error={Boolean(errors.saldo)}
              helperText={errors.saldo?.message || 'Quanto havia no banco antes de você começar a lançar aqui. Pode ser 0.'}
            />
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={handleCloseModal} color="inherit">
              Cancelar
            </Button>
            <Button type="submit" variant="contained" disabled={isSubmitting}>
              {isSubmitting ? 'Salvando...' : 'Salvar banco'}
            </Button>
          </DialogActions>
        </form>
      </ResponsiveDialog>
    </Container>
  );
}

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** Editar nome e saldo inicial. */
function EditBankDialog({ bank, onClose, onSaved }) {
  const [nome, setNome] = useState(bank.name);
  const [saldo, setSaldo] = useState(formatMoneyInput(bank.balance));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async (event) => {
    event.preventDefault();
    const valor = parseMoneyInput(saldo);
    if (valor === null) {
      setError('Saldo inválido. Use, por exemplo, 1.250,00');
      return;
    }
    setSaving(true);
    try {
      const result = await bankService.updateBank(bank.id, { nome, saldo: valor });
      if (result.success) onSaved(result.message);
      else setError(result.message || 'Não foi possível salvar.');
    } catch (err) {
      console.error(err);
      setError('Erro ao salvar o banco.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ResponsiveDialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Editar Banco</DialogTitle>
      <form onSubmit={save} noValidate>
        <DialogContent dividers>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          <TextField label="Nome do Banco" fullWidth margin="normal" value={nome} onChange={(e) => setNome(e.target.value)} />
          <MoneyField
            label="Saldo Inicial"
            fullWidth
            margin="normal"
            value={saldo}
            onChange={(e) => setSaldo(e.target.value)}
            helperText="O saldo atual é o saldo inicial mais as transações efetuadas neste banco."
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={onClose} color="inherit">Cancelar</Button>
          <Button type="submit" variant="contained" disabled={saving}>{saving ? 'Salvando...' : 'Salvar Alterações'}</Button>
        </DialogActions>
      </form>
    </ResponsiveDialog>
  );
}

/**
 * Excluir um banco. Se houver transações nele, a pessoa escolhe se vão para
 * outro banco ou ficam sem banco; a troca e a exclusão acontecem juntas.
 */
function DeleteBankDialog({ bank, banks, inUse, onClose, onDeleted }) {
  const others = banks.filter((b) => b.id !== bank.id);
  const [action, setAction] = useState(others.length ? 'move' : 'unlink');
  const [targetBankId, setTargetBankId] = useState(others[0]?.id || '');
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);

  const confirm = async () => {
    setDeleting(true);
    try {
      const options = inUse ? (action === 'move' ? { transactions: 'move', targetBankId } : { transactions: 'unlink' }) : {};
      const result = await bankService.deleteBank(bank.id, options);
      if (result.success) onDeleted(result.message);
      else setError(result.message || 'Não foi possível excluir.');
    } catch (err) {
      console.error(err);
      setError('Erro ao excluir o banco.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Excluir "{bank.name}"?</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {inUse === 0 ? (
          <Typography>Este banco não tem transações.</Typography>
        ) : (
          <>
            <Typography gutterBottom>
              Este banco tem <strong>{contar(inUse, 'transação', 'transações')}</strong>. O que fazer com elas?
            </Typography>
            <RadioGroup value={action} onChange={(e) => setAction(e.target.value)}>
              <FormControlLabel value="move" control={<Radio />} label="Mover para outro banco" disabled={others.length === 0} />
              {action === 'move' && (
                <TextField
                  select
                  label="Banco de destino"
                  value={targetBankId}
                  onChange={(e) => setTargetBankId(e.target.value)}
                  sx={{ ml: 4, mb: 1 }}
                >
                  {others.map((b) => (
                    <MenuItem key={b.id} value={b.id}>
                      {b.isActive ? b.name : `${b.name} (inativo)`}
                    </MenuItem>
                  ))}
                </TextField>
              )}
              <FormControlLabel value="unlink" control={<Radio />} label="Deixar as transações sem banco" />
            </RadioGroup>
          </>
        )}
        {bank.isActive && Number(bank.balance) !== 0 && (
          <Alert severity="info" sx={{ mt: 2 }}>
            O saldo inicial de {brl.format(bank.balance)} deixa de contar no saldo total.
          </Alert>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose} color="inherit">Cancelar</Button>
        <Button onClick={confirm} variant="contained" color="error" disabled={deleting || (inUse > 0 && action === 'move' && !targetBankId)}>
          {deleting ? 'Excluindo...' : 'Excluir Banco'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
