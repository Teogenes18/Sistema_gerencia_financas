/**
 * Teste de interface (ponta a ponta): abre o aplicativo Electron de verdade e o
 * usa como uma pessoa usaria, com o Playwright clicando nos botões.
 *
 * Uso: npm run test:e2e   (faz o build antes)
 *
 * Usa sempre bancos de dados temporários: nunca toca nos dados reais em %APPDATA%.
 * Capturas de tela e o resultado ficam em tests/e2e/output/ (ignorado pelo Git).
 *
 * Cenários:
 *  - "dados": banco com usuária, bancos e transações criados pelos controllers;
 *    confere saldos, CRUD de transação, filtro, bancos e gráficos.
 *  - "novo": banco vazio; cadastro de usuário e de banco pela interface;
 *    exportação do extrato em PDF e CSV (período, várias páginas, aspas).
 *  - "navegador": as mesmas telas abertas sem o Electron (sem preload); devem
 *    mostrar a tela "Abra pelo aplicativo", sem erros.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { _electron } = require('playwright-core');
const { runCloudScenario } = require('./cloud-scenario');
const { runWebScenario } = require('./web-scenario');

const PROJECT_DIR = path.resolve(__dirname, '../..');
const OUTPUT_DIR = path.join(__dirname, 'output');
const ELECTRON = require(path.join(PROJECT_DIR, 'node_modules/electron'));
// Auditoria de acessibilidade (axe-core) em cada tela capturada. O código do axe é
// executado pelo Playwright, fora da CSP do app (não é um script injetado na página).
const AXE_SOURCE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const a11yFindings = [];

const today = (() => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
})();

// Dia em AAAA-MM-DD somando dias ao calendário local.
const localDay = (offsetDays, base = new Date()) => {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Espera um arquivo com a extensão aparecer na pasta (o download termina de forma assíncrona).
async function waitForFile(dir, extension, timeout = 15000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const found = fs.readdirSync(dir).find((f) => f.endsWith(extension));
    if (found) {
      const file = path.join(dir, found);
      await new Promise((r) => setTimeout(r, 500));
      return file;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Nenhum arquivo ${extension} baixado em ${timeout / 1000} s`);
}

const norm = (s) => (s || '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();

function createReporter(scenario) {
  const results = [];
  const log = (icon, step, detail = '') => {
    results.push({ scenario, icon, step, detail });
    console.log(`${icon} [${scenario}] ${step}${detail ? ' — ' + detail : ''}`);
  };
  return {
    results,
    ok: (step, detail) => log('✅', step, detail),
    fail: (step, detail) => log('❌', step, detail),
    warn: (step, detail) => log('⚠️ ', step, detail),
    check(cond, step, detail) {
      (cond ? this.ok : this.fail)(step, detail);
    }
  };
}

async function seedDatabase(dbPath) {
  process.env.FINANCE_DB_STORAGE = dbPath;
  const { initializeDatabase, sequelize } = require(path.join(PROJECT_DIR, 'src/server/database'));
  const c = require(path.join(PROJECT_DIR, 'src/server/controllers'));

  await initializeDatabase();
  const email = 'ana.teste@exemplo.com';
  await c.userController.registerUser({ nome: 'Ana Teste', email, senha: 'senha1234' });
  // Os controllers recebem a sessão como o processo principal a monta no login.
  const { userId, workspaceId } = await c.userController.loginUser({ email, senha: 'senha1234' });
  const session = { userId, workspaceId };

  await c.bankController.addBank(session, { nome: 'Nubank', saldo: 1500 });
  await c.bankController.addBank(session, { nome: 'Itaú', saldo: 300.5 });
  await c.bankController.addBank(session, { nome: 'Carteira', saldo: 50 });
  const banks = await c.bankController.listBanks(session);
  const id = (name) => banks.find((b) => b.name === name).id;
  const { DEFAULT_CATEGORY_IDS: CAT } = require(path.join(PROJECT_DIR, 'src/server/database/migrations/0005-uuid-e-exclusao-logica'));

  const add = (tx) =>
    c.transactionController.addTransaction(session, { status: 1, bankId: id('Nubank'), occurredOn: today, ...tx });
  await add({ transactionType: 'receita', amount: 4200, description: 'Salário', categoryId: CAT[1] });
  await add({ transactionType: 'despesa', amount: 1250, description: 'Aluguel', categoryId: CAT[7] });
  await add({ transactionType: 'despesa', amount: 387.42, description: 'Supermercado', categoryId: CAT[3], bankId: id('Itaú') });
  await add({ transactionType: 'despesa', amount: 89.9, description: 'Internet', categoryId: CAT[2] });
  await add({ transactionType: 'despesa', amount: 32, description: 'Uber', categoryId: CAT[5], bankId: id('Carteira') });
  await add({ transactionType: 'despesa', amount: 150, description: 'Dentista (agendado)', categoryId: CAT[4], status: 0 });
  await c.importController.importTransactions(
    session,
    [
      { amount: '60,00', description: 'Cinema', transactionType: 'saída', occurredOn: today, categoryId: 6 },
      { amount: '200', description: 'Freela', transactionType: 'income', occurredOn: today, categoryId: 8 }
    ],
    id('Nubank')
  );
  await c.bankController.setBankStatus(session, id('Carteira'));
  await sequelize.close();
}

// Todos os cenários apontam o app para um Supabase falso (tests/helpers/fakeSupabase.js):
// nenhum teste fala com a nuvem de verdade.
let cloudEnv = {};

/** Auditoria de acessibilidade (axe-core) de uma tela; problemas graves reprovam. */
async function auditPage(page, scenario, name, r) {
  try {
    await page.locator('.MuiPopover-root').first().waitFor({ state: 'detached', timeout: 1500 }).catch(() => {});
    await page.evaluate(AXE_SOURCE);
    const violations = await page.evaluate(async () => {
      const result = await window.axe.run(document, { resultTypes: ['violations'] });
      return result.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, count: v.nodes.length, targets: v.nodes.slice(0, 4).map((n) => n.target.join(' ')) }));
    });
    for (const v of violations) a11yFindings.push({ scenario, screen: name, ...v });
    const graves = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    if (graves.length) r.fail(`Acessibilidade: problemas graves em "${name}"`, graves.map((v) => `${v.id} (${v.count})`).join(', '));
    const leves = violations.filter((v) => !graves.includes(v));
    if (leves.length) r.warn(`Acessibilidade: avisos em "${name}"`, leves.map((v) => `${v.id} (${v.count})`).join(', '));
  } catch (error) {
    r.warn(`Auditoria de acessibilidade "${name}" não foi feita`, error.message.split('\n')[0]);
  }
}

// O banco é criptografado: as leituras diretas usam a chave do app (obtida pelo cofre do Electron).
// Com o mesmo nome, vem o registro ativo; o excluído só se não houver outro. A restauração de
// backup exclui logicamente os antigos (para a sincronização), então pode haver os dois.
let dbKey = null;

function readTransaction(dbPath, description) {
  const sqlite3 = require(path.join(PROJECT_DIR, 'src/server/database/sqliteDriver'));
  return new Promise((resolve, reject) => {
    const db = new sqlite3.Database(dbPath, sqlite3.OPEN_READONLY);
    if (dbKey) db.run(`PRAGMA key='${dbKey}'`);
    db.get('SELECT id, description, status, amountCents, deletedAt, bankId, transactionType FROM transactions WHERE description = ? ORDER BY deletedAt IS NOT NULL LIMIT 1', [description], (err, row) => {
      db.close();
      err ? reject(err) : resolve(row);
    });
  });
}

function readAmountCents(dbPath, description) {
  const sqlite3 = require(path.join(PROJECT_DIR, 'src/server/database/sqliteDriver'));
  return new Promise((resolve, reject) => {
    const db = new sqlite3.Database(dbPath, sqlite3.OPEN_READONLY);
    if (dbKey) db.run(`PRAGMA key='${dbKey}'`);
    db.get('SELECT amountCents FROM transactions WHERE description = ? ORDER BY deletedAt IS NOT NULL LIMIT 1', [description], (err, row) => {
      db.close();
      err ? reject(err) : resolve(row && row.amountCents);
    });
  });
}

