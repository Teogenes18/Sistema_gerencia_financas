import { forwardRef } from 'react';
import InputAdornment from '@mui/material/InputAdornment';
import TextField from '@mui/material/TextField';
import { parseMoneyInput } from '../core/money';

/**
 * Campo de valor em reais, no jeito brasileiro: aceita "1.250,00", "1250,5" e "1250.50".
 *
 * Não é um campo numérico do navegador (type="number"): nele, "1.250,00" virava 1,25 sem
 * aviso. O texto é convertido com parseMoneyInput (src/core/money.js) só ao salvar. No
 * celular, inputMode="decimal" abre o teclado numérico com vírgula.
 *
 * Aceita as props do TextField e o register do react-hook-form.
 */
const MoneyField = forwardRef(function MoneyField({ slotProps, ...props }, ref) {
  return (
    <TextField
      placeholder="0,00"
      autoComplete="off"
      {...props}
      ref={ref}
      type="text"
      slotProps={{
        ...slotProps,
        input: { startAdornment: <InputAdornment position="start">R$</InputAdornment>, ...slotProps?.input },
        htmlInput: { inputMode: 'decimal', ...slotProps?.htmlInput }
      }}
    />
  );
});

/** Regras do react-hook-form para um valor de transação: maior que zero. */
export const positiveMoneyRules = {
  required: 'Por favor, preencha o valor',
  validate: (value) => {
    const amount = parseMoneyInput(value);
    if (amount === null) return 'Valor inválido. Use, por exemplo, 1.250,00';
    return amount > 0 || 'O valor deve ser maior que zero';
  }
};

/** Regras para um saldo: pode ser zero ou negativo. */
export const balanceMoneyRules = {
  required: 'Saldo obrigatório',
  validate: (value) => parseMoneyInput(value) !== null || 'Valor inválido. Use, por exemplo, 1.250,00'
};

export default MoneyField;
