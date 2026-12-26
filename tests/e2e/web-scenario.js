/**
 * Cenário "web" do teste de interface: o que vai para o GitHub Pages (dist-pages/: o
 * site oficial na raiz e a versão web em app/), servido por um servidor local e aberto
 * como num navegador comum, falando com o Supabase falso. Começa pelo site e entra no
 * app pelo botão "Usar no navegador". Usa a conta da nuvem criada pelo cenário "nuvem"
 * (desktop), para conferir que web e desktop veem os mesmos dados.
 */
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { _electron } = require('playwright-core');

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff': 'font/woff', '.woff2': 'font/woff2', '.json': 'application/json' };

// O mesmo caminho do GitHub Pages: o site não fica na raiz do endereço.
const BASE = '/Sistema_gerencia_financas/';

/**
 * Servidor estático do dist-pages no caminho do GitHub Pages, com o config.json do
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
    let relative = url.pathname.slice(BASE.length);
    if (relative === '' || relative.endsWith('/')) relative += 'index.html';
    if (relative === 'app/config.json') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ url: fake.url, publishableKey: fake.publishableKey }));
    }
    const file = path.join(dir, decodeURIComponent(relative));
    if (!file.startsWith(dir) || !fs.existsSync(file)) {
      // Como o GitHub Pages: um endereço que não existe mostra o 404.html do site.
      const notFound = path.join(dir, '404.html');
      res.writeHead(404, { 'content-type': 'text/html' });
      return res.end(fs.existsSync(notFound) ? fs.readFileSync(notFound) : '');
    }
    let body = fs.readFileSync(file);
    // Só o app fala com a nuvem: a CSP dele passa a liberar o endereço do Supabase falso.
    if (relative === 'app/index.html') body = Buffer.from(String(body).replace(/connect-src ([^;"]*)/, `connect-src $1 ${origin}`));
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(body);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function runWebScenario({ fake, ELECTRON, PROJECT_DIR, OUTPUT_DIR, createReporter, audit, account }) {
  const scenario = 'web';
  const r = createReporter(scenario);
  const distPages = path.join(PROJECT_DIR, 'dist-pages');
  if (!fs.existsSync(path.join(distPages, 'index.html')) || !fs.existsSync(path.join(distPages, 'app', 'index.html'))) {
    r.fail('Site e versão web compilados não encontrados (rode npm run build:pages)');
    return r.results;
  }
  const server = await serveWeb(distPages, fake);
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
  const mobile = async (on, size = { width: 375, height: 812 }) => {
    cdp = cdp || (await page.context().newCDPSession(page));
    if (on) await cdp.send('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: 2, mobile: true });
    else await cdp.send('Emulation.clearDeviceMetricsOverride');
  };
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  // Quando algo passa da largura: o elemento mais fundo que passa, para o relatório.
  const widest = () =>
    page.evaluate(() => {
      const limit = window.innerWidth;
      const fixed = (el) => {
        for (let e = el; e; e = e.parentElement) if (getComputedStyle(e).position === 'fixed') return true;
        return false;
      };
      const over = [...document.querySelectorAll('body *')].filter((el) => el.getBoundingClientRect().right > limit + 0.5 && !fixed(el));
      const leaves = over.filter((el) => !over.some((other) => other !== el && el.contains(other))).slice(0, 3);
      return leaves
        .map((leaf) => {
          const name = (leaf.className && String(leaf.className).split(' ').find((c) => c.startsWith('Mui'))) || leaf.tagName.toLowerCase();
          return ` (${name}: "${(leaf.textContent || '').trim().slice(0, 30)}", até ${Math.round(leaf.getBoundingClientRect().right)} px)`;
        })
        .join('');
    });
  const login = async (email, senha) => {
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(senha);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await page.getByText(/Olá,/).waitFor();
  };

  try {
    // O site oficial, na raiz do endereço (site/).
    await page.getByRole('heading', { level: 1, name: /Suas finanças organizadas/ }).waitFor({ timeout: 30000 });
    const siteCsp = await page.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content || '');
    r.check(siteCsp.includes("script-src 'none'") && siteCsp.includes("connect-src 'none'"), 'Site: CSP sem scripts e sem conexões', siteCsp.slice(0, 70));
    // Rola até o fim para carregar as imagens adiadas (loading="lazy").
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(800);
    const images = await page.evaluate(async () => {
      const all = [...document.images];
      await Promise.all(all.map((img) => (img.complete ? null : new Promise((done) => { img.onload = img.onerror = done; }))));
      return all.map((img) => [img.getAttribute('src'), img.naturalWidth]);
    });
    r.check(images.length >= 5 && images.every(([, width]) => width > 0), 'Site: a logo e as capturas do app carregam', images.filter(([, w]) => !w).map(([src]) => src).join(', ') || `${images.length} imagens`);
    await page.getByRole('navigation', { name: 'Seções do site' }).getByRole('link', { name: 'Baixar' }).click();
    await page.waitForTimeout(600);
    r.check((await page.evaluate(() => location.hash)) === '#baixar' && (await page.getByRole('heading', { name: 'Comece agora' }).isVisible()), 'Site: o menu leva à seção "Baixar"');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(400);
    await shot('00-site');
    for (const size of [{ width: 375, height: 812 }, { width: 320, height: 640 }]) {
      await mobile(true, size);
      await page.waitForTimeout(500);
      const extra = await overflow();
      r.check(extra <= 0, `Site no celular (${size.width} px): sem rolagem para os lados`, `${extra}px a mais${extra > 0 ? await widest() : ''}`);
      if (size.width === 375) await shot('00b-site-celular');
    }
    await mobile(false);
    await page.waitForTimeout(300);
    // Política de Privacidade e Termos de Uso, pelo rodapé.
    for (const [link, title, name] of [['Política de Privacidade', 'Política de Privacidade', '00c-privacidade'], ['Termos de uso', 'Termos de Uso', '00d-termos']]) {
      await page.getByRole('contentinfo').getByRole('link', { name: link }).click();
      await page.getByRole('heading', { level: 1, name: title }).waitFor();
      const csp = await page.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content || '');
      r.check(csp.includes("script-src 'none'"), `Site: a página "${title}" abre pelo rodapé, sem scripts`);
      await shot(name);
      await page.getByRole('link', { name: 'Voltar para o site' }).click();
      await page.getByRole('heading', { level: 1, name: /Suas finanças organizadas/ }).waitFor();
    }
    // Endereço que não existe, numa pasta qualquer: a página 404 do site, com os estilos.
    const siteUrl = page.url().split('#')[0];
    const errorsBefore = errors.length;
    await page.goto(new URL('pasta/que-nao-existe', siteUrl).href);
    await page.getByRole('heading', { level: 1, name: 'Página não encontrada' }).waitFor();
    // O navegador avisa no console o 404 que o próprio teste provocou: esse aviso não conta.
    for (let i = errors.length - 1; i >= errorsBefore; i--) if (/status of 404/.test(errors[i])) errors.splice(i, 1);
    const fundo404 = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    r.check(fundo404 === 'rgb(238, 243, 246)', 'Site: endereço que não existe mostra a página 404, com os estilos do site', fundo404);
    await shot('00e-404');
    // Compartilhamento e buscadores: a imagem de prévia e o mapa do site existem.
    // Pelo próprio teste (a CSP do site proíbe conexões a partir da página).
    const status = async (rel) => (await fetch(new URL(rel, siteUrl))).status;
    r.check((await status('compartilhar.png')) === 200 && (await status('sitemap.xml')) === 200, 'Site: a imagem de compartilhamento e o mapa do site estão publicados');
    await page.goto(siteUrl);
    await page.getByRole('heading', { level: 1, name: /Suas finanças organizadas/ }).waitFor();
    // Do site para o app: o botão "Usar no navegador" abre o app em app/.
    await page.getByRole('main').getByRole('link', { name: 'Usar no navegador' }).first().click();
    await page.getByTestId('boas-vindas').waitFor({ timeout: 30000 });
    r.check(new URL(page.url()).pathname === `${BASE}app/`, 'Site: "Usar no navegador" abre o app em app/', new URL(page.url()).pathname);
    // Boas-vindas: na web o app não sabe se a pessoa tem conta, e o convite para criar vem primeiro.
    const acoes = await page.getByTestId('boas-vindas').getByRole('link').allTextContents();
    r.check(acoes[0] === 'Criar conta grátis' && acoes[1] === 'Já tenho conta', 'Boas-vindas na web: "Criar conta grátis" e "Já tenho conta"', acoes.join(' | '));
    await page.waitForFunction(() => document.querySelector('[data-testid="boas-vindas"]').getAnimations({ subtree: true }).every((a) => a.playState === 'finished'), null, { timeout: 5000 });
    await shot('00f-boas-vindas');
    // Um toque pula a animação: tudo aparece na hora.
    const prontoNaHora = async () =>
      page.evaluate(() => {
        const root = document.querySelector('[data-testid="boas-vindas"]');
        const links = [...root.querySelectorAll('a')];
        return { animando: root.dataset.animando, opacidade: links.map((a) => getComputedStyle(a.parentElement).opacity).join(',') };
      });
    await page.reload();
    await page.getByTestId('boas-vindas').waitFor();
    await page.mouse.click(5, 5);
    await page.waitForTimeout(100);
    const pulou = await prontoNaHora();
    r.check(pulou.animando === 'nao' && pulou.opacidade === '1,1', 'Boas-vindas: um toque pula a animação', JSON.stringify(pulou));
    // Com "reduzir movimento" no sistema, a tela já abre pronta.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    await page.getByTestId('boas-vindas').waitFor();
    const semMovimento = await page.evaluate(() => {
      const root = document.querySelector('[data-testid="boas-vindas"]');
      return { animacoes: root.getAnimations({ subtree: true }).length, opacidade: getComputedStyle(root.querySelector('a').parentElement).opacity };
    });
    r.check(semMovimento.animacoes === 0 && semMovimento.opacidade === '1', 'Boas-vindas: com "reduzir movimento", abre pronta e sem animação', JSON.stringify(semMovimento));
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.getByRole('link', { name: 'Já tenho conta' }).click();
    await page.getByRole('heading', { name: 'Entrar' }).waitFor({ timeout: 30000 });
    await page.getByRole('heading', { name: 'Entrar' }).waitFor({ timeout: 30000 });
    r.check(!(await page.getByText('Abra pelo aplicativo').count()), 'A versão web abre a tela de login (e não "Abra pelo aplicativo")');
    const noApi = await page.evaluate(() => typeof window.api === 'undefined' && typeof window.__ELECTRON__ === 'undefined');
    r.check(noApi, 'É um navegador comum: sem a ponte do aplicativo desktop');
    await shot('01-login');

    // Cadastro na web: cria a conta da nuvem, que é a conta do app.
    await page.getByRole('link', { name: 'Cadastre-se' }).click();
    await page.getByLabel('Nome').fill('Bia Web');
    await page.getByLabel('E-mail').fill('bia.web@exemplo.com');
    await page.getByLabel('Senha', { exact: true }).fill('senha1234');
    await page.getByRole('button', { name: 'Cadastrar' }).click();
    // O cadastro já entra no app, com o nome digitado.
    await page.getByText('Olá, Bia Web').waitFor();
    r.check(fake.accounts.has('bia.web@exemplo.com'), 'Cadastro na web cria a conta na nuvem');
    r.ok('Cadastro na web entra direto e mostra o nome');
    await page.getByRole('button', { name: 'Sair' }).click();
    await page.getByRole('heading', { name: 'Entrar' }).waitFor();

    // A conta criada no desktop (cenário "nuvem"): a web vê os mesmos dados.
    await login(account.email, account.password);
    await page.getByText('Feira do notebook').waitFor();
    r.ok('A web mostra a transação lançada no desktop');
    await shot('02-inicio');

    // "Continuar conectado neste aparelho" vem marcado: fechar e abrir (aqui, recarregar)
    // não pede a senha de novo, e a tela volta com os mesmos dados.
    await page.reload();
    await page.getByText('Feira do notebook').waitFor();
    r.check(page.url().includes('#/home'), 'Continuar conectado: recarregar a página não pede o login de novo', page.url().split('#')[1]);

    // Desmarcada (num computador emprestado), o login vive só na página.
    await page.getByRole('button', { name: 'Sair' }).click();
    await page.getByRole('heading', { name: 'Entrar' }).waitFor();
    const caixa = page.getByRole('checkbox', { name: 'Continuar conectado neste aparelho' });
    r.check(await caixa.isChecked(), 'Continuar conectado: a caixa vem marcada');
    await caixa.uncheck();
    r.check(!(await caixa.isChecked()), 'Continuar conectado: dá para desmarcar');
    await login(account.email, account.password);
    await page.reload();
    await page.getByRole('heading', { name: 'Entrar' }).waitFor();
    r.ok('Sem "Continuar conectado", recarregar a página pede o login de novo');
    await login(account.email, account.password);
    await page.getByText('Feira do notebook').waitFor();

    const desc = 'Mercado pela web';
    await page.getByRole('button', { name: 'Adicionar Transação' }).click();
    await dialog().getByRole('button', { name: 'Despesa', exact: true }).click();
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

    // ===== Celular =====
    const nav = () => page.getByRole('navigation', { name: 'Navegação principal' });
    const navTo = async (label) => {
      if (label === 'Sincronização' || label === 'Backup') {
        await nav().getByRole('button', { name: 'Mais' }).click();
        await page.getByRole('menuitem', { name: label }).click();
      } else {
        await nav().getByRole('button', { name: label }).click();
      }
      // O dedo sai da tela: sem isso, o efeito de toque (a "onda" do MUI) pode aparecer no
      // botão que ficou embaixo do dedo na tela nova, e a auditoria pegaria a animação.
      await page.mouse.move(1, 1);
      await page.waitForTimeout(800);
    };
    const minSide = async (locator) => {
      const box = await locator.boundingBox();
      return box ? Math.min(box.width, box.height) : 0;
    };

    // Vários celulares, em pé: a página usa a largura do aparelho, a barra inferior
    // aparece e nenhuma tela passa da tela para os lados.
    const phones = [
      { name: 'celular pequeno', width: 320, height: 568 },
      { name: 'celular', width: 375, height: 812 },
      { name: 'celular grande', width: 414, height: 896 }
    ];
    for (const phone of phones) {
      await mobile(true, phone);
      await page.waitForTimeout(400);
      const layoutWidth = await page.evaluate(() => window.innerWidth);
      r.check(layoutWidth === phone.width, `${phone.name} (${phone.width} px): a página usa a largura do aparelho (tag viewport)`, `${layoutWidth}px`);
      r.check(await nav().isVisible(), `${phone.name}: barra de navegação inferior`);
      for (const screen of ['Início', 'Bancos', 'Categorias', 'Gráficos', 'Sincronização', 'Backup']) {
        await navTo(screen);
        const extra = await overflow();
        r.check(extra <= 0, `${phone.name} (${phone.width} px): "${screen}" cabe na tela, sem rolagem para os lados`, `${extra}px a mais${extra > 0 ? await widest() : ''}`);
        if (phone.width === 375) await shot(`04-celular-${screen.toLowerCase().normalize('NFD').replace(/[^a-z]+/g, '-')}`);
      }
    }

    // Usar o app no celular (375 px).
    await mobile(true, phones[1]);
    await navTo('Início');
    const actions = await nav().getByRole('button').all();
    const smallest = Math.min(...(await Promise.all(actions.map(minSide))));
    r.check(smallest >= 48, 'Celular: os botões da barra inferior têm ao menos 48 px (bom para o dedo)', `menor: ${Math.round(smallest)}px`);
    const fab = page.getByRole('button', { name: 'Adicionar transação' });
    r.check((await minSide(fab)) >= 48, 'Celular: botão "+" para lançar, com ao menos 48 px');
    r.check(!(await page.getByRole('button', { name: 'Adicionar Transação', exact: true }).isVisible()), 'Celular: o botão grande "Adicionar Transação" dá lugar ao "+"');

    await fab.click();
    await dialog().getByRole('heading', { name: 'Nova Transação' }).waitFor();
    const dialogBox = await page.locator('.MuiDialog-paper').boundingBox();
    r.check(dialogBox && Math.round(dialogBox.width) === 375, 'Celular: a janela de nova transação ocupa a tela inteira', dialogBox ? `${Math.round(dialogBox.width)}px` : 'sem janela');
    const inputMode = await dialog().getByLabel('Valor').getAttribute('inputmode');
    r.check(inputMode === 'decimal', 'Celular: o campo Valor abre o teclado numérico com vírgula', String(inputMode));
    await page.waitForTimeout(500); // fim da animação de abrir
    await shot('05-celular-nova-transacao');
    const mobileDesc = 'Café no celular';
    await dialog().getByRole('button', { name: 'Despesa', exact: true }).click();
    await dialog().getByLabel('Valor').fill('7.50');
    await dialog().getByLabel('Descrição').fill(mobileDesc);
    await pick(dialog().getByRole('combobox', { name: 'Categoria' }), 'Alimentação');
    await dialog().getByRole('button', { name: 'Salvar Transação' }).click();
    const row = () => page.getByTestId('linha-transacao').filter({ hasText: mobileDesc });
    await row().waitFor();
    await dialog().waitFor({ state: 'detached' });
    r.ok('Celular: lançar uma transação pelo "+"');
    await shot('06-celular-extrato');
    // Rolando até o fim, o "+" não pode cobrir nenhum botão da lista.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(300);
    const fabBox = await fab.boundingBox();
    const menuBoxes = await Promise.all((await page.getByRole('button', { name: /^Ações de / }).all()).map((b) => b.boundingBox()));
    const covered = menuBoxes.filter((b) => b && b.x < fabBox.x + fabBox.width && b.x + b.width > fabBox.x && b.y < fabBox.y + fabBox.height && b.y + b.height > fabBox.y);
    r.check(menuBoxes.length > 0 && covered.length === 0, 'Celular: no fim do extrato, o "+" não cobre o "⋮" de nenhuma transação', `${covered.length} coberto(s)`);
    // Vale para qualquer tamanho de lista: rolando até o fim, o fim do extrato fica acima do "+".
    const statement = await page.getByRole('heading', { name: 'Extrato' }).locator('xpath=ancestor::div[contains(@class,"MuiPaper-root")][1]').boundingBox();
    r.check(statement.y + statement.height <= fabBox.y, 'Celular: rolando até o fim, o extrato termina acima do "+" (qualquer quantidade de transações)', `fim do extrato ${Math.round(statement.y + statement.height)}px, "+" em ${Math.round(fabBox.y)}px`);
    await shot('06b-celular-fim-do-extrato');
    await page.evaluate(() => window.scrollTo(0, 0));

    // Gráfico de pizza no celular: com gráfico e lista um embaixo do outro, a área do gráfico
    // ficava com 0 px de altura e só a lista aparecia.
    await navTo('Gráficos');
    await pick(page.getByRole('combobox', { name: 'Tipo de Gráfico' }), 'Gráfico de Pizza');
    await page.getByRole('heading', { name: /Gastos por Categoria/ }).waitFor();
    await page.waitForTimeout(800);
    const pizza = await page.evaluate(() => {
      const box = document.querySelector('[data-testid="grafico-pizza"]');
      return { altura: box ? Math.round(box.getBoundingClientRect().height) : 0, fatias: box ? box.querySelectorAll('.recharts-pie-sector').length : 0 };
    });
    r.check(pizza.altura >= 250 && pizza.fatias > 0, 'Celular: o gráfico de pizza aparece (com altura e fatias desenhadas)', `${pizza.altura}px, ${pizza.fatias} fatia(s)`);
    await shot('06c-celular-pizza');
    await navTo('Início');
    await row().waitFor();

    await row().getByRole('button', { name: `Ações de ${mobileDesc}` }).click();
    await page.getByRole('menuitem', { name: 'Marcar como pendente' }).click();
    await row().locator('[title="Pendente"]').waitFor();
    r.ok('Celular: o menu "⋮" marca a transação como pendente');

    await row().locator('p', { hasText: mobileDesc }).click();
    await dialog().getByRole('heading', { name: 'Editar Transação' }).waitFor();
    r.ok('Celular: tocar na transação abre a edição');
    await dialog().getByRole('button', { name: 'Cancelar' }).click();
    await dialog().waitFor({ state: 'detached' });

    // Deslizar a linha para a esquerda: pede confirmação e exclui.
    let asked = '';
    page.once('dialog', (d) => {
      asked = d.message();
      d.accept();
    });
    const box = await row().boundingBox();
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width - 80, y);
    await page.mouse.down();
    for (let step = 1; step <= 10; step++) await page.mouse.move(box.x + box.width - 80 - step * 18, y + 2);
    await page.mouse.up();
    await row().waitFor({ state: 'detached' });
    r.check(/excluir/i.test(asked), 'Celular: deslizar a transação para a esquerda pede confirmação e exclui', asked);

    // Deitado e no tablet, a tela é larga: interface de computador, sem a barra inferior.
    for (const wide of [{ name: 'celular deitado', width: 812, height: 375 }, { name: 'tablet', width: 768, height: 1024 }]) {
      await mobile(true, wide);
      await page.waitForTimeout(500);
      const extra = await overflow();
      const barraInferior = await page.locator('.MuiBottomNavigation-root').count();
      const barraSuperior = await page.getByRole('link', { name: 'Bancos', exact: true }).isVisible();
      r.check(
        extra <= 0 && !barraInferior && barraSuperior,
        `${wide.name} (${wide.width} px): interface de computador (menu no topo), sem rolagem para os lados`,
        `${extra}px a mais`
      );
      await shot(`07-${wide.name.replace(/ /g, '-')}`);
    }
    await mobile(false);

    // A tela inicial já está aberta (o celular ficou nela).
    await page.getByRole('button', { name: 'Sair' }).click();
    await page.getByRole('heading', { name: 'Entrar' }).waitFor();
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

    // Excluir a conta pela web (LGPD): a conta criada no começo deste cenário.
    const errorsBeforeDeletion = errors.length;
    await login('bia.web@exemplo.com', 'senha1234');
    await page.getByRole('button', { name: 'Sincronização' }).click();
    await page.getByRole('button', { name: 'Excluir minha conta' }).click();
    await dialog().getByRole('heading', { name: 'Excluir a sua conta?' }).waitFor();
    const excluir = dialog().getByRole('button', { name: 'Excluir para sempre' });
    await dialog().getByLabel('Senha da nuvem', { exact: true }).fill('errada123');
    r.check(await excluir.isDisabled(), 'Excluir conta: o botão só funciona depois de marcar "Entendo que não dá para desfazer"');
    await dialog().getByLabel('Entendo que não dá para desfazer').check();
    await page.waitForTimeout(400);
    await shot('08-excluir-conta');
    await excluir.click();
    await page.getByText('A senha atual está incorreta.').waitFor();
    r.check(fake.accounts.has('bia.web@exemplo.com'), 'Excluir conta: com a senha errada, nada é excluído');
    await dialog().getByLabel('Senha da nuvem', { exact: true }).fill('senha1234');
    await excluir.click();
    await page.getByRole('heading', { name: 'Entrar' }).waitFor();
    const avisou = await page
      .getByText('A sua conta e os seus dados foram excluídos')
      .waitFor({ timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    r.check(!fake.accounts.has('bia.web@exemplo.com') && avisou, 'Excluir conta: com a senha certa, a conta e os dados somem, e o app volta para o login avisando');
    await shot('09-conta-excluida');
    await page.getByLabel('E-mail').fill('bia.web@exemplo.com');
    await page.getByLabel('Senha', { exact: true }).fill('senha1234');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await page.getByRole('alert').filter({ hasText: /incorretos|inválidos/ }).waitFor();
    r.ok('Excluir conta: a conta excluída não entra mais');
    // As senhas erradas de propósito (no diálogo e no login da conta excluída) aparecem no console como 400.
    for (let i = errors.length - 1; i >= errorsBeforeDeletion; i--) if (/status of 400/.test(errors[i])) errors.splice(i, 1);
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