async function runScenario(scenario, dbPath) {
  const r = createReporter(scenario);
  const env = { ...process.env, ...cloudEnv, FINANCE_DB_STORAGE: dbPath };
  delete env.NODE_ENV;

  const app = await _electron.launch({ executablePath: ELECTRON, args: [PROJECT_DIR], cwd: PROJECT_DIR, env });
  const page = await app.firstWindow();
  page.setDefaultTimeout(15000);

  const consoleErrors = [];
  const failedRequests = [];
  const dataDir = path.dirname(dbPath);
  const keyFile = path.join(dataDir, 'chave.bin');
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
  page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message));
  page.on('requestfailed', (req) => failedRequests.push(req.url()));
  page.on('dialog', (d) => d.accept());

  // Capturas servem só para diagnóstico: se a janela estiver coberta ou minimizada, o
  // Chromium para de desenhar e a captura pode esperar demais. Isso vira um aviso, não uma falha.
  let audited = 0;
  let seriousProblems = 0;
  const audit = async (name) => {
    try {
      audited += 1;
      // Espera os menus de seleção fecharem (a captura às vezes é feita durante a animação).
      // Um menu aberto de propósito na captura fica fora da auditoria: é o componente padrão
      // do MUI, que abre fora das regiões da página.
      await page.locator('.MuiPopover-root').first().waitFor({ state: 'detached', timeout: 1500 }).catch(() => {});
      await page.evaluate(AXE_SOURCE);
      const violations = await page.evaluate(async () => {
        const context = document.querySelector('.MuiPopover-root') ? { exclude: [['.MuiPopover-root']] } : document;
        const result = await window.axe.run(context, { resultTypes: ['violations'] });
        return result.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          help: v.help,
          count: v.nodes.length,
          targets: v.nodes.slice(0, 4).map((n) => n.target.join(' ')),
          html: v.nodes.slice(0, 2).map((n) => n.html.slice(0, 160))
        }));
      });
      for (const v of violations) a11yFindings.push({ scenario, screen: name, ...v });
      const graves = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      const leves = violations.filter((v) => !graves.includes(v));
      seriousProblems += graves.length;
      if (graves.length) r.fail(`Acessibilidade: problemas graves em "${name}"`, graves.map((v) => `${v.id} (${v.count})`).join(', '));
      if (leves.length) r.warn(`Acessibilidade: avisos em "${name}"`, leves.map((v) => `${v.id} (${v.count})`).join(', '));
    } catch (error) {
      r.warn(`Auditoria de acessibilidade "${name}" não foi feita`, error.message.split('\n')[0]);
    }
  };
  const shot = async (name) => {
    await page
      .screenshot({ path: path.join(OUTPUT_DIR, `${scenario}-${name}.png`), timeout: 10000 })
      .catch((error) => r.warn(`Captura "${name}" não foi feita`, error.message.split('\n')[0]));
    if (!name.startsWith('99')) await audit(name);
  };
  const dialog = () => page.getByRole('dialog');
  const pick = async (combobox, option) => {
    await combobox.click();
    await page.getByRole('option', { name: option, exact: true }).click();
  };
  const saldoTotal = async () =>
    norm(await page.getByTestId('saldo-total').textContent());
  const expectSaldo = async (expected, step) => {
    await page.waitForTimeout(500);
    const value = await saldoTotal();
    r.check(value === expected, step, `${value} (esperado ${expected})`);
  };

  try {
    // A primeira tela é a de boas-vindas (antes do login e do cadastro).
    await page.getByTestId('boas-vindas').waitFor({ timeout: 30000 });
    const acoes = await page.getByTestId('boas-vindas').getByRole('link').allTextContents();
    const esperadas = scenario === 'novo' ? ['Criar conta grátis', 'Já tenho conta'] : ['Já tenho conta', 'Criar outra conta'];
    r.check(
      JSON.stringify(acoes) === JSON.stringify(esperadas),
      scenario === 'novo'
        ? 'Boas-vindas: sem contas no computador, "Criar conta grátis" vem primeiro'
        : 'Boas-vindas: com contas no computador, "Já tenho conta" vem primeiro',
      acoes.join(' | ')
    );
    // A animação termina sozinha (cerca de 1,7 s).
    await page.waitForFunction(() => document.querySelector('[data-testid="boas-vindas"]').getAnimations({ subtree: true }).every((a) => a.playState === 'finished'), null, { timeout: 5000 });
    r.ok('Boas-vindas: a animação termina sozinha');
    await shot('00-boas-vindas');
    await page.getByRole('link', { name: 'Já tenho conta' }).click();
    await page.getByRole('button', { name: 'Entrar' }).waitFor({ timeout: 30000 });
    r.ok('Tela de login abriu');

    // Criptografia: a chave fica em chave.bin, protegida pelo cofre do sistema; só o
    // processo do app consegue lê-la.
    const protegida = fs.readFileSync(keyFile);
    dbKey = await app.evaluate(({ safeStorage }, b64) => safeStorage.decryptString(Buffer.from(b64, 'base64')), protegida.toString('base64'));
    r.check(/^[0-9a-f]{64}$/.test(dbKey) && !protegida.includes(dbKey), 'Chave de 256 bits guardada protegida pelo cofre do sistema (não em texto)');
    const bytes = Buffer.concat([dbPath, dbPath + '-wal'].filter((f) => fs.existsSync(f)).map((f) => fs.readFileSync(f)));
    r.check(
      bytes.subarray(0, 15).toString() !== 'SQLite format 3' && !bytes.includes('ana.teste@exemplo.com') && !bytes.includes(Buffer.from('Salário')),
      scenario === 'dados' ? 'Banco antigo foi criptografado na primeira abertura' : 'Banco novo já nasce criptografado'
    );
    const semChave = await new Promise((resolve) => {
      const sqlite3 = require(path.join(PROJECT_DIR, 'src/server/database/sqliteDriver'));
      const db = new sqlite3.Database(dbPath, sqlite3.OPEN_READONLY);
      db.all('SELECT * FROM users', (err) => {
        db.close();
        resolve(err ? err.code : 'leu');
      });
    });
    r.check(semChave === 'SQLITE_NOTADB', 'Sem a chave, o arquivo do banco não abre', semChave);
    if (scenario === 'dados') {
      const backups = fs.readdirSync(path.join(dataDir, 'backups'));
      const plain = backups.filter((n) => fs.readFileSync(path.join(dataDir, 'backups', n)).subarray(0, 15).toString() === 'SQLite format 3');
      r.check(
        backups.some((n) => n.startsWith('finance-antes-criptografia-')) && backups.includes('finance-antes-migracao-antiga.sqlite') && plain.length === 0,
        'Cópias de segurança (a de antes da criptografia e uma antiga) também ficaram criptografadas',
        `${backups.length} cópia(s), ${plain.length} sem criptografia`
      );
    }
    await shot('01-login');

    let email = 'ana.teste@exemplo.com';
    const senha = 'senha1234';

    if (scenario === 'novo') {
      email = 'bruno.novo@exemplo.com';
      await page.getByRole('link', { name: 'Cadastre-se' }).click();
      await page.getByLabel('Nome').fill('Bruno Novo');
      await page.getByLabel('E-mail').fill(email);
      await page.getByLabel('Senha', { exact: true }).fill(senha);
      await page.getByRole('button', { name: 'Cadastrar' }).click();
      // Depois do cadastro, entra direto (antes voltava para o login e pedia tudo de novo).
      await page.getByText('Olá, Bruno Novo').waitFor();
      r.ok('Cadastro de usuário entra direto no app');
      await page.getByRole('button', { name: 'Sair' }).click();
      await page.getByRole('button', { name: 'Entrar' }).waitFor();
    }

    // Teclado: do e-mail, o Tab vai para a senha, para o botão "Mostrar senha" e para "Entrar".
    await page.getByLabel('E-mail').focus();
    await page.keyboard.press('Tab');
    const focoSenha = await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('type'));
    await page.keyboard.press('Tab');
    const focoOlho = await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('aria-label'));
    await page.keyboard.press('Tab');
    const focoBotao = await page.evaluate(() => document.activeElement && document.activeElement.textContent.trim());
    r.check(
      focoSenha === 'password' && focoOlho === 'Mostrar senha' && focoBotao === 'Entrar',
      'Login pelo teclado: Tab do e-mail para a senha, para "Mostrar senha" e para "Entrar"',
      `${focoSenha} → ${focoOlho} → ${focoBotao}`
    );
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha', { exact: true }).fill('senha-errada1');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await page.getByText('E-mail ou senha inválidos.').waitFor();
    r.ok('Login com senha errada é recusado');

    // Mostrar senha: o olho mostra o que foi digitado e esconde de novo, sem apagar nada.
    const campoSenha = page.getByLabel('Senha', { exact: true });
    await page.getByRole('button', { name: 'Mostrar senha' }).click();
    const tipoVisivel = await campoSenha.getAttribute('type');
    const textoVisivel = await campoSenha.inputValue();
    const apertado = await page.getByRole('button', { name: 'Esconder senha' }).getAttribute('aria-pressed');
    await shot('01b-mostrar-senha');
    await page.getByRole('button', { name: 'Esconder senha' }).click();
    const tipoEscondido = await campoSenha.getAttribute('type');
    r.check(
      tipoVisivel === 'text' && textoVisivel === 'senha-errada1' && apertado === 'true' && tipoEscondido === 'password',
      'Login: o olho mostra e esconde a senha digitada',
      `${tipoVisivel}/${apertado} → ${tipoEscondido}`
    );

    await page.getByLabel('Senha', { exact: true }).fill(senha);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await page.getByText(/Olá,/).waitFor();
    r.ok('Login', norm(await page.getByText(/Olá,/).textContent()));

    const banco = scenario === 'dados' ? 'Nubank' : 'Banco Novo';
    if (scenario === 'novo') {
      // Troca de tela imediatamente após o login: antes, um redirecionamento atrasado em
      // Login.jsx trazia a pessoa de volta à tela inicial cerca de 1 s depois.
      // Precisa ser o primeiro passo depois do login para o teste fazer sentido.
      await page.getByRole('link', { name: 'Bancos', exact: true }).click();
      await page.getByRole('button', { name: 'Novo Banco' }).waitFor();
      await page.waitForTimeout(1500);
      r.check(page.url().endsWith('#/bank'), 'Trocar de tela logo após o login não volta à inicial', page.url().split('#')[1]);
      await page.getByRole('button', { name: 'Novo Banco' }).click();
      await page.getByLabel('Nome do Banco').fill(banco);
      await page.getByLabel('Saldo Inicial').fill('1.000,00'); // como se digita no Brasil
      await page.getByRole('button', { name: 'Salvar banco' }).click();
      await page.getByText('Banco cadastrado com sucesso!').waitFor();
      // A janela de cadastro fecha sozinha após a mensagem; espera ela sumir de fato.
      await dialog().waitFor({ state: 'detached' });
      await page.getByText(banco, { exact: true }).waitFor();
      r.ok('Cadastro de banco');
      await page.getByRole('button', { name: 'Voltar para o início' }).click();
      await page.getByText(/Olá,/).waitFor();
    }

    const logoCarregado = await page
      .locator('[data-testid="logo-app"]').first()
      .evaluate((img) => img.complete && img.naturalWidth > 0, null, { timeout: 3000 })
      .catch(() => false);
    r.check(logoCarregado, 'Logo do cabeçalho carrega');
    await shot('02-inicio');

    if (scenario === 'dados') {
      // Esconder valores: o olho do resumo troca os valores por "R$ •••••" em todas as telas.
      const saldoAntes = await saldoTotal();
      const semValores = async () => !/R\$\s?-?\d/.test(norm(await page.locator('main').innerText()));
      await page.getByRole('button', { name: 'Esconder valores' }).click();
      const saldoEscondido = await saldoTotal();
      const inicioSemValores = await semValores();
      await page.mouse.move(1, 1); // fecha a dica do botão antes da captura
      await page.waitForTimeout(600);
      await shot('02b-valores-escondidos');
      await page.getByRole('link', { name: 'Bancos', exact: true }).click();
      await page.getByText('Saldo Atual:').first().waitFor();
      const bancosSemValores = await semValores();
      await page.getByRole('link', { name: 'Início', exact: true }).click();
      await page.getByText(/Olá,/).waitFor();
      await page.getByRole('button', { name: 'Mostrar valores' }).click();
      const saldoDeVolta = await saldoTotal();
      r.check(
        saldoEscondido === 'R$ •••••' && inicioSemValores && bancosSemValores && saldoDeVolta === saldoAntes,
        'Esconder valores: nenhum valor na tela inicial nem em Bancos, e eles voltam ao mostrar',
        `${saldoEscondido} → ${saldoDeVolta}`
      );

      // Modo escuro: as telas principais passam pela auditoria de acessibilidade também no escuro.
      await page.getByRole('button', { name: 'Ativar modo escuro' }).click();
      await page.waitForTimeout(400);
      const fundoEscuro = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      const guardado = await page.evaluate(() => localStorage.getItem('financas.aparencia.modo'));
      r.check(fundoEscuro === 'rgb(11, 18, 32)' && guardado === 'dark', 'Modo escuro liga e fica guardado no aparelho', `${fundoEscuro}, ${guardado}`);
      await page.mouse.move(1, 1);
      await page.waitForTimeout(600);
      await shot('02c-escuro-inicio');
      await page.getByRole('link', { name: 'Bancos', exact: true }).click();
      await page.getByText('Saldo Atual:').first().waitFor();
      await page.mouse.move(1, 1);
      await page.waitForTimeout(600);
      await shot('02d-escuro-bancos');
      await page.getByRole('link', { name: 'Categorias', exact: true }).click();
      await page.getByRole('heading', { name: 'Categorias', exact: true }).waitFor();
      await page.mouse.move(1, 1);
      await page.waitForTimeout(600);
      await shot('02e-escuro-categorias');
      await page.getByRole('link', { name: 'Gráficos', exact: true }).click();
      await page.getByText('Painel de Gráficos').waitFor();
      await page.mouse.move(1, 1);
      await page.waitForTimeout(800);
      await shot('02f-escuro-graficos');
      await page.getByRole('link', { name: 'Início', exact: true }).click();
      await page.getByText(/Olá,/).waitFor();
      await page.getByRole('button', { name: 'Ativar modo claro' }).click();
      await page.waitForTimeout(400);
      const fundoClaro = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      r.check(fundoClaro === 'rgb(238, 243, 246)', 'Modo claro volta', fundoClaro);

      // Ajuda e sugestões: o processo principal abre o link fora do app, e só os da lista.
      await app.evaluate(({ shell }) => {
        global.__linksAbertos = [];
        shell.openExternal = async (url) => {
          global.__linksAbertos.push(url);
        };
      });
      await page.getByRole('button', { name: 'Ajuda e sugestões' }).click();
      await dialog().getByRole('heading', { name: 'Ajuda e sugestões' }).waitFor();
      await page.waitForTimeout(400);
      await shot('02g-ajuda');
      await dialog().getByRole('button', { name: 'Escrever para a equipe' }).click();
      await page.waitForTimeout(300);
      const abertos = await app.evaluate(() => global.__linksAbertos);
      r.check(abertos.length === 1 && abertos[0].startsWith('mailto:contato.gerenciadorfinancas@gmail.com'), 'Ajuda: "Escrever para a equipe" abre o e-mail do projeto', abertos.join(', '));
      const recusado = await page.evaluate(() => window.api.openHelpLink('https://exemplo.com'));
      const depois = await app.evaluate(() => global.__linksAbertos.length);
      r.check(recusado && recusado.success === false && depois === 1, 'Ajuda: um endereço fora da lista é recusado pelo processo principal');
      await dialog().getByRole('button', { name: 'Fechar' }).click();
      await dialog().waitFor({ state: 'detached' });
    }

    if (scenario === 'novo') {
      // Proteções do Electron (etapa 1.16).
      const janelas = () => app.windows().length;

      await page.evaluate(() => window.open('https://example.com', '_blank'));
      await page.evaluate(() => {
        const link = document.createElement('a');
        link.href = 'https://example.com';
        link.target = '_blank';
        document.body.appendChild(link);
        link.click();
        link.remove();
      });
      await page.waitForTimeout(800);
      r.check(janelas() === 1, 'Janelas novas (window.open, link _blank) são bloqueadas', `${janelas()} janela(s)`);

      const semNode = await page.evaluate(() => [typeof require, typeof process, typeof module, typeof window.api.listBanks]);
      r.check(JSON.stringify(semNode) === JSON.stringify(['undefined', 'undefined', 'undefined', 'function']), 'As telas não têm acesso a Node (só à API do preload)', semNode.join(', '));

      // CSP: código injetado não roda. Cada bloqueio gera um aviso no console, que aqui é esperado.
      const errosAntes = consoleErrors.length;
      const falhasAntes = failedRequests.length;
      const csp = await page.evaluate(async () => {
        const violacoes = [];
        document.addEventListener('securitypolicyviolation', (e) => violacoes.push(e.violatedDirective));
        // Texto passado ao setTimeout é compilado pela página, como eval: a CSP o bloqueia.
        // (Um eval direto aqui não serviria: o código do teste roda fora da CSP.)
        setTimeout('window.__evalPorTexto = true', 0);
        const script = document.createElement('script');
        script.textContent = 'window.__injetado = true';
        document.body.appendChild(script);
        const img = document.createElement('img');
        img.setAttribute('onerror', 'window.__imgInjetada = true');
        img.src = 'nao-existe.png';
        document.body.appendChild(img);
        const externo = document.createElement('script');
        externo.src = 'https://example.com/ataque.js';
        document.body.appendChild(externo);
        await new Promise((resolve) => setTimeout(resolve, 800));
        script.remove();
        img.remove();
        externo.remove();
        return { evalBloqueado: window.__evalPorTexto !== true, injetado: window.__injetado === true, imgInjetada: window.__imgInjetada === true, violacoes };
      });
      const avisosCsp = consoleErrors.splice(errosAntes).filter((m) => !/Content Security Policy|nao-existe\.png|ERR_FILE_NOT_FOUND/.test(m));
      consoleErrors.push(...avisosCsp);
      // Os endereços inventados pelo teste não contam como arquivos faltando.
      failedRequests.push(...failedRequests.splice(falhasAntes).filter((u) => !/example\.com|nao-existe\.png/.test(u)));
      r.check(
        csp.evalBloqueado && !csp.injetado && !csp.imgInjetada && csp.violacoes.length >= 3,
        'CSP bloqueia eval, script embutido, atributo onerror e script externo',
        JSON.stringify({ ...csp, violacoes: csp.violacoes.length })
      );

      const permissao = await page.evaluate(async () => [Notification.permission, await Notification.requestPermission()]);
      r.check(permissao.every((p) => p === 'denied'), 'Permissões do navegador (ex.: notificações) são negadas', permissao.join(', '));

      const janelaPrincipal = await app.evaluate(async ({ BrowserWindow, Menu }) => {
        const w = BrowserWindow.getAllWindows()[0];
        w.webContents.openDevTools({ mode: 'detach' });
        // As ferramentas abrem de forma assíncrona: espera antes de conferir.
        await new Promise((resolve) => setTimeout(resolve, 1500));
        const prefs = w.webContents.getLastWebPreferences();
        return {
          devTools: w.webContents.isDevToolsOpened(),
          menu: Menu.getApplicationMenu() === null,
          sandbox: prefs.sandbox,
          contextIsolation: prefs.contextIsolation,
          nodeIntegration: prefs.nodeIntegration
        };
      });
      r.check(
        !janelaPrincipal.devTools && janelaPrincipal.menu && janelaPrincipal.sandbox && janelaPrincipal.contextIsolation && !janelaPrincipal.nodeIntegration,
        'App compilado: sem DevTools nem menu padrão; sandbox e isolamento ligados',
        JSON.stringify(janelaPrincipal)
      );

      // Uma segunda instância do app fecha sozinha e a primeira continua aberta.
      const segunda = require('child_process').spawn(ELECTRON, [PROJECT_DIR], { cwd: PROJECT_DIR, env, stdio: 'ignore' });
      const saida = await new Promise((resolve) => {
        const timer = setTimeout(() => {
          segunda.kill();
          resolve('não fechou');
        }, 15000);
        segunda.on('exit', (code) => {
          clearTimeout(timer);
          resolve(code);
        });
      });
      r.check(saida === 0 && janelas() === 1 && (await page.getByText(/Olá,/).isVisible()), 'Uma segunda instância do app fecha sozinha', `saída: ${saida}`);
    }

    const saldoInicial = scenario === 'dados' ? 'R$ 4.413,18' : 'R$ 1.000,00';
    await expectSaldo(saldoInicial, 'Saldo Total inicial');

    if (scenario === 'dados') {
      const descricoes = ['Salário', 'Aluguel', 'Supermercado', 'Internet', 'Uber', 'Dentista (agendado)', 'Cinema', 'Freela'];
      const faltando = [];
      for (const d of descricoes) if (!(await page.locator('li').getByText(d, { exact: true }).first().isVisible())) faltando.push(d);
      r.check(faltando.length === 0, 'As 8 transações aparecem no extrato', faltando.join(', '));
    }

    // Criar, editar, marcar como pendente e excluir uma transação
    const desc = 'Farmácia teste E2E';
    const item = () => page.locator('li', { hasText: desc });
    await page.getByRole('button', { name: 'Adicionar Transação' }).click();
    await dialog().getByRole('button', { name: 'Despesa', exact: true }).click();
    await dialog().getByLabel('Valor').fill('45,90');
    await dialog().getByLabel('Descrição').fill(desc);
    await pick(dialog().getByRole('combobox', { name: 'Categoria' }), 'Saúde');
    await pick(dialog().getByRole('combobox', { name: 'Banco' }), banco);
    await shot('03-nova-transacao');
    await dialog().getByRole('button', { name: 'Salvar Transação' }).click();
    await page.getByText(desc).waitFor();
    await expectSaldo(scenario === 'dados' ? 'R$ 4.367,28' : 'R$ 954,10', 'Criar transação atualiza o saldo');
    const cents = await readAmountCents(dbPath, desc);
    r.check(cents === 4590, 'Valor gravado no banco em centavos', `amountCents = ${cents} (esperado 4590)`);

    await item().getByTitle('Editar transação').click();
    await dialog().getByLabel('Valor').fill('50');
    await dialog().getByRole('button', { name: 'Atualizar Transação' }).click();
    await page.getByText('- R$ 50,00').waitFor();
    await expectSaldo(scenario === 'dados' ? 'R$ 4.363,18' : 'R$ 950,00', 'Editar transação atualiza o saldo');

    await item().getByRole('switch').click();
    await expectSaldo(saldoInicial, 'Marcar como pendente tira do saldo');

    // Edição completa: tipo, status e "sem banco". Antes, a janela de edição não tinha
    // tipo nem status, e escolher nenhum banco era ignorado pelo back-end.
    await item().getByTitle('Editar transação').click();
    r.check(norm(await dialog().getByRole('combobox', { name: 'Status' }).textContent()) === 'Pendente', 'Edição abre com o status atual (Pendente)');
    await dialog().getByRole('button', { name: 'Receita', exact: true }).click();
    await pick(dialog().getByRole('combobox', { name: 'Status' }), 'Efetuada');
    await pick(dialog().getByRole('combobox', { name: 'Banco' }), 'Nenhum (sem banco)');
    await page.getByRole('listbox').waitFor({ state: 'detached' });
    r.check(norm(await dialog().getByRole('combobox', { name: 'Banco' }).textContent()) === 'Nenhum (sem banco)', 'Edição mostra "Nenhum (sem banco)" no campo Banco');
    await shot('03b-editar-tipo-status-banco');
    await dialog().getByRole('button', { name: 'Atualizar Transação' }).click();
    await dialog().waitFor({ state: 'detached' });
    await page.getByText('+ R$ 50,00').waitFor();
    const [ri, rc] = saldoInicial.replace('R$ ', '').split(',');
    const saldoComReceita = `R$ ${(Number(ri.replace(/\./g, '')) + 50).toLocaleString('pt-BR')},${rc}`;
    await expectSaldo(saldoComReceita, 'Editar tipo para receita e status para efetuada atualiza o saldo');
    const editada = await readTransaction(dbPath, desc);
    r.check(
      editada && editada.bankId === null && editada.status === 1 && editada.transactionType === 'receita',
      'Edição tira o banco da transação (antes era ignorado)',
      JSON.stringify(editada && { bankId: editada.bankId, status: editada.status, transactionType: editada.transactionType })
    );
    r.check(norm(await item().innerText()).includes('· Sem banco'), 'A transação aparece como "Sem banco" no extrato');

    await item().getByRole('button').last().click();
    await page.getByText(desc).waitFor({ state: 'detached' });
    r.ok('Excluir transação (com confirmação)');

    // Validação no back-end: pulando os formulários e chamando a API das telas direto
    // com dados inválidos, nada é gravado.
    const invalida = await page.evaluate(() =>
      window.api.addTransaction({
        transactionType: 'xyz',
        amount: -50,
        occurredOn: '2026-02-30',
        description: '',
        categoryId: ''
      })
    );
    r.check(invalida && invalida.success === false, 'Back-end recusa transação inválida enviada direto pela API', invalida && invalida.message);
    await expectSaldo(saldoInicial, 'Transação inválida não altera o saldo');

    if (scenario === 'dados') {
      await page.getByRole('button', { name: 'Filtrar' }).click();
      await pick(dialog().getByRole('combobox').nth(1), 'Itaú');
      await dialog().getByRole('button', { name: 'Aplicar' }).click();
      await page.waitForTimeout(500);
      const supermercado = await page.locator('li').getByText('Supermercado', { exact: true }).isVisible();
      const aluguel = await page.locator('li').getByText('Aluguel', { exact: true }).isVisible();
      r.check(supermercado && !aluguel, 'Filtro por banco (Itaú)', 'só Supermercado aparece');
      await shot('04-filtro');
      await page.getByRole('button', { name: 'Filtrar' }).click();
      await dialog().getByRole('button', { name: 'Limpar Filtros' }).click();

      await page.getByRole('button', { name: 'Filtrar' }).click();
      await pick(dialog().getByRole('combobox').nth(2), 'Alimentação');
      await dialog().getByRole('button', { name: 'Aplicar' }).click();
      await page.waitForTimeout(500);
      const soAlimentacao =
        (await page.locator('li').getByText('Supermercado', { exact: true }).isVisible()) && !(await page.locator('li').getByText('Uber', { exact: true }).isVisible());
      r.check(soAlimentacao, 'Filtro por categoria (Alimentação)', 'só Supermercado aparece');
      await page.getByRole('button', { name: 'Filtrar' }).click();
      await dialog().getByRole('button', { name: 'Limpar Filtros' }).click();
    }

    await page.getByRole('link', { name: 'Bancos', exact: true }).click();
    await page.getByText('Saldo Atual:').first().waitFor();
    await page.waitForTimeout(500);
    if (scenario === 'dados') {
      const lista = norm(await page.locator('ul').first().innerText());
      r.check(lista.includes('Nubank') && lista.includes('R$ 4.500,10'), 'Saldo do Nubank', 'R$ 4.500,10');
      r.check(lista.includes('Itaú') && lista.includes('-R$ 86,92'), 'Saldo do Itaú', '-R$ 86,92');
      r.check(lista.includes('Carteira') && lista.includes('Inativa') && lista.includes('R$ 18,00'), 'Carteira inativa', 'R$ 18,00');
    }
    await shot('05-bancos');
    await page.getByRole('button', { name: 'Voltar para o início' }).click();

    await page.getByRole('link', { name: 'Gráficos', exact: true }).click();
    await page.getByText('Painel de Gráficos').waitFor();
    await page.waitForTimeout(1500);
    if (scenario === 'dados') {
      r.check(await page.locator('.recharts-surface').first().isVisible(), 'Gráfico de barras');
    } else {
      r.check(await page.getByText('Sem dados para exibir').isVisible(), 'Gráfico de barras sem dados mostra aviso');
    }
    await shot('06-grafico-barras');
    await pick(page.getByRole('combobox', { name: 'Tipo de Gráfico' }), 'Gráfico de Linha');
    await page.waitForTimeout(1000);
    r.check(await page.locator('.recharts-surface').first().isVisible(), 'Gráfico de linha');
    await pick(page.getByRole('combobox', { name: 'Tipo de Gráfico' }), 'Gráfico de Pizza');
    await page.waitForTimeout(3500); // espera a animação terminar antes da captura
    const pizza = norm(await page.getByText(/Gastos por Categoria/).textContent());
    const totalPizza = scenario === 'dados' ? 'R$ 1.819,32' : 'R$ 0,00';
    r.check(pizza.includes(totalPizza), 'Gráfico de pizza: total de gastos', pizza);
    await shot('07-grafico-pizza');
    if (scenario === 'dados') {
      const fatias = await page.evaluate(() => [...document.querySelectorAll('.recharts-pie-sector path')].map((p) => p.getAttribute('fill')));
      r.check(fatias.length >= 5 && new Set(fatias).size === fatias.length, 'Gráfico de pizza: cada categoria com uma cor diferente', `${fatias.length} fatias, ${new Set(fatias).size} cores`);

      // PDF dos gráficos: o período sai com as datas certas (antes, um dia antes por causa do fuso horário).
      const pastaPdf = fs.mkdtempSync(path.join(os.tmpdir(), 'financas-graficos-'));
      await app.evaluate(({ session }, { dir, sep }) => {
        session.defaultSession.removeAllListeners('will-download');
        session.defaultSession.on('will-download', (event, item) => item.setSavePath(dir + sep + item.getFilename()));
      }, { dir: pastaPdf, sep: path.sep });
      await page.getByRole('button', { name: 'Exportar PDF' }).click();
      const pdfGraficos = fs.readFileSync(await waitForFile(pastaPdf, '.pdf'), 'latin1');
      const [ay, am, ad] = today.split('-');
      r.check(
        pdfGraficos.includes(`01/${am}/${ay} a ${ad}/${am}/${ay}`),
        'PDF dos gráficos: período com as datas certas (sem o dia a menos)',
        (pdfGraficos.match(/analisado: ([^)]*)\)/) || [])[1]
      );
      fs.rmSync(pastaPdf, { recursive: true, force: true });
    }
    await page.getByRole('button', { name: 'Voltar' }).click();

    if (scenario === 'dados') {
      // Importação de CSV pela tela, com conciliação. Feita depois dos gráficos para
      // não alterar os saldos conferidos acima.
      const csvDir = fs.mkdtempSync(path.join(os.tmpdir(), 'financas-csv-'));
      const csvPath = path.join(csvDir, 'extrato.csv');
      fs.writeFileSync(
        csvPath,
        // 1ª linha: categoria pelo número antigo (3 = Alimentação). 2ª: sem categoria, para conciliar.
        `valor,descrição,tipo,data,categoria\n75.50,Restaurante E2E,despesa,${today},3\n120,Farmácia Importada E2E,despesa,${today},\n`
      );
      await page.getByRole('button', { name: 'Importar', exact: true }).click();
      await dialog().locator('input[type="file"]').setInputFiles(csvPath);
      await dialog().getByText(/2 transações encontradas/).waitFor();
      await dialog().getByRole('button', { name: 'Próximo' }).click();

      const categoriaLinha1 = norm(await dialog().getByRole('combobox', { name: 'Categoria da linha 2' }).textContent());
      r.check(categoriaLinha1 === 'Alimentação', 'Importação reconhece a categoria pelo número antigo', categoriaLinha1);
      await pick(dialog().getByRole('combobox', { name: 'Categoria da linha 3' }), 'Saúde');
      await dialog().getByRole('button', { name: 'Próximo' }).click();
      await pick(dialog().getByRole('combobox', { name: 'Banco' }), 'Nubank');
      await dialog().getByRole('button', { name: 'Próximo' }).click();
      await shot('09-importacao-resumo');
      await dialog().getByRole('button', { name: /Importar/ }).click();
      await page.locator('li').getByText('Restaurante E2E', { exact: true }).waitFor();
      await dialog().waitFor({ state: 'detached' });
      fs.rmSync(csvDir, { recursive: true, force: true });

      await expectSaldo('R$ 4.217,68', 'Importação atualiza o saldo');
      const linha1 = norm(await page.locator('li', { hasText: 'Restaurante E2E' }).innerText());
      const linha2 = norm(await page.locator('li', { hasText: 'Farmácia Importada E2E' }).innerText());
      r.check(
        linha1.includes('· Alimentação') && linha1.includes('· Nubank'),
        'Linha importada com categoria e banco',
        linha1.slice(0, 80)
      );
      r.check(linha2.includes('· Saúde'), 'Linha conciliada com a categoria escolhida', linha2.slice(0, 80));
    }

    if (scenario === 'dados') {
      const reais = (text) => Number(text.replace(/[^\d,-]/g, '').replace(',', '.'));
      const alerta = () => page.getByRole('alert').first();

      // Categorias próprias: criar, recusar nome repetido, renomear.
      await page.getByRole('link', { name: 'Categorias', exact: true }).click();
      await page.getByRole('heading', { name: 'Categorias', exact: true }).waitFor();
      await page.getByLabel('Nova categoria').fill('Pets');
      await page.getByRole('button', { name: 'Adicionar' }).click();
      await page.getByText('Categoria criada com sucesso.').waitFor();
      await page.getByLabel('Nova categoria').fill('alimentacao');
      await page.getByRole('button', { name: 'Adicionar' }).click();
      await page.getByText('Já existe a categoria "Alimentação".').waitFor();
      r.ok('Categorias: cria "Pets" e recusa "alimentacao" (igual a uma padrão)');
      await page.getByLabel('Nova categoria').fill('');
      await page.getByRole('button', { name: 'Renomear Pets' }).click();
      await dialog().getByLabel('Nome').fill('Animais');
      await dialog().getByRole('button', { name: 'Salvar' }).click();
      await page.getByText('Categoria renomeada com sucesso.').waitFor();
      r.check(await page.getByRole('button', { name: 'Renomear Animais' }).isVisible(), 'Categorias: renomeia "Pets" para "Animais"');
      r.check((await page.getByRole('button', { name: /^Renomear (Lazer|Alimentação)/ }).count()) === 0, 'Categorias: as padrão não têm botão de renomear');
      await shot('12-categorias');
      await page.getByRole('button', { name: 'Voltar para o início' }).click();

      // Lançar na categoria nova e depois excluí-la, movendo a transação para Lazer.
      await page.getByRole('button', { name: 'Adicionar Transação' }).click();
      await dialog().getByRole('button', { name: 'Despesa', exact: true }).click();
      await dialog().getByLabel('Valor').fill('10');
      await dialog().getByLabel('Descrição').fill('Ração E2E');
      await pick(dialog().getByRole('combobox', { name: 'Categoria' }), 'Animais');
      await pick(dialog().getByRole('combobox', { name: 'Banco' }), 'Nubank');
      await dialog().getByRole('button', { name: 'Salvar Transação' }).click();
      await page.locator('li').getByText('Ração E2E', { exact: true }).waitFor();
      r.check(norm(await page.locator('li', { hasText: 'Ração E2E' }).innerText()).includes('· Animais'), 'Transação lançada na categoria própria');

      await page.getByRole('link', { name: 'Categorias', exact: true }).click();
      await page.getByRole('button', { name: 'Excluir Animais' }).click();
      await dialog().getByText(/1 transação\b/).waitFor();
      await pick(dialog().getByRole('combobox', { name: 'Mover transações para' }), 'Lazer');
      await dialog().getByRole('button', { name: 'Excluir Categoria' }).click();
      await page.getByText('Categoria excluída. 1 transação movida.').waitFor();
      r.check(!(await page.getByRole('button', { name: 'Renomear Animais' }).isVisible()), 'Excluir categoria em uso pede o destino e move a transação');
      await page.getByRole('button', { name: 'Voltar para o início' }).click();
      await page.locator('li').getByText('Ração E2E', { exact: true }).waitFor();
      r.check(norm(await page.locator('li', { hasText: 'Ração E2E' }).innerText()).includes('· Lazer'), 'A transação foi para a categoria Lazer');

      // Busca e período no extrato.
      await page.getByLabel('Buscar no extrato').fill('racao');
      await page.waitForTimeout(300);
      r.check(
        (await page.locator('li', { hasText: 'Ração E2E' }).count()) === 1 && !(await page.locator('li').getByText('Supermercado', { exact: true }).isVisible()),
        'Busca sem acento encontra "Ração E2E" e esconde o resto'
      );
      r.check(/^1 de \d+ itens$/.test(norm(await page.getByText(/ de \d+ itens/).textContent())), 'Contador mostra quantas aparecem com a busca');
      await page.getByLabel('Limpar busca').click();
      await page.getByRole('button', { name: 'Filtrar' }).click();
      const ontem = localDay(-1);
      await dialog().getByLabel('De').fill(ontem);
      await dialog().getByLabel('Até').fill(ontem);
      await dialog().getByRole('button', { name: 'Aplicar' }).click();
      await page.getByText('Nenhuma transação encontrada com esses filtros.').waitFor();
      r.ok('Filtro por período sem transações mostra o aviso');
      await page.getByRole('button', { name: 'Limpar filtros e busca' }).click();
      await page.locator('li').getByText('Supermercado', { exact: true }).waitFor();
      r.ok('"Limpar filtros e busca" volta a mostrar tudo');

      // Bancos: editar, excluir movendo as transações, recusar nome repetido.
      const totalAntes = reais(await saldoTotal());
      await page.getByRole('link', { name: 'Bancos', exact: true }).click();
      await page.getByRole('button', { name: 'Editar Carteira' }).click();
      await dialog().getByLabel('Nome do Banco').fill('Carteira Física');
      await dialog().getByLabel('Saldo Inicial').fill('60');
      await dialog().getByRole('button', { name: 'Salvar Alterações' }).click();
      await page.getByText('Banco atualizado com sucesso.').waitFor();
      r.check(
        norm(await page.locator('li', { hasText: 'Carteira Física' }).innerText()).includes('Saldo Inicial: R$ 60,00'),
        'Editar banco muda o nome e o saldo inicial'
      );

      await page.getByRole('button', { name: 'Excluir Itaú' }).click();
      await dialog().getByText(/\d+ transaç(ão|ões)\b/).waitFor();
      await pick(dialog().getByRole('combobox', { name: 'Banco de destino' }), 'Nubank');
      await shot('13-excluir-banco');
      await dialog().getByRole('button', { name: 'Excluir Banco' }).click();
      await page.getByText(/Banco excluído\. \d+ transaç(ão movida|ões movidas)\./).waitFor();
      r.check((await page.getByRole('button', { name: 'Excluir Itaú' }).count()) === 0, 'Excluir banco com transações, movendo-as para o Nubank');
      const supermercado = await page.evaluate(async () => (await window.api.listTransactions()).find((t) => t.description === 'Supermercado'));
      r.check(supermercado && supermercado.bank && supermercado.bank.name === 'Nubank', 'A transação do Itaú agora está no Nubank', supermercado && supermercado.bank && supermercado.bank.name);

      await page.getByRole('button', { name: 'Novo Banco' }).click();
      await dialog().getByLabel('Nome do Banco').fill('nubank');
      await dialog().getByLabel('Saldo Inicial').fill('0');
      await dialog().getByRole('button', { name: 'Salvar banco' }).click();
      await dialog().getByText('Já existe o banco "Nubank".').waitFor();
      r.ok('Banco com nome repetido é recusado');
      await dialog().getByRole('button', { name: 'Cancelar' }).click();
      await page.getByRole('button', { name: 'Voltar para o início' }).click();
      await page.getByText(/Olá,/).waitFor();
      await page.waitForTimeout(500);
      // O saldo inicial do Itaú (R$ 300,50) deixa de contar; as transações movidas continuam no total.
      const totalDepois = reais(await saldoTotal());
      r.check(Math.round((totalAntes - totalDepois) * 100) === 30050, 'Saldo total perde só o saldo inicial do banco excluído', `${totalAntes} → ${totalDepois}`);
    }

    if (scenario === 'dados') {
      // Backup e restauração. As janelas nativas de arquivo não podem ser clicadas pelo
      // Playwright, então o teste as troca, no processo principal, por versões que já
      // devolvem o arquivo escolhido.
      const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'financas-backup-'));
      const backupFile = path.join(backupDir, 'meu-backup.json');
      const chooseFile = (file) =>
        app.evaluate(({ dialog }, chosen) => {
          dialog.showSaveDialog = async () => ({ canceled: false, filePath: chosen });
          dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [chosen] });
        }, file);
      const listaAtual = async () => (await page.evaluate(async () => (await window.api.listTransactions()).map((t) => t.description))).sort();

      await chooseFile(backupFile);
      const saldoNoBackup = await saldoTotal();
      const transacoesNoBackup = await listaAtual();
      await page.getByRole('button', { name: 'Backup' }).click();
      await page.getByRole('heading', { name: 'Backup e restauração' }).waitFor();
      await page.getByRole('button', { name: 'Fazer backup' }).click();
      await page.getByText(/^Backup salvo em/).waitFor();
      const conteudo = fs.readFileSync(backupFile, 'utf8');
      const salvo = JSON.parse(conteudo);
      r.check(
        salvo.format === 'gerenciador-financas-backup' && salvo.data.transactions.length === transacoesNoBackup.length && !/passwordHash|senha1234/.test(conteudo),
        'Backup salvo no arquivo escolhido, com todas as transações e sem senha',
        `${salvo.data.transactions.length} transação(ões)`
      );

      // Mudanças depois do backup.
      await page.getByRole('button', { name: 'Voltar para o início' }).click();
      await page.locator('li').getByText('Ração E2E', { exact: true }).waitFor();
      await page.evaluate(async () => {
        const list = await window.api.listTransactions();
        await window.api.deleteTransaction(list.find((t) => t.description === 'Ração E2E').id);
        const cats = await window.api.listCategories();
        await window.api.addTransaction({ transactionType: 'despesa', amount: 999, occurredOn: '2026-01-02', description: 'Depois do backup', categoryId: cats[0].id, status: 1 });
      });
      r.check((await listaAtual()).includes('Depois do backup'), 'Dados mudaram depois do backup');

      // Restaurar.
      await page.getByRole('button', { name: 'Backup' }).click();
      await page.getByRole('button', { name: 'Escolher arquivo de backup' }).click();
      await dialog().getByText('Restaurar este backup?').waitFor();
      await page.waitForTimeout(400); // fim da animação de abertura, para a captura
      await shot('14-restaurar-backup');
      // Só o arquivo escolhido na janela pode ser restaurado: um código inventado é recusado.
      const falso = await page.evaluate(() => window.api.restoreBackup('codigo-inventado'));
      r.check(falso && falso.success === false && /Escolha o arquivo de backup de novo/.test(falso.message), 'Restaurar com um código inventado é recusado pelo processo principal', falso && falso.message);
      await dialog().getByRole('button', { name: 'Restaurar e substituir' }).click();
      await page.getByText(/^Backup restaurado:/).waitFor();
      await page.getByRole('button', { name: 'Voltar para o início' }).click();
      await page.getByText(/Olá,/).waitFor();
      await page.waitForTimeout(500);
      r.check(JSON.stringify(await listaAtual()) === JSON.stringify(transacoesNoBackup), 'Restaurar devolve exatamente as transações do backup');
      await expectSaldo(saldoNoBackup, 'Restaurar devolve o saldo da data do backup');
      const copias = fs.readdirSync(path.join(path.dirname(dbPath), 'backups')).filter((n) => n.startsWith('finance-antes-restaurar-'));
      const copiaCifrada = copias.length === 1 && fs.readFileSync(path.join(path.dirname(dbPath), 'backups', copias[0])).subarray(0, 15).toString() !== 'SQLite format 3';
      r.check(copias.length === 1 && copiaCifrada, 'Antes de restaurar, uma cópia de segurança completa (e criptografada) é guardada', copias.join(', '));

      // Arquivo que não é backup: nada muda.
      const invalido = path.join(backupDir, 'nao-e-backup.json');
      fs.writeFileSync(invalido, JSON.stringify({ qualquer: 'coisa' }));
      await chooseFile(invalido);
      await page.getByRole('button', { name: 'Backup' }).click();
      await page.getByRole('button', { name: 'Escolher arquivo de backup' }).click();
      await page.getByText('Este arquivo não é um backup do Gerenciador de Finanças.').waitFor();
      r.check(!(await dialog().isVisible()), 'Arquivo que não é backup é recusado, sem pedir confirmação');
      await page.getByRole('button', { name: 'Voltar para o início' }).click();
      await page.getByText(/Olá,/).waitFor();
      await expectSaldo(saldoNoBackup, 'Arquivo inválido não altera os dados');
      fs.rmSync(backupDir, { recursive: true, force: true });
    }

    if (scenario === 'novo') {
      // Exportação do extrato. O período padrão vai do dia 1º do mês até hoje.
      // São 47 transações dentro dele (mais do que cabe numa página do PDF) e 2 fora:
      // antes, o PDF ignorava o período e perdia as linhas que não cabiam na 1ª página.
      const downloads = fs.mkdtempSync(path.join(os.tmpdir(), 'financas-download-'));
      await app.evaluate(({ session }, { dir, sep }) => {
        session.defaultSession.on('will-download', (event, item) => item.setSavePath(dir + sep + item.getFilename()));
      }, { dir: downloads, sep: path.sep });

      const firstOfMonth = today.slice(0, 8) + '01';
      const seeded = await page.evaluate(async ({ day, before, after }) => {
        const [bank] = await window.api.listBanks();
        const lazer = (await window.api.listCategories()).find((c) => c.legacyId === 6).id;
        const add = (tx) =>
          window.api.addTransaction({ transactionType: 'despesa', amount: 1, status: 1, bankId: bank.id, categoryId: lazer, occurredOn: day, ...tx });
        const results = [];
        for (let i = 1; i <= 45; i += 1) results.push(await add({ description: `Compra ${String(i).padStart(2, '0')}` }));
        results.push(await add({ description: 'Presente "surpresa"; com ponto e vírgula' }));
        results.push(await add({ description: '=1+1' }));
        results.push(await add({ description: 'Antiga', occurredOn: before }));
        results.push(await add({ description: 'Futura', occurredOn: after }));
        return results.filter((x) => x.success).length;
      }, { day: today, before: localDay(-1, new Date(`${firstOfMonth}T12:00:00`)), after: localDay(1) });
      r.check(seeded === 49, 'Exportação: 49 transações de teste criadas', String(seeded));

      // Recarrega o extrato.
      await page.getByRole('link', { name: 'Bancos', exact: true }).click();
      await page.getByRole('button', { name: 'Voltar para o início' }).click();
      await page.getByText('Compra 45').waitFor();

      const exportAs = async (format, extension, { fullPeriod = false } = {}) => {
        for (const old of fs.readdirSync(downloads)) fs.rmSync(path.join(downloads, old));
        await page.getByRole('button', { name: 'Exportar' }).click();
        await pick(dialog().getByRole('combobox'), format);
        if (fullPeriod) {
          await dialog().getByRole('button', { name: 'Todo o período' }).click();
          await shot('09-exportar-todo-o-periodo');
        } else {
          r.check(
            (await dialog().getByLabel('Data de Início').inputValue()) === firstOfMonth && (await dialog().getByLabel('Data de Fim').inputValue()) === today,
            `Exportar ${format}: período padrão do dia 1º até hoje`
          );
        }
        await dialog().getByRole('button', { name: 'Exportar' }).click();
        await dialog().waitFor({ state: 'detached' });
        const file = await waitForFile(downloads, extension);
        fs.copyFileSync(file, path.join(OUTPUT_DIR, `${scenario}-extrato${extension}`));
        return file;
      };

      const inPeriod = [...Array.from({ length: 45 }, (_, i) => `Compra ${String(i + 1).padStart(2, '0')}`), '=1+1'];

      // O jsPDF grava o texto sem compressão, com os acentos em Latin-1.
      const pdf = fs.readFileSync(await exportAs('PDF', '.pdf'), 'latin1');
      const pages = (pdf.match(/\/Type \/Page[^s]/g) || []).length;
      const missing = inPeriod.filter((d) => !pdf.includes(`(${d})`));
      r.check(missing.length === 0 && pdf.includes('Presente "surpresa"; com ponto e vírgula'), 'PDF: todas as 47 transações do período estão no arquivo', missing.slice(0, 3).join(', '));
      r.check(pages >= 2 && pdf.includes(`(Página ${pages} de ${pages})`), 'PDF: o extrato continua nas páginas seguintes', `${pages} página(s)`);
      r.check(!pdf.includes('(Antiga)') && !pdf.includes('(Futura)'), 'PDF: transações fora do período ficam de fora');
      const [y, m, d] = today.split('-');
      r.check(pdf.includes(`01/${m}/${y} a ${d}/${m}/${y}`), 'PDF: mostra o período escolhido');

      const csv = fs.readFileSync(await exportAs('CSV', '.csv'), 'utf8');
      const lines = csv.replace(/^\ufeff/, '').split('\r\n');
      r.check(csv.startsWith('\ufeff') && lines[0] === '"Data";"Tipo";"Valor";"Descrição";"Categoria";"Banco";"Status"', 'CSV: padrão das planilhas em português (BOM, ";")', lines[0]);
      r.check(lines.length === 48 && !csv.includes('Antiga') && !csv.includes('Futura'), 'CSV: só as 47 transações do período', `${lines.length - 1} linha(s)`);
      r.check(csv.includes('"Presente ""surpresa""; com ponto e vírgula"') && csv.includes('"\'=1+1"'), 'CSV: aspas dobradas e fórmula neutralizada');
      r.check(lines.includes(`"${d}/${m}/${y}";"Despesa";"1,00";"Compra 01";"Lazer";"Banco Novo";"Efetuada"`), 'CSV: data, valor e nomes no formato brasileiro', lines[1]);

      // "Todo o período" vai da transação mais antiga à mais recente: entram também a antiga e a futura.
      const csvTudo = fs.readFileSync(await exportAs('CSV', '.csv', { fullPeriod: true }), 'utf8');
      const linhasTudo = csvTudo.replace(/^\ufeff/, '').split('\r\n');
      r.check(
        linhasTudo.length === 50 && csvTudo.includes('"Antiga"') && csvTudo.includes('"Futura"'),
        'Exportar com "Todo o período": inclui todas as 49 transações',
        `${linhasTudo.length - 1} linha(s)`
      );

      // Importar de volta o CSV exportado, no mesmo banco: tudo já existe, nada é duplicado.
      const reimport = path.join(downloads, 'extrato.csv');
      fs.writeFileSync(reimport, csvTudo);
      await page.getByRole('button', { name: 'Importar', exact: true }).click();
      await dialog().locator('input[type="file"]').setInputFiles(reimport);
      await dialog().getByText(/49 transações encontradas no arquivo\. 0 pendentes/).waitFor();
      r.ok('Reimportação: o CSV exportado pelo app é lido por inteiro (49 linhas, nada a conciliar)');
      await dialog().getByRole('button', { name: 'Próximo' }).click();
      await dialog().getByRole('button', { name: 'Próximo' }).click();
      await pick(dialog().getByRole('combobox', { name: 'Banco' }), 'Banco Novo');
      await dialog().getByRole('button', { name: 'Próximo' }).click();
      await dialog().getByText(/49 transações já existem/).waitFor();
      r.check(
        await dialog().getByRole('button', { name: /Importar/ }).isDisabled(),
        'Reimportação: as 49 já existem e o botão Importar fica desativado (nada duplicado)'
      );
      await shot('10-reimportacao-repetidas');
      await dialog().getByRole('button', { name: 'Cancelar' }).click();
      await dialog().waitFor({ state: 'detached' });

      // CSV no formato dos bancos e do Excel em português, gravado em Windows-1252.
      const [yy, mm] = today.split('-');
      const d1 = `01/${mm}/${yy}`;
      const brCsv = path.join(downloads, 'extrato-banco.csv');
      fs.writeFileSync(
        brCsv,
        Buffer.from(
          [
            'Data;Histórico;Valor;Tipo;Categoria',
            `${d1};Salário de dezembro;1.234,56;Crédito;Salário`,
            `${d1};Padaria São João;-12,30;;alimentação`,
            `${d1};Transferência recebida;50,00;;Lazer`,
            '32/13/2026;Linha quebrada;10,00;despesa;Lazer'
          ].join('\r\n'),
          'latin1'
        )
      );
      await page.getByRole('button', { name: 'Importar', exact: true }).click();
      await dialog().locator('input[type="file"]').setInputFiles(brCsv);
      await dialog().getByText(/3 transações encontradas no arquivo\. 1 pendente de conciliação/).waitFor();
      r.check(await dialog().getByText(/Linha 5: Data inválida/).isVisible(), 'Importação BR: linha com data inexistente é recusada e mostrada');
      await shot('11-importacao-formato-br');
      await dialog().getByRole('button', { name: 'Próximo' }).click();
      // "Preencher as que faltam": completa de uma vez o tipo das linhas sem tipo.
      await pick(dialog().getByRole('combobox', { name: /Tipo \(1 sem tipo\)/ }), '📈 Receita');
      await dialog().getByRole('button', { name: 'Aplicar' }).click();
      await dialog().getByText(/Todas as transações já estão conciliadas/).waitFor();
      r.ok('Importação: "Preencher as que faltam" completa o tipo das linhas sem tipo');
      await dialog().getByRole('button', { name: 'Próximo' }).click();
      await pick(dialog().getByRole('combobox', { name: 'Banco' }), 'Banco Novo');
      await dialog().getByRole('button', { name: 'Próximo' }).click();
      await dialog().getByRole('button', { name: /Importar/ }).click();
      await dialog().waitFor({ state: 'detached' });

      const importadas = await page.evaluate(async () =>
        (await window.api.listTransactions())
          .filter((t) => ['Salário de dezembro', 'Padaria São João', 'Transferência recebida', 'Linha quebrada'].includes(t.description))
          .map((t) => `${t.description}|${t.transactionType}|${t.amount}|${t.category && t.category.name}|${t.occurredOn}`)
          .sort()
      );
      const firstDay = `${yy}-${mm}-01`;
      r.check(
        JSON.stringify(importadas) ===
          JSON.stringify([
            `Padaria São João|despesa|12.3|Alimentação|${firstDay}`,
            `Salário de dezembro|receita|1234.56|Salário|${firstDay}`,
            `Transferência recebida|receita|50|Lazer|${firstDay}`
          ]),
        'Importação BR: 1.234,56, valor negativo, acentos (Windows-1252), categoria pelo nome e tipo conciliado',
        importadas.join(' ; ').slice(0, 160)
      );
      fs.rmSync(downloads, { recursive: true, force: true });
    }

    await page.getByRole('button', { name: 'Sair' }).click();
    await page.getByRole('button', { name: 'Entrar' }).waitFor();
    r.ok('Sair volta para o login');

    if (scenario === 'novo') {
      // Navegar para fora do app é bloqueado pelo processo principal. Fica por último porque o
      // Playwright passa a esperar essa navegação, que nunca termina; o reload no fim o libera.
      const antes = page.url();
      await page.evaluate(() => {
        window.location.href = 'https://example.com';
      });
      await page.waitForTimeout(1500);
      const depois = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getURL());
      r.check(depois === antes, 'Navegar para fora do app é bloqueado', depois.slice(0, 70));
      await page.reload();
      await page.getByRole('button', { name: 'Entrar' }).waitFor();
    }

    if (scenario === 'dados') {
      // Isolamento: outra pessoa no mesmo computador não vê nada da Ana.
      // (O link "Cadastre-se" some quando já há usuários; a rota continua acessível.)
      await page.evaluate(() => {
        window.location.hash = '#/register';
      });
      await page.getByLabel('Nome').fill('Carla Outra');
      await page.getByLabel('E-mail').fill('carla@exemplo.com');
      await page.getByLabel('Senha', { exact: true }).fill('senha1234');
      await page.getByRole('button', { name: 'Cadastrar' }).click();
      await page.getByText('Olá, Carla Outra').waitFor();
      await expectSaldo('R$ 0,00', 'Outra pessoa: saldo zerado');
      r.check(await page.getByText(/Você ainda não lançou nenhuma transação/).isVisible(), 'Outra pessoa: não vê as transações da Ana');

      await page.getByRole('link', { name: 'Bancos', exact: true }).click();
      await page.getByText(/Você ainda não cadastrou nenhum banco/).waitFor();
      r.ok('Outra pessoa: não vê os bancos da Ana');
      await shot('08-outra-pessoa');

      // Mesmo pedindo os dados da Ana pelo e-mail, direto pela API das telas, nada vem:
      // o processo principal usa a sessão e ignora o usuário enviado.
      const pedidoMalicioso = await page.evaluate(() => window.api.listTransactions('ana.teste@exemplo.com'));
      r.check(Array.isArray(pedidoMalicioso) && pedidoMalicioso.length === 0, 'Pedir dados de outro e-mail pela API não devolve nada', `${pedidoMalicioso.length} transação(ões)`);

      // Mesmo sabendo o ID de uma transação da Ana, a Carla não consegue alterá-la nem excluí-la:
      // o processo principal confere o dono pela sessão.
      const salarioAna = await readTransaction(dbPath, 'Salário');
      const tentativas = await page.evaluate(async (id) => ({
        editar: await window.api.updateTransaction(id, { description: 'Invadido', amount: 1 }),
        status: await window.api.updateTransactionStatus(id, 0),
        excluir: await window.api.deleteTransaction(id)
      }), salarioAna.id);
      r.check(
        !tentativas.editar.success && !tentativas.status.success && !tentativas.excluir.success,
        'Outra pessoa não edita, não muda o status nem exclui transação alheia pelo ID',
        JSON.stringify(tentativas).slice(0, 120)
      );
      const salarioDepois = await readTransaction(dbPath, 'Salário');
      r.check(
        salarioDepois && salarioDepois.status === 1 && salarioDepois.deletedAt === null && salarioDepois.amountCents === 420000,
        'A transação da Ana continua intacta no banco de dados',
        JSON.stringify(salarioDepois)
      );

      await page.getByRole('button', { name: 'Voltar para o início' }).click();
      await page.getByRole('button', { name: 'Sair' }).click();
      await page.getByRole('button', { name: 'Entrar' }).waitFor();
      const aposSair = await page.evaluate(() =>
        window.api.listBanks().then(
          () => 'respondeu',
          (error) => String(error.message || error)
        )
      );
      r.check(/Faça login/.test(aposSair), 'Depois de sair, o processo principal recusa responder', aposSair.slice(0, 90));
    }
  } catch (error) {
    r.fail('Roteiro interrompido', error.message.split('\n')[0]);
    if (process.env.E2E_DEBUG) console.log(error.message.split('\n').slice(0, 12).join('\n'));
    await shot('99-erro').catch(() => {});
  } finally {
    r.check(audited > 0 && seriousProblems === 0, `Acessibilidade (axe-core): nenhum problema grave nas ${audited} telas auditadas`);
    r.check(failedRequests.length === 0, 'Nenhum arquivo da interface faltando', failedRequests.join(', '));
    r.check(consoleErrors.length === 0, 'Sem erros no console da interface', consoleErrors.slice(0, 3).join(' | '));
    await app.close();
  }
  return r.results;
}

