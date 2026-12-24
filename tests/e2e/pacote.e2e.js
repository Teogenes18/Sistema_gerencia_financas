/**
 * Teste do app EMPACOTADO (o que vai no instalador), sem instalar nada.
 *
 * Uso: npm run test:pacote   (gera o pacote com npm run dist antes)
 *
 * Abre release/win-unpacked/gerenciador-financas.exe com um banco temporário e
 * a atualização desligada, e confere o caminho principal pela tela (cadastro,
 * login, banco e saldo), a CSP, o banco criptografado e os Electron Fuses.
 *
 * Como os fuses desligam o depurador do Node (que o Playwright usa no
 * test:e2e), a tela é controlada pela porta de depuração do Chromium.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { chromium } = require('playwright-core');

const PROJECT_DIR = path.resolve(__dirname, '../..');
const EXE = path.join(PROJECT_DIR, 'release', 'win-unpacked', 'gerenciador-financas.exe');
const results = [];
const check = (cond, step, detail = '') => {
  results.push(cond);
  console.log(`${cond ? '✅' : '❌'} ${step}${detail ? ' — ' + detail : ''}`);
};

(async () => {
  if (!fs.existsSync(EXE)) throw new Error('Pacote não encontrado. Rode "npm run dist" antes.');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'financas-pacote-'));
  const env = { ...process.env, FINANCE_DB_STORAGE: path.join(dir, 'finance.sqlite'), FINANCE_DISABLE_UPDATES: '1' };
  delete env.NODE_ENV;
  delete env.ELECTRON_RUN_AS_NODE;
  const port = 9300 + Math.floor(Math.random() * 500);
  const app = spawn(EXE, [`--remote-debugging-port=${port}`], { env, stdio: 'ignore' });

  try {
    let browser;
    for (let i = 0; i < 60 && !browser; i++) {
      try {
        browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
      } catch {
        await new Promise((r) => setTimeout(r, 500));
      }
    }
    if (!browser) throw new Error('O app empacotado não abriu.');
    const page = browser.contexts()[0].pages()[0];
    page.setDefaultTimeout(30000);
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));

    await page.getByRole('link', { name: 'Cadastre-se' }).waitFor();
    check(page.url().includes('app.asar'), 'Abre as telas de dentro do app.asar');
    check(await page.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]') !== null), 'CSP presente');
    await page.getByRole('link', { name: 'Cadastre-se' }).click();
    await page.getByLabel('Nome').fill('Pessoa Teste');
    await page.getByLabel('E-mail').fill('teste@pacote.com');
    await page.getByLabel('Senha', { exact: true }).fill('senha1234');
    await page.getByRole('button', { name: 'Cadastrar' }).click();
    await page.getByText('Usuário cadastrado com sucesso.').waitFor();
    await page.getByRole('button', { name: 'Entrar' }).waitFor();
    await page.getByLabel('E-mail').fill('teste@pacote.com');
    await page.getByLabel('Senha', { exact: true }).fill('senha1234');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await page.getByText(/Bem-vindo,/).waitFor();
    check(true, 'Cadastro e login');
    await page.getByRole('link', { name: 'Bancos', exact: true }).click();
    await page.getByRole('button', { name: 'Novo Banco' }).click();
    await page.getByLabel('Nome do Banco').fill('Banco do Pacote');
    await page.getByLabel('Saldo Inicial').fill('1234.56');
    await page.getByRole('button', { name: 'Salvar Conta' }).click();
    await page.getByText('Banco cadastrado com sucesso!').waitFor();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Voltar para o Dashboard' }).click();
    const saldo = (await page.getByTestId('saldo-total').textContent()).replace(/\s/g, ' ');
    check(saldo.includes('1.234,56'), 'Banco cadastrado aparece no saldo total', saldo);
    check(errors.length === 0, 'Sem erros no console', errors.slice(0, 2).join(' | '));
    await browser.close();
  } finally {
    spawnSync('taskkill', ['/PID', String(app.pid), '/T', '/F'], { stdio: 'ignore' });
    await new Promise((r) => setTimeout(r, 1500));
  }

  const bytes = fs.readFileSync(env.FINANCE_DB_STORAGE);
  check(bytes.subarray(0, 15).toString() !== 'SQLite format 3' && !bytes.includes('teste@pacote.com'), 'Banco criado pelo pacote está criptografado');

  const { getCurrentFuseWire, FuseV1Options } = require('@electron/fuses');
  const wire = await getCurrentFuseWire(EXE);
  const off = (name) => wire[FuseV1Options[name]] === 48;
  const on = (name) => wire[FuseV1Options[name]] === 49;
  check(off('RunAsNode') && off('EnableNodeOptionsEnvironmentVariable') && off('EnableNodeCliInspectArguments'), 'Fuses: sem RunAsNode, NODE_OPTIONS nem --inspect');
  check(on('EnableEmbeddedAsarIntegrityValidation') && on('OnlyLoadAppFromAsar'), 'Fuses: integridade do app.asar e só carrega o app.asar');

  const asNode = spawnSync(EXE, ['-e', 'console.log("RODOU_COMO_NODE")'], { env: { ...env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8', timeout: 15000 });
  check(!String(asNode.stdout).includes('RODOU_COMO_NODE'), 'Na prática, ELECTRON_RUN_AS_NODE não transforma o app em Node');

  fs.rmSync(dir, { recursive: true, force: true });
  const failures = results.filter((r) => !r).length;
  console.log(`\n${results.length - failures} verificações ok, ${failures} falha(s).`);
  process.exit(failures ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
