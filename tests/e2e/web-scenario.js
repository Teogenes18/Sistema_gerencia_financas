/**
 * Cenário "web" do teste de interface: a versão web compilada (dist-web/), servida
 * por um servidor local e aberta como num navegador comum, falando com o Supabase
 * falso. Usa a conta da nuvem criada pelo cenário "nuvem" (desktop), para conferir
 * que web e desktop veem os mesmos dados.
 */
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { _electron } = require('playwright-core');

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff': 'font/woff', '.woff2': 'font/woff2', '.json': 'application/json' };

// O mesmo caminho do GitHub Pages: o site não fica na raiz do endereço.
const BASE = '/Sistema_gerencia_financas/';

/**
 * Servidor estático do dist-web no caminho do GitHub Pages, com o config.json do
 * Supabase falso (no lugar do que o build grava) e a CSP liberando o endereço dele.
 */
function serveWeb(dir, fake) {
  const origin = new URL(fake.url).origin;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (!url.pathname.startsWith(BASE)) {
      res.writeHead(404);
      return res.end();
    }
    const relative = url.pathname.slice(BASE.length);
    if (relative === 'config.json') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ url: fake.url, publishableKey: fake.publishableKey }));
    }
    const file = path.join(dir, relative === '' ? 'index.html' : decodeURIComponent(relative));
    if (!file.startsWith(dir) || !fs.existsSync(file)) {
      res.writeHead(404);
      return res.end();
    }
    let body = fs.readFileSync(file);
    if (file.endsWith('index.html')) body = Buffer.from(String(body).replace(/connect-src ([^;"]*)/, `connect-src $1 ${origin}`));
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(body);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function runWebScenario({ fake, ELECTRON, PROJECT_DIR, OUTPUT_DIR, createReporter, audit, account }) {
  const scenario = 'web';
  const r = createReporter(scenario);
  const distWeb = path.join(PROJECT_DIR, 'dist-web');
  if (!fs.existsSync(path.join(distWeb, 'index.html'))) {
    r.fail('Versão web compilada não encontrada (rode npm run build:web)');
    return r.results;
  }
  const server = await serveWeb(distWeb, fake);
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'financas-web-'));
  const env = { ...process.env, WEB_URL: `http://127.0.0.1:${server.address().port}${BASE}`, WEB_USER_DATA: userData };
  delete env.NODE_ENV;
  const app = await _electron.launch({ executablePath: ELECTRON, args: [path.join(__dirname, 'web-main.js')], cwd: PROJECT_DIR, env });
  const page = await app.firstWindow();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  const dialog = () => page.getByRole('dialog');
  const pick = async (combobox, option) => {
    await combobox.click();
    await page.getByRole('option', { name: option, exact: true }).click();
  };
  const shot = async (name) => {
    await page.screenshot({ path: path.join(OUTPUT_DIR, `${scenario}-${name}.png`), timeout: 10000 }).catch((error) => r.warn(`Captura "${name}" não foi feita`, error.message.split('\n')[0]));
    await audit(page, scenario, name, r);
  };
  // Um celular de verdade (a emulação de aparelho móvel do Chromium respeita a tag
  // viewport do HTML, como o navegador do celular). Só redimensionar a janela não pega
  // uma página sem essa tag, que no celular abriria encolhida, com 980 px de largura.
  let cdp = null;
  const mobile = async (on) => {
    cdp = cdp || (await page.context().newCDPSession(page));
    if (on) await cdp.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
    else await cdp.send('Emulation.clearDeviceMetricsOverride');
  };
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const login = async (email, senha) => {
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha').fill(senha);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await page.getByText(/Bem-vindo,/).waitFor();
  };

  try {
    await page.getByRole('heading', { name: 'Login' }).waitFor({ timeout: 30000 });
    r.check(!(await page.getByText('Abra pelo aplicativo').count()), 'A versão web abre a tela de login (e não "Abra pelo aplicativo")');
    const noApi = await page.evaluate(() => typeof window.api === 'undefined' && typeof window.__ELECTRON__ === 'undefined');
    r.check(noApi, 'É um navegador comum: sem a ponte do aplicativo desktop');
    await shot('01-login');

    // Cadastro na web: cria a conta da nuvem, que é a conta do app.
    await page.getByRole('link', { name: 'Cadastre-se' }).click();
    await page.getByLabel('Nome').fill('Bia Web');
    await page.getByLabel('E-mail').fill('bia.web@exemplo.com');
    await page.getByLabel('Senha').fill('senha1234');
    await page.getByRole('button', { name: 'Cadastrar' }).click();
    await page.getByText('Usuário cadastrado com sucesso.').waitFor();
    r.check(fake.accounts.has('bia.web@exemplo.com'), 'Cadastro na web cria a conta na nuvem');
    await page.getByRole('button', { name: 'Entrar' }).waitFor();
    await login('bia.web@exemplo.com', 'senha1234');
    r.check(await page.getByText('Bem-vindo, Bia Web').isVisible(), 'Login na web mostra o nome do cadastro');
    await page.getByRole('button', { name: 'Sair' }).click();
    await page.getByRole('heading', { name: 'Login' }).waitFor();

    // A conta criada no desktop (cenário "nuvem"): a web vê os mesmos dados.
    await login(account.email, account.password);
    await page.getByText('Feira do notebook').waitFor();
    r.ok('A web mostra a transação lançada no desktop');
    await shot('02-inicio');

    const desc = 'Mercado pela web';
    await page.getByRole('button', { name: 'Adicionar Transação' }).click();
    await pick(dialog().getByRole('combobox', { name: 'Tipo' }), 'Despesa');
    await dialog().getByLabel('Valor').fill('19.90');
    await dialog().getByLabel('Descrição').fill(desc);
    await pick(dialog().getByRole('combobox', { name: 'Categoria' }), 'Alimentação');
    await pick(dialog().getByRole('combobox', { name: 'Banco' }), 'Nubank');
    await dialog().getByRole('button', { name: 'Salvar Transação' }).click();
    await page.getByText(desc).waitFor();
    r.ok('Lançar uma transação na web');

    await page.getByRole('button', { name: 'Sincronização' }).click();
    await page.getByRole('heading', { name: 'Conectado' }).waitFor();
    r.check(!(await page.getByRole('button', { name: 'Desconectar' }).count()), 'Na web, a sincronização não tem "Desconectar" (sair é o "Sair")');
    await page.getByRole('button', { name: 'Sincronizar agora' }).click();
    await page.getByText(/^Sincronizado/).waitFor();
    const inCloud = (await fake.cloud.db.query('select 1 from public.transactions where description = $1', [desc])).rows.length;
    r.check(inCloud === 1, 'O que foi lançado na web chegou à nuvem');
    await shot('03-sincronizacao');

    // Telas num celular: a página usa a largura do aparelho e nada passa da tela para os lados.
    await mobile(true);
    await page.waitForTimeout(400);
    const layoutWidth = await page.evaluate(() => window.innerWidth);
    r.check(layoutWidth === 375, 'Celular: a página usa a largura do aparelho (tag viewport), e não a de um computador', `${layoutWidth}px`);
    const screens = [
      ['Sincronização', null],
      ['Início', async () => page.getByRole('button', { name: 'Voltar para o Dashboard' }).click()],
      ['Meus Bancos', async () => page.getByRole('button', { name: 'Meus Bancos' }).click()],
      ['Categorias', async () => {
        await page.getByRole('button', { name: 'Voltar para o Dashboard' }).click();
        await page.getByRole('button', { name: 'Categorias' }).click();
      }],
      ['Gráficos', async () => {
        await page.getByRole('button', { name: 'Voltar para o Dashboard' }).click();
        await page.getByRole('button', { name: 'Gráficos' }).click();
      }],
      ['Backup', async () => {
        await page.getByRole('button', { name: 'Voltar' }).first().click();
        await page.getByRole('button', { name: 'Backup' }).click();
      }]
    ];
    for (const [name, go] of screens) {
      if (go) await go();
      await page.waitForTimeout(600);
      const extra = await overflow();
      r.check(extra <= 0, `Celular (375 px): "${name}" cabe na tela, sem rolagem para os lados`, `${extra}px a mais`);
      await shot(`04-celular-${name.toLowerCase().replace(/[^a-z]+/g, '-')}`);
    }
    await mobile(false);

    await page.getByRole('button', { name: 'Voltar para o Dashboard' }).click();
    await page.getByRole('button', { name: 'Sair' }).click();
    await page.getByRole('heading', { name: 'Login' }).waitFor();
    const saved = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const request = indexedDB.open('gerenciador-financas', 1);
          request.onsuccess = () => {
            const db = request.result;
            const keys = db.transaction('estado').objectStore('estado').getAllKeys();
            keys.onsuccess = () => {
              resolve(keys.result.length);
              db.close();
            };
          };
          request.onerror = () => resolve(-1);
        })
    );
    r.check(saved === 0, 'Sair na web apaga os dados guardados no navegador (nada ficou pendente)', `${saved} registro(s)`);
    r.check(errors.length === 0, 'Web: sem erros no console', errors.slice(0, 3).join(' | '));
  } catch (error) {
    r.fail('Cenário da web interrompido', error.message.split('\n')[0]);
    await page.screenshot({ path: path.join(OUTPUT_DIR, `${scenario}-99-erro.png`) }).catch(() => {});
  } finally {
    await app.close().catch(() => {});
    server.close();
    fs.rmSync(userData, { recursive: true, force: true });
  }
  return r.results;
}

module.exports = { runWebScenario };
