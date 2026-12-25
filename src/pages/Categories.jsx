import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Container from '@mui/material/Container';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import ResponsiveDialog from '../components/ResponsiveDialog';
import Add from '@mui/icons-material/Add';
import ArrowBack from '@mui/icons-material/ArrowBack';
import CategoryIcon from '@mui/icons-material/Category';
import Delete from '@mui/icons-material/Delete';
import Edit from '@mui/icons-material/Edit';
import { useAuth } from '../context/AuthContext';
import { contar } from '../core/text';
import { categoryService } from '../services/CategoryService';
import { transactionService } from '../services/TransactionService';
import React from 'react';

/**
 * Categorias: as 8 padrão (iguais para todos, não podem ser alteradas) e as
 * criadas pela pessoa, que podem ser renomeadas e excluídas.
 */
export default function Categories() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [categories, setCategories] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [newName, setNewName] = useState('');
  const [message, setMessage] = useState(null);
  const [renaming, setRenaming] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const loadData = async () => {
    try {
      const [cats, txs] = await Promise.all([categoryService.listCategories(), transactionService.listTransactions()]);
      setCategories(Array.isArray(cats) ? cats : []);
      setTransactions(Array.isArray(txs) ? txs : []);
    } catch (error) {
      console.error('Erro ao carregar categorias', error);
    }
  };

  useEffect(() => {
    if (user?.id) loadData();
  }, [user]);

  const usageOf = (category) => transactions.filter((t) => t.categoryId === category.id).length;
  const own = categories.filter((c) => !c.isDefault);
  const defaults = categories.filter((c) => c.isDefault);

  const handleAdd = async (event) => {
    event.preventDefault();
    const result = await categoryService.addCategory({ name: newName });
    setMessage({ severity: result.success ? 'success' : 'error', text: result.message });
    if (result.success) {
      setNewName('');
      await loadData();
    }
  };

  const handleDone = async (text) => {
    setRenaming(null);
    setDeleting(null);
    setMessage({ severity: 'success', text });
    await loadData();
  };

  const renderItem = (category, index, editable) => {
    const count = usageOf(category);
    return (
      <React.Fragment key={category.id}>
        <ListItem
          divider
          sx={{ py: 1.5, pr: editable ? 14 : 2, '&:last-of-type': { borderBottom: 'none' } }}
          secondaryAction={
            editable ? (
              <Stack direction="row" spacing={1}>
                <Tooltip title="Renomear categoria">
                  <IconButton aria-label={`Renomear ${category.name}`} onClick={() => setRenaming(category)}>
                    <Edit />
                  </IconButton>
                </Tooltip>
                <Tooltip title="Excluir categoria">
                  <IconButton aria-label={`Excluir ${category.name}`} color="error" onClick={() => setDeleting(category)}>
                    <Delete />
                  </IconButton>
                </Tooltip>
              </Stack>
            ) : (
              <Chip label="Padrão" size="small" variant="outlined" />
            )
          }
        >
          <ListItemText primary={category.name} secondary={contar(count, 'transação', 'transações')} />
        </ListItem>
      </React.Fragment>
    );
  };

  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Box mb={4}>
        <Stack direction="row" spacing={1} alignItems="center">
          <CategoryIcon color="primary" fontSize="large" />
          <Typography variant="h4" component="h1" fontWeight={600}>
            Categorias
          </Typography>
        </Stack>
        <Typography variant="body1" color="text.secondary">
          Crie categorias próprias além das padrão. Elas aparecem nas transações, nos gráficos e na importação.
        </Typography>
      </Box>

      {message && (
        <Alert severity={message.severity} sx={{ mb: 2 }} onClose={() => setMessage(null)}>
          {message.text}
        </Alert>
      )}

      <Paper elevation={2} sx={{ p: 2, mb: 3 }}>
        <Stack component="form" onSubmit={handleAdd} direction="row" spacing={2} alignItems="flex-start" sx={{ m: 0 }}>
          <TextField
            label="Nova categoria"
            helperText="Ex.: Pets, Educação, Viagem"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            size="small"
            sx={{ flex: 1 }}
            inputProps={{ maxLength: 50 }}
          />
          <Button type="submit" variant="contained" startIcon={<Add />} disabled={!newName.trim()} sx={{ flexShrink: 0, height: 40 }}>
            Adicionar
          </Button>
        </Stack>
      </Paper>

      <Typography variant="h6" component="h2" gutterBottom>
        Minhas categorias
      </Typography>
      <Paper elevation={2} sx={{ mb: 3 }}>
        <List disablePadding>
          {own.map((c, i) => renderItem(c, i, true))}
        </List>
        {own.length === 0 && (
          <Box p={3} textAlign="center">
            <Typography color="text.secondary">Você ainda não criou nenhuma categoria.</Typography>
          </Box>
        )}
      </Paper>

      <Typography variant="h6" component="h2" gutterBottom>
        Categorias padrão
      </Typography>
      <Paper elevation={2}>
        <List disablePadding>{defaults.map((c, i) => renderItem(c, i, false))}</List>
      </Paper>

      <Box mt={3}>
        <Button variant="text" startIcon={<ArrowBack />} onClick={() => navigate('/home')}>
          Voltar para o início
        </Button>
      </Box>

      {renaming && <RenameDialog category={renaming} onClose={() => setRenaming(null)} onDone={handleDone} />}
      {deleting && (
        <DeleteDialog
          category={deleting}
          categories={categories}
          inUse={usageOf(deleting)}
          onClose={() => setDeleting(null)}
          onDone={handleDone}
        />
      )}
    </Container>
  );
}

