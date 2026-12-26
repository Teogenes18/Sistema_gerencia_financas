// Teste do app Android num emulador (roda no GitHub, em .github/workflows/android.yml).
//
// Instala o APK, abre o app e confere, pela tela (uiautomator):
// - que a tela de boas-vindas aparece (a versão web carregou dentro do app);
// - que "Já tenho conta" abre o login, e o "Cadastre-se" do login abre o cadastro;
// - que o botão "voltar" do Android volta para a tela anterior, em vez de fechar o app;
// - que não houve erro de JavaScript no app.
//
// Uso: node tests/android/smoke.mjs <pasta com o .apk>
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PACKAGE = 'io.github.teogenes18.gerenciadorfinancas';
const OUT = path.join('tests', 'android', 'output');
fs.mkdirSync(OUT, { recursive: true });

const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
const check = (ok, step, detail = '') => {
  results.push({ ok, step });
  console.log(`${ok ? '✅' : '❌'} ${step}${detail ? ` — ${detail}` : ''}`);
};

/** O que está na tela agora (XML do uiautomator). */
function screen() {
  try {
    adb('shell', 'uiautomator', 'dump', '/sdcard/tela.xml');
    return adb('shell', 'cat', '/sdcard/tela.xml');
  } catch {
    return '';
  }
}

async function waitFor(text, timeout = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const xml = screen();
    if (xml.includes(text)) return xml;
    await sleep(2000);
  }
  return null;
}

function shot(name) {
  try {
    fs.writeFileSync(path.join(OUT, `${name}.png`), execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 64 * 1024 * 1024 }));
  } catch (error) {
    console.log(`(captura "${name}" não foi feita: ${error.message.split('\n')[0]})`);
  }
}

/** Toca no centro do elemento da tela que tem esse texto. */
function tap(xml, text) {
  const node = [...xml.matchAll(/<node [^>]*>/g)].map((m) => m[0]).find((n) => n.includes(`text="${text}"`) || n.includes(`content-desc="${text}"`));
  const bounds = node && node.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
  if (!bounds) return false;
  const [x1, y1, x2, y2] = bounds.slice(1).map(Number);
  adb('shell', 'input', 'tap', String(Math.round((x1 + x2) / 2)), String(Math.round((y1 + y2) / 2)));
  return true;
}

const inForeground = () => /mCurrentFocus=.*io\.github\.teogenes18\.gerenciadorfinancas/.test(adb('shell', 'dumpsys', 'window'));

const dir = process.argv[2] || 'apk';
const apk = fs.readdirSync(dir).find((f) => f.endsWith('.apk'));
if (!apk) {
  console.error(`Nenhum .apk em ${dir}`);
  process.exit(1);
}

adb('logcat', '-c');
adb('install', '-r', path.join(dir, apk));
check(true, `APK instalado (${apk})`);
adb('shell', 'am', 'start', '-W', '-n', `${PACKAGE}/.MainActivity`);

// A primeira tela é a de boas-vindas (etapa 4.5), com os dois caminhos: criar a conta ou entrar.
let xml = await waitFor('Já tenho conta', 120000);
shot('01-boas-vindas');
check(Boolean(xml && xml.includes('Criar conta grátis')), 'O app abre a tela de boas-vindas (a versão web carregou dentro do app)');

if (xml) {
  check(tap(xml, 'Já tenho conta'), 'Tocar em "Já tenho conta"');
  xml = await waitFor('Cadastre-se', 30000);
  shot('02-login');
  // Frases próprias de cada tela (os títulos mudaram na etapa 2.9b: "Entrar" e "Criar conta").
  check(Boolean(xml && xml.includes('Acesse sua conta')), 'Abre a tela de login');
}

if (xml) {
  check(tap(xml, 'Cadastre-se'), 'Tocar em "Cadastre-se"');
  xml = await waitFor('Crie sua conta', 30000);
  shot('03-cadastro');
  check(Boolean(xml), 'Abre a tela de cadastro');

  adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
  xml = await waitFor('Cadastre-se', 30000);
  shot('04-depois-do-voltar');
  check(Boolean(xml) && inForeground(), 'O botão "voltar" do Android volta para o login (e não fecha o app)');

  adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
  xml = await waitFor('Criar conta grátis', 30000);
  shot('05-de-volta-as-boas-vindas');
  check(Boolean(xml) && inForeground(), 'Voltar de novo leva às boas-vindas (e o app continua aberto)');
}

const log = adb('logcat', '-d');
const jsErrors = log.split('\n').filter((line) => /Capacitor\/Console.*(Uncaught|TypeError|ReferenceError|SyntaxError)|chromium.*Uncaught/i.test(line));
fs.writeFileSync(path.join(OUT, 'logcat.txt'), log);
check(jsErrors.length === 0, 'Sem erros de JavaScript no app', jsErrors.slice(0, 3).join(' | '));

const failures = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failures} verificações ok, ${failures} falha(s).`);
process.exit(failures ? 1 : 0);
