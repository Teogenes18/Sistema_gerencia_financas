import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router';
import ArrowBack from '@mui/icons-material/ArrowBack';
import FileDownload from '@mui/icons-material/FileDownload';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Container from '@mui/material/Container';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Divider from '@mui/material/Divider';
import MenuItem from '@mui/material/MenuItem';
import Alert from '@mui/material/Alert';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { useAuth } from '../context/AuthContext';
import categoryService from '../services/CategoryService';
import transactionService from '../services/TransactionService';
import { expensesByCategory, pieSlices, sumValues, dailyTotals, cumulativeTotals } from '../core/reports';
import { formatDateBR } from '../core/statement';
import { useTheme } from '@mui/material/styles';
import { usePreferences } from '../context/PreferencesContext';
import { useIsMobile } from '../hooks/useIsMobile';
import { CHART_COLORS } from '../theme/tokens';

// Cores dos gráficos (claro e escuro) em src/theme/tokens.js: paleta categórica de 8 cores
// validada para daltonismo; com mais de 8 categorias, as menores se juntam em "Outros" (cinza).
// Receitas e despesas: verde e vermelho, como no extrato; as despesas também têm linha
// tracejada e barras com hachura, para quem não distingue as duas cores.

const formatDate = (dateObj) => {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export default function Charts() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const theme = useTheme();
  const isMobile = useIsMobile();
  const { mode, money, hideValues } = usePreferences();
  const colors = CHART_COLORS[mode] || CHART_COLORS.light;
  const paper = theme.palette.background.paper;
  // Na legenda, o texto fica na cor de texto; só o ícone ao lado leva a cor da série.
  // Legenda própria: a do Recharts dava ao ícone o nome "[object Object] legend icon" para
  // leitores de tela. Aqui o ícone é decorativo e o nome da série é texto comum.
  const legendContent = ({ payload }) => (
    <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 2 }}>
      {(payload || []).map((entry) => (
        <Box component="li" key={entry.value} sx={{ display: 'flex', alignItems: 'center', gap: 0.75, color: 'text.primary', fontSize: 14 }}>
          <svg width="14" height="14" aria-hidden="true" focusable="false">
            <rect width="14" height="14" rx="2" fill={entry.color} stroke={entry.payload?.stroke || entry.color} />
          </svg>
          {entry.value}
        </Box>
      ))}
    </Box>
  );
  const axisTick = { fontSize: 12, fill: theme.palette.text.secondary };
  const tooltipStyle = { backgroundColor: paper, borderColor: theme.palette.divider, color: theme.palette.text.primary, borderRadius: 12 };
  // Com "esconder valores", o eixo dos valores também não mostra os números.
  const valueTick = (value) => (hideValues ? '•••' : value);
  const [transactions, setTransactions] = useState([]);
  const [categories, setCategories] = useState([]);
  const [chartType, setChartType] = useState('bar');
  const [startDate, setStartDate] = useState(getFirstDayOfMonth());
  const [endDate, setEndDate] = useState(getTodayDate());
  const [startDateWarning, setStartDateWarning] = useState('');

  function getFirstDayOfMonth() {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    return `${year}-${month}-01`;
  }

  function getTodayDate() {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    if (!user?.id) return;
    try {
      const data = await transactionService.listTransactions();
      setTransactions(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Erro ao carregar transações', err);
    }

    try {
      const cats = await categoryService.listCategories();
      setCategories(Array.isArray(cats) ? cats : []);
    } catch (err) {
      console.error('Erro ao carregar categorias', err);
    }
  };

  // Dados dos gráficos calculados pelo core compartilhado (src/core/reports.js):
  // somas em centavos e datas comparadas como texto AAAA-MM-DD, sem fuso horário.
  const period = useMemo(() => ({ start: startDate, end: endDate }), [startDate, endDate]);
  const pieChartData = useMemo(() => pieSlices(expensesByCategory(transactions, period)), [transactions, period]);
  // A cor segue a categoria (ordem alfabética entre as exibidas), e não o tamanho da fatia.
  const pieColor = useMemo(() => {
    const named = pieChartData.filter((s) => !s.isOther).map((s) => s.name).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const byName = Object.fromEntries(named.map((name, i) => [name, colors.pie[i]]));
    return (slice) => (slice.isOther ? colors.other : byName[slice.name]);
  }, [pieChartData, colors]);
  const totalExpenses = useMemo(() => sumValues(pieChartData), [pieChartData]);
  const barChartData = useMemo(() => dailyTotals(transactions, period), [transactions, period]);
  const lineChartData = useMemo(() => cumulativeTotals(transactions, period), [transactions, period]);


  const exportPDF = async () => {
    const element = document.getElementById('chart-container');
    const canvas = await html2canvas(element, { scale: 2, backgroundColor: paper });
    const imgData = canvas.toDataURL('image/png');
    
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4'
    });

    const imgWidth = 190;
    const imgHeight = (canvas.height * imgWidth) / canvas.width;

    pdf.addImage(imgData, 'PNG', 10, 10, imgWidth, imgHeight);
    
    const today = new Date().toLocaleDateString('pt-BR');
    // Antes: new Date('2026-12-01') é meia-noite em UTC, que no Brasil ainda é 30/11.
    const periodStart = formatDateBR(startDate);
    const periodEnd = formatDateBR(endDate);
    pdf.setFontSize(10);
    pdf.text(`Período analisado: ${periodStart} a ${periodEnd}`, 10, imgHeight + 20);
    pdf.text(`Relatório gerado em: ${today}`, 10, imgHeight + 26);
    
    pdf.save(`relatorio-graficos-${startDate}-${endDate}.pdf`);
  };

  function getMinStartDate() {
    const today = new Date();
    const d = new Date(today.getFullYear(), today.getMonth() - 12, today.getDate());
    return formatDate(d);
  }

  const handleStartDateChange = (value) => {
    if (!value) {
      setStartDate(value);
      setStartDateWarning('');
      return;
    }
    const min = getMinStartDate();
    if (value < min) {
      setStartDate(min);
      setStartDateWarning(`A data inicial não pode ser anterior a 12 meses a partir de hoje. Ajustada para ${min}.`);
      setTimeout(() => setStartDateWarning(''), 4000);
    } else {
      if (endDate && value > endDate) {
        setEndDate(value);
      }
      setStartDate(value);
      setStartDateWarning('');
    }
  };

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" mb={4}>
        <Box>
          <Typography variant="h4" component="h1" fontWeight={600}>
            Painel de Gráficos
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Visualize a evolução das suas finanças
          </Typography>
        </Box>
        <Button variant="text" startIcon={<ArrowBack />} onClick={() => navigate('/home')}>
          Voltar
        </Button>
      </Stack>

      <Paper elevation={2} sx={{ p: { xs: 2, sm: 3 }, mb: 3 }}>
        {/* No celular, os campos ocupam a largura toda (antes ficavam espremidos à direita). */}
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ xs: 'stretch', md: 'flex-end' }}>
          <TextField
            select
            label="Tipo de Gráfico"
            value={chartType}
            onChange={(e) => setChartType(e.target.value)}
            margin="normal"
            sx={{ minWidth: 160 }}
          >
            <MenuItem value="bar">Gráfico de Barras</MenuItem>
            <MenuItem value="line">Gráfico de Linha</MenuItem>
            <MenuItem value="pie">Gráfico de Pizza</MenuItem>
          </TextField>

          {(() => {
            const minStart = getMinStartDate();
            return (
              <TextField
                label="Data Inicial"
                type="date"
                value={startDate}
                onChange={(e) => handleStartDateChange(e.target.value)}
                InputLabelProps={{ shrink: true }}
                inputProps={{ min: minStart }}
              />
            );
          })()}
           <TextField
             label="Data Final"
             type="date"
             value={endDate}
             onChange={(e) => setEndDate(e.target.value)}
             InputLabelProps={{ shrink: true }}
           />
          {startDateWarning && (
            <Alert severity="warning" sx={{ mt: 2 }}>
              {startDateWarning}
            </Alert>
          )}
          <Button
            variant="contained"
            startIcon={<FileDownload />}
            onClick={exportPDF}
            disabled={pieChartData.length === 0 && barChartData.length === 0}
          >
            Exportar PDF
          </Button>
        </Stack>
      </Paper>

      <Paper elevation={2} sx={{ p: 3 }} id="chart-container">

        {chartType === 'bar' && (
          <Box mb={6}>
            <Typography variant="h6" component="h2" mb={2}>Comparativo Diário: Receitas vs Despesas</Typography>
            {barChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height={300}>
                <BarChart 
                  data={barChartData} 
                  margin={{ top: 20, right: 30, left: 20, bottom: 5 }}
                  barGap={8} 
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={theme.palette.divider} />
                  <XAxis 
                    dataKey="date" 
                    tickFormatter={(val) => {
                      const [y, m, d] = val.split('-');
                      return `${d}/${m}`;
                    }}
                    tick={axisTick}
                  />
                  <YAxis tick={axisTick} tickFormatter={valueTick} />
                  <Tooltip 
                    contentStyle={tooltipStyle}
                    formatter={(value) => money(value)}
                    labelFormatter={formatDateBR}
                    cursor={{ fill: 'transparent' }}
                  />
                  <defs>
                    <pattern id="hachura-despesa" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">
                      <rect width="6" height="6" fill={colors.expense} />
                      <line x1="0" y1="0" x2="0" y2="6" stroke={paper} strokeWidth="2" />
                    </pattern>
                  </defs>
                  <Legend content={legendContent} />
                  <Bar dataKey="receita" fill={colors.income} name="Receitas" barSize={20} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="despesa" fill="url(#hachura-despesa)" stroke={colors.expense} name="Despesas" barSize={20} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <Typography color="text.secondary" textAlign="center">Sem dados para exibir o gráfico de evolução neste período.</Typography>
            )}
          </Box>
        )}

        {chartType === 'line' && (
          <Box mb={6}>
            <Typography variant="h6" component="h2" mb={2}>Receitas vs Despesas (Acumulado)</Typography>
            {lineChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height={300}>
                <LineChart data={lineChartData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={theme.palette.divider} />
                  <XAxis
                    dataKey="date"
                    tickFormatter={(val) => {
                      const [y, m, d] = val.split('-');
                      return `${d}/${m}`;
                    }}
                    tick={axisTick}
                  />
                  <YAxis tick={axisTick} tickFormatter={valueTick} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(value) => money(value)} labelFormatter={formatDateBR} />
                  <Legend content={legendContent} />
                  <Line type="monotone" dataKey="receita" stroke={colors.income} name="Receitas" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="despesa" stroke={colors.expense} name="Despesas" strokeWidth={2} strokeDasharray="6 4" dot={false} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <Typography color="text.secondary" textAlign="center">Sem dados para exibir o gráfico de evolução neste período.</Typography>
            )}
          </Box>
        )}

        {chartType === 'pie' && (
          <Box>
            <Typography variant="h6" component="h2" mb={2}>Gastos por Categoria (Total: {money(totalExpenses)})</Typography>
            {pieChartData.length > 0 ? (
              <Box sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row' }, alignItems: 'center' }}>
                {/* No celular, gráfico e lista ficam um embaixo do outro. Ali o flex: 1 mandaria na
                    altura (partindo de zero) e o gráfico sumia: por isso ele só vale lado a lado,
                    e no celular a altura é fixa. */}
                <Box data-testid="grafico-pizza" sx={{ flex: { md: 1 }, width: '100%', maxWidth: 600, height: { xs: 320, md: 400 } }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pieChartData}
                        cx="50%"
                        cy="50%"
                        labelLine={false}
                        outerRadius={isMobile ? 110 : 130}
                        dataKey="value"
                        nameKey="name"
                        stroke={paper}
                        strokeWidth={2}
                      >
                        {pieChartData.map((entry) => (
                          <Cell key={entry.name} fill={pieColor(entry)} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={tooltipStyle} formatter={(value) => money(value)} />
                    </PieChart>
                  </ResponsiveContainer>
                </Box>

                <Box sx={{ flex: { md: 1 }, width: { xs: '100%', md: 'auto' }, px: 2, minWidth: 220, boxSizing: 'border-box' }}>
                  <Stack spacing={1}>
                    {pieChartData.map((item, index) => (
                      <Box key={item.name} sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
                          <Box aria-hidden="true" sx={{ width: 16, height: 16, flexShrink: 0, backgroundColor: pieColor(item), borderRadius: '2px' }} />
                          <Typography sx={{ maxWidth: 260, wordBreak: 'break-word', whiteSpace: 'normal' }}>
                            {item.name} ({((item.value / totalExpenses) * 100).toFixed(0)}%)
                          </Typography>
                        </Box>
                        <Typography sx={{ ml: 1 }}>{money(item.value)}</Typography>
                      </Box>
                    ))}
                  </Stack>
                </Box>
              </Box>
            ) : (
              <Typography color="text.secondary" textAlign="center">Nenhuma despesa encontrada no período selecionado.</Typography>
            )}
          </Box>
        )}
      </Paper>
    </Container>
  );
}