// As telas abertas fora do Electron (sem preload, como num navegador).
async function runBrowserScenario() {
  const r = createReporter('navegador');
  const app = await _electron.launch({ executablePath: ELECTRON, args: [path.join(__dirname, 'web-main.js')], cwd: PROJECT_DIR });
  const page = await app.firstWindow();
  page.setDefaultTimeout(15000);
  const consoleErrors = [];
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
  page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message));

  try {
    await page.getByRole('heading', { name: 'Abra pelo aplicativo' }).waitFor();
    r.ok('Fora do Electron, mostra a tela "Abra pelo aplicativo" (antes: tela em branco)');
    r.check(await page.getByText('npm start').isVisible(), 'Explica como abrir o aplicativo');
    const semApi = await page.evaluate(() => typeof window.api);
    r.check(semApi === 'undefined', 'Nenhuma API falsa é criada no navegador', semApi);
    await page.screenshot({ path: path.join(OUTPUT_DIR, 'navegador-01-abra-pelo-aplicativo.png') });
  } catch (error) {
    r.fail('Roteiro interrompido', error.message.split('\n')[0]);
    await page.screenshot({ path: path.join(OUTPUT_DIR, 'navegador-99-erro.png') }).catch(() => {});
  } finally {
    r.check(consoleErrors.length === 0, 'Sem erros no console (antes: erro do adaptador web e recursão)', consoleErrors.slice(0, 3).join(' | '));
    await app.close();
  }
  return r.results;
}

