import { Controller } from 'react-hook-form';
import Box from '@mui/material/Box';
import FormHelperText from '@mui/material/FormHelperText';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import TrendingDown from '@mui/icons-material/TrendingDown';
import TrendingUp from '@mui/icons-material/TrendingUp';
import MoneyField, { positiveMoneyRules } from './MoneyField';

/**
 * Os campos de uma transação, iguais em "Nova" e "Editar" (antes eram duas cópias, com
 * os campos em ordens diferentes).
 *
 * O tipo é escolhido em dois botões grandes, Despesa e Receita, e não numa lista: no
 * teste simulado, uma despesa foi lançada como receita porque a lista já vinha em
 * "Receita" e ninguém repara nela.
 *
 * @param {{ control, register, errors, categories: object[], banks: object[], currentBankId?: string }} props
 */
export default function TransactionFields({ control, register, errors, categories, banks, currentBankId }) {
  // Bancos inativos não aparecem para escolha, exceto o atual da transação editada.
  const bankOptions = (banks || []).filter((b) => b.isActive || (currentBankId && b.id === currentBankId));

  return (
    <>
      <Controller
        name="tipo"
        control={control}
        rules={{ required: 'Escolha se é uma despesa ou uma receita' }}
        render={({ field, fieldState }) => (
          <Box sx={{ mt: 1, mb: 1 }}>
            <Typography id="tipo-da-transacao" variant="body2" color="text.secondary" sx={{ mb: 0.75 }}>
              Tipo
            </Typography>
            <ToggleButtonGroup
              exclusive
              fullWidth
              aria-labelledby="tipo-da-transacao"
              value={field.value || null}
              // Clicar no botão já escolhido não deixa a transação sem tipo.
              onChange={(_, value) => value && field.onChange(value)}
              onBlur={field.onBlur}
              ref={field.ref}
            >
              <ToggleButton
                value="despesa"
                sx={{ py: 1.25, gap: 1, '&.Mui-selected, &.Mui-selected:hover': { bgcolor: 'error.main', color: 'error.contrastText' } }}
              >
                <TrendingDown fontSize="small" aria-hidden /> Despesa
              </ToggleButton>
              <ToggleButton
                value="receita"
                sx={{ py: 1.25, gap: 1, '&.Mui-selected, &.Mui-selected:hover': { bgcolor: 'success.main', color: 'success.contrastText' } }}
              >
                <TrendingUp fontSize="small" aria-hidden /> Receita
              </ToggleButton>
            </ToggleButtonGroup>
            {fieldState.error && <FormHelperText error>{fieldState.error.message}</FormHelperText>}
          </Box>
        )}
      />

      <MoneyField
        label="Valor"
        fullWidth
        margin="normal"
        {...register('valor', positiveMoneyRules)}
        error={Boolean(errors.valor)}
        helperText={errors.valor?.message}
      />

      <TextField
        label="Descrição"
        fullWidth
        margin="normal"
        placeholder="Ex.: Mercado, Salário, Conta de luz"
        {...register('descricao', {
          required: 'Por favor, preencha a descrição',
          minLength: { value: 3, message: 'A descrição deve ter pelo menos 3 caracteres' }
        })}
        error={Boolean(errors.descricao)}
        helperText={errors.descricao?.message}
      />

      <TextField
        label="Data"
        type="date"
        fullWidth
        margin="normal"
        slotProps={{ inputLabel: { shrink: true } }}
        {...register('data', { required: 'Por favor, selecione uma data' })}
        error={Boolean(errors.data)}
        helperText={errors.data?.message}
      />

      <Controller
        name="categoryId"
        control={control}
        rules={{ required: 'Selecione a categoria da transação' }}
        render={({ field, fieldState }) => (
          <TextField
            {...field}
            value={field.value ?? ''}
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
        render={({ field }) => (
          <TextField
            {...field}
            value={field.value ?? ''}
            select
            label="Banco"
            fullWidth
            margin="normal"
            // Mostra "Nenhum (sem banco)" quando o valor é vazio, em vez de um campo em branco.
            slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
            helperText={bankOptions.length === 0 ? 'Cadastre os seus bancos na tela Bancos para acompanhar o saldo de cada um.' : undefined}
          >
            <MenuItem value="">Nenhum (sem banco)</MenuItem>
            {bankOptions.map((b) => (
              <MenuItem key={b.id} value={b.id}>
                {b.isActive ? b.name : `${b.name} (inativo)`}
              </MenuItem>
            ))}
          </TextField>
        )}
      />

      <Controller
        name="status"
        control={control}
        render={({ field }) => (
          <TextField
            {...field}
            value={field.value ?? 1}
            select
            label="Status"
            fullWidth
            margin="normal"
            helperText="Pendente: ainda não aconteceu (uma conta a pagar, por exemplo) e não entra no saldo."
          >
            <MenuItem value={1}>Efetuada</MenuItem>
            <MenuItem value={0}>Pendente</MenuItem>
          </TextField>
        )}
      />
    </>
  );
}