function RenameDialog({ category, onClose, onDone }) {
  const [name, setName] = useState(category.name);
  const [error, setError] = useState('');

  const save = async (event) => {
    event.preventDefault();
    const result = await categoryService.renameCategory(category.id, name);
    if (result.success) onDone(result.message);
    else setError(result.message);
  };

  return (
    <ResponsiveDialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Renomear Categoria</DialogTitle>
      <form onSubmit={save} noValidate>
        <DialogContent dividers>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          <TextField label="Nome" fullWidth value={name} onChange={(e) => setName(e.target.value)} inputProps={{ maxLength: 50 }} autoFocus />
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={onClose} color="inherit">Cancelar</Button>
          <Button type="submit" variant="contained" disabled={!name.trim()}>Salvar</Button>
        </DialogActions>
      </form>
    </ResponsiveDialog>
  );
}

/** Excluir uma categoria. Com transações, a pessoa escolhe para qual categoria movê-las. */
function DeleteDialog({ category, categories, inUse, onClose, onDone }) {
  const others = categories.filter((c) => c.id !== category.id);
  const [replacementId, setReplacementId] = useState('');
  const [error, setError] = useState('');

  const confirm = async () => {
    const result = await categoryService.deleteCategory(category.id, inUse ? replacementId : undefined);
    if (result.success) onDone(result.message);
    else setError(result.message);
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Excluir "{category.name}"?</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {inUse === 0 ? (
          <Typography>Esta categoria não tem transações.</Typography>
        ) : (
          <>
            <Typography gutterBottom>
              Esta categoria tem <strong>{contar(inUse, 'transação', 'transações')}</strong>. Para qual categoria elas devem ir?
            </Typography>
            <TextField
              select
              fullWidth
              label="Mover transações para"
              value={replacementId}
              onChange={(e) => setReplacementId(e.target.value)}
              margin="normal"
            >
              {others.map((c) => (
                <MenuItem key={c.id} value={c.id}>
                  {c.name}
                </MenuItem>
              ))}
            </TextField>
          </>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose} color="inherit">Cancelar</Button>
        <Button onClick={confirm} variant="contained" color="error" disabled={inUse > 0 && !replacementId}>
          Excluir Categoria
        </Button>
      </DialogActions>
    </Dialog>
  );
}