(async () => {
  fs.rmSync(OUTPUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'financas-e2e-'));
  const results = [];
  const { startFakeSupabase } = await import(require('url').pathToFileURL(path.join(__dirname, '../helpers/fakeSupabase.js')).href);
  const fake = await startFakeSupabase();
  cloudEnv = { FINANCE_CLOUD_URL: fake.url, FINANCE_CLOUD_KEY: fake.publishableKey };

  try {
    const dadosDb = path.join(tmp, 'dados.sqlite');
    await seedDatabase(dadosDb);
    // Simula uma cópia de segurança antiga, sem criptografia, feita por uma versão anterior.
    fs.mkdirSync(path.join(tmp, 'backups'), { recursive: true });
    fs.copyFileSync(dadosDb, path.join(tmp, 'backups', 'finance-antes-migracao-antiga.sqlite'));
    results.push(...(await runScenario('dados', dadosDb)));
    results.push(...(await runScenario('novo', path.join(tmp, 'novo.sqlite'))));
    // Os cenários anteriores não conectam à nuvem: nada deve ter chegado a ela.
    const before = fake.calls.length;
    results.push(...(await runCloudScenario({ tmp, fake, env: cloudEnv, ELECTRON, PROJECT_DIR, OUTPUT_DIR, createReporter, audit: auditPage })));
    const quiet = createReporter('nuvem');
    quiet.check(before === 0, 'Quem não conecta à nuvem não faz nenhuma chamada a ela', `${before} chamada(s)`);
    results.push(...quiet.results);
    // A versão web, com a conta da nuvem criada no cenário "nuvem" (senha trocada nele).
    results.push(...(await runWebScenario({ fake, ELECTRON, PROJECT_DIR, OUTPUT_DIR, createReporter, audit: auditPage, account: { email: 'ana.nuvem@exemplo.com', password: 'nuvem5678' } })));
    results.push(...(await runBrowserScenario()));
  } finally {
    await fake.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  fs.writeFileSync(path.join(OUTPUT_DIR, 'resultado.json'), JSON.stringify(results, null, 2));
  fs.writeFileSync(path.join(OUTPUT_DIR, 'acessibilidade.json'), JSON.stringify(a11yFindings, null, 2));
  const telas = new Set(results.filter((r) => r.scenario !== 'navegador').map((r) => r.scenario)).size;
  console.log(`Acessibilidade (axe-core): ${a11yFindings.length} problema(s) nas telas auditadas de ${telas} cenário(s). Detalhes em tests/e2e/output/acessibilidade.json`);
  const failures = results.filter((r) => r.icon === '❌');
  // Avisos (como uma captura de tela que não foi feita) não contam como verificação nem como falha.
  const oks = results.filter((r) => r.icon === '✅').length;
  const warnings = results.filter((r) => r.icon.startsWith('⚠')).length;
  console.log(`\n${oks} verificações ok, ${failures.length} falha(s)${warnings ? `, ${warnings} aviso(s)` : ''}. Capturas em tests/e2e/output/`);
  process.exit(failures.length ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
