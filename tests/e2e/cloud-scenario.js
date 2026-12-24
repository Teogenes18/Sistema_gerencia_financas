/**
 * Cenário "nuvem" do teste de interface: dois computadores (dois bancos de dados do
 * app, abertos um de cada vez) sincronizando por um Supabase falso
 * (tests/helpers/fakeSupabase.js). Nenhum teste fala com a nuvem de verdade.
 */
const fs = require('fs');
const path = require('path');
const { _electron } = require('playwright-core');

/**
 * @param {object} deps
 * @param {string} deps.tmp pasta temporária dos bancos
 * @param {object} deps.fake o Supabase falso
 * @param {object} deps.env variáveis que apontam o app para o Supabase falso
 * @param {Function} deps.createReporter, deps.audit(page, scenario, name, r)
 */
async function runCloudScenario({ tmp, fake, env: cloudEnv, ELECTRON, PROJECT_DIR, OUTPUT_DIR, createReporter, audit }) {
  const scenario = 'nuvem';
  const r = createReporter(scenario);
  const cloudEmail = 'ana.nuvem@exemplo.com';
  let cloudPassword = 'nuvem1234';

  async function open(name) {
    const env = { ...process.env, ...cloudEnv, FINANCE_DB_STORAGE: path.join(tmp, `${name}.sqlite`) };
    delete env.NODE_ENV;
    const app = await _electron.launch({ executablePath: ELECTRON, args: [PROJECT_DIR], cwd: PROJECT_DIR, env });
    const page = await app.firstWindow();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    await page.getByRole('button', { name: 'Entrar' }).waitFor({ timeout: 30000 });
    return { app, page, errors };
  }

  const shot = async (page, name) => {
    // Afasta o mouse: a dica de um botão da barra superior (ex.: "Sincronização") fecha antes da captura.
    await page.mouse.move(1, 1);
    await page.waitForTimeout(500);
    await page
      .screenshot({ path: path.join(OUTPUT_DIR, `${scenario}-${name}.png`), timeout: 10000 })
      .catch((error) => r.warn(`Captura "${name}" não foi feita`, error.message.split('\n')[0]));
    await audit(page, scenario, name, r);
  };

  async function login(page, email) {
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha', { exact: true }).fill('senha1234');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await page.getByText(/Bem-vindo,/).waitFor();
  }

  async function registerAndLogin(page, nome, email) {
    await page.getByRole('link', { name: 'Cadastre-se' }).click();
    await page.getByLabel('Nome').fill(nome);
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha', { exact: true }).fill('senha1234');
    await page.getByRole('button', { name: 'Cadastrar' }).click();
    await page.getByText('Usuário cadastrado com sucesso.').waitFor();
    await page.getByRole('button', { name: 'Entrar' }).waitFor();
    await login(page, email);
  }

  async function openSyncScreen(page) {
    await page.getByRole('button', { name: 'Sincronização' }).click();
    await page.getByRole('heading', { name: 'Sincronização', level: 1 }).waitFor();
  }

  const cloudRows = async (sql) => (await fake.cloud.db.query(sql)).rows;
  const until = async (check, timeout = 15000) => {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      if (await check()) return true;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    return false;
  };

  let a;
  let b;
  try {
    // Primeiro computador: cria a conta local, um banco e a conta da nuvem.
    a = await open('nuvem-a');
    await registerAndLogin(a.page, 'Ana Desktop', 'ana.desktop@exemplo.com');
    await a.page.evaluate(() => window.api.addBank({ nome: 'Nubank', saldo: 500 }));
    await openSyncScreen(a.page);
    await a.page.getByRole('heading', { name: 'Conectar à nuvem' }).waitFor();
    await shot(a.page, '01-desconectado');
    r.ok('Tela de sincronização abre, desconectada');

    await a.page.getByLabel('E-mail da nuvem').fill(cloudEmail);
    await a.page.getByLabel('Senha da nuvem').fill('fraca');
    await a.page.getByRole('button', { name: 'Criar conta na nuvem' }).click();
    await a.page.getByText(/Senha fraca/).waitFor();
    r.check(fake.accounts.size === 0, 'Senha fraca é recusada antes de criar a conta na nuvem');

    await a.page.getByLabel('Senha da nuvem').fill(cloudPassword);
    await a.page.getByRole('button', { name: 'Criar conta na nuvem' }).click();
    await a.page.getByText(`Conectado como ${cloudEmail}`).waitFor();
    await a.page.getByRole('heading', { name: 'Conectado' }).waitFor();
    r.ok('Criar conta na nuvem conecta e sincroniza');
    await shot(a.page, '02-conectado');
    const banks = await cloudRows('select name from public.banks');
    r.check(banks.length === 1 && banks[0].name === 'Nubank', 'O banco do primeiro computador chegou à nuvem', JSON.stringify(banks));

    const sessionDir = path.join(tmp, 'nuvem');
    const files = fs.existsSync(sessionDir) ? fs.readdirSync(sessionDir).filter((f) => f.endsWith('.bin')) : [];
    const raw = files.length ? fs.readFileSync(path.join(sessionDir, files[0])) : Buffer.from('');
    r.check(
      files.length === 1 && !raw.includes('refresh_token') && !raw.includes(cloudEmail),
      'Login da nuvem guardado criptografado pelo cofre do sistema (nada legível no arquivo)',
      `${files.length} arquivo(s)`
    );

    // A mesma tela numa janela estreita, como a de um celular.
    await a.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(380, 800));
    await a.page.waitForTimeout(500);
    await shot(a.page, '03-janela-estreita');
    const overflow = await a.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    r.check(overflow <= 0, 'Tela de sincronização cabe numa janela de 380 px, sem rolagem para os lados', `${overflow}px a mais`);
    r.check(a.errors.length === 0, 'Primeiro computador: sem erros no console', a.errors.slice(0, 3).join(' | '));
    await a.app.close();
    a = null;

    // Segundo computador: outra conta local, com dados próprios, entra na mesma conta da nuvem.
    b = await open('nuvem-b');
    await registerAndLogin(b.page, 'Ana Notebook', 'ana.notebook@exemplo.com');
    await b.page.evaluate(async () => {
      const categories = await window.api.listCategories();
      const food = categories.find((c) => c.name === 'Alimentação');
      return window.api.addTransaction({
        transactionType: 'despesa', amount: 32.5, occurredOn: '2026-03-10', description: 'Feira do notebook', categoryId: food.id, bankId: null, status: 1
      });
    });
    await openSyncScreen(b.page);
    await b.page.getByLabel('E-mail da nuvem').fill(cloudEmail);
    await b.page.getByLabel('Senha da nuvem').fill('errada123');
    await b.page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await b.page.getByText('E-mail ou senha da nuvem incorretos.').waitFor();
    r.ok('Senha da nuvem errada é recusada');

    await b.page.getByLabel('Senha da nuvem').fill(cloudPassword);
    await b.page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await b.page.getByText(/foram juntados aos que já estavam na nuvem/).waitFor();
    r.ok('Entrar no segundo computador junta os dados dos dois');
    const bBanks = await b.page.evaluate(() => window.api.listBanks());
    r.check(bBanks.some((bank) => bank.name === 'Nubank'), 'O segundo computador recebeu o banco criado no primeiro');
    const txInCloud = await cloudRows('select description from public.transactions');
    r.check(txInCloud.length === 1 && txInCloud[0].description === 'Feira do notebook', 'A transação do segundo computador chegou à nuvem');

    await b.page.getByRole('button', { name: 'Sincronizar agora' }).click();
    await b.page.getByText(/^Sincronizado/).waitFor();
    r.ok('Sincronizar agora');

    await b.page.getByRole('button', { name: 'Trocar senha da nuvem' }).click();
    const passwordDialog = b.page.getByRole('dialog');
    await passwordDialog.getByLabel('Senha atual').fill(cloudPassword);
    await passwordDialog.getByLabel('Nova senha', { exact: true }).fill('nuvem5678');
    await passwordDialog.getByLabel('Confirme a nova senha').fill('nuvem5678');
    await shot(b.page, '04-trocar-senha');
    await passwordDialog.getByRole('button', { name: 'Trocar senha' }).click();
    await b.page.getByText('Senha da nuvem trocada.').waitFor();
    cloudPassword = 'nuvem5678';
    r.ok('Trocar a senha da nuvem sem e-mail');

    await b.page.getByRole('button', { name: 'Desconectar' }).click();
    await b.page.getByRole('dialog').getByRole('button', { name: 'Desconectar' }).click();
    await b.page.getByText(/Desconectado da nuvem/).waitFor();
    await b.page.getByRole('heading', { name: 'Conectar à nuvem' }).waitFor();
    const stillThere = await b.page.evaluate(() => window.api.listBanks());
    r.check(stillThere.some((bank) => bank.name === 'Nubank'), 'Desconectar mantém os dados no computador');
    r.check(b.errors.length === 0, 'Segundo computador: sem erros no console', b.errors.slice(0, 3).join(' | '));
    await b.app.close();
    b = null;

    // O primeiro computador, ao abrir de novo, recebe sozinho o que o segundo lançou.
    a = await open('nuvem-a');
    await login(a.page, 'ana.desktop@exemplo.com');
    const received = await until(async () => {
      const list = await a.page.evaluate(() => window.api.listTransactions());
      return list.some((t) => t.description === 'Feira do notebook');
    });
    r.check(received, 'Ao abrir o app, o primeiro computador recebe sozinho o que o segundo lançou');
    await openSyncScreen(a.page);
    await a.page.getByRole('heading', { name: 'Conectado' }).waitFor();
    r.ok('O login da nuvem continua valendo depois de reabrir o app');
    r.check(a.errors.length === 0, 'Primeiro computador (de novo): sem erros no console', a.errors.slice(0, 3).join(' | '));
  } catch (error) {
    r.fail('Cenário da nuvem interrompido', error.message.split('\n')[0]);
    for (const device of [a, b]) {
      if (device) await device.page.screenshot({ path: path.join(OUTPUT_DIR, `${scenario}-99-erro.png`) }).catch(() => {});
    }
  } finally {
    for (const device of [a, b]) if (device) await device.app.close().catch(() => {});
  }
  return r.results;
}

module.exports = { runCloudScenario };
