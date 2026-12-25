// Prepara o site oficial para o build (npm run build:site): copia site/ para .site-build/ e
// coloca na seção "Comece agora" os downloads da última versão publicada no GitHub (o
// Release mais recente que não é de teste), com o tamanho e o SHA-256 de cada arquivo.
// Sem versão publicada (ou sem internet), a seção mostra "Em breve".
//
// O site não tem scripts (a CSP proíbe): os dados entram no HTML aqui, na hora do build.
// O workflow "Publicar uma versão" gera o site de novo depois de cada versão.
//
// Variáveis:
// - GITHUB_TOKEN ou GH_TOKEN: evita o limite de consultas da API do GitHub (no workflow);
// - SITE_RELEASE_FILE: um arquivo JSON com { release, sums } no lugar da consulta (testes).
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const REPO = 'Teogenes18/Sistema_gerencia_financas';
export const WINDOWS_FILE = 'Gerenciador-de-Financas-Windows.exe';
export const ANDROID_FILE = 'Gerenciador-de-Financas-Android.apk';
export const SUMS_FILE = 'SHA256SUMS.txt';
export const CERTIFICATE_SHA256 = 'a8ca72db0c2c8fa7773a7dd94ca182f9cb7150ca18d1ad28e9c74e9d29b4ff1b';
const START = '<!-- downloads:inicio -->';
const END = '<!-- downloads:fim -->';

const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** "SHA256SUMS.txt" (saída do sha256sum) → { "arquivo": "hash" } */
export function parseSums(text) {
  const sums = {};
  for (const line of String(text || '').split(/\r?\n/)) {
    const match = line.match(/^([0-9a-f]{64})\s+\*?(.+)$/i);
    if (match) sums[match[2].trim()] = match[1].toLowerCase();
  }
  return sums;
}

const megabytes = (bytes) => `${Math.round(bytes / (1024 * 1024))} MB`;
const dateBR = (iso) => {
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};

const BROWSER_CARD = `<li class="cartao cartao--download">
              <h3>Navegador</h3>
              <p class="descricao">Sem instalar nada. Entre com a sua conta e use em qualquer aparelho.</p>
              <a class="botao" href="./app/">Usar no navegador</a>
            </li>`;

/** A seção de downloads sem versão publicada. */
export function renderComingSoon() {
  return `<ul class="cartoes cartoes--tres">
            ${BROWSER_CARD}
            <li class="cartao cartao--download">
              <h3>Windows</h3>
              <p class="descricao">O instalador para Windows 10 e 11 chega com a primeira versão do app.</p>
              <p class="em-breve">Em breve</p>
            </li>
            <li class="cartao cartao--download">
              <h3>Android</h3>
              <p class="descricao">O app para Android, para instalar direto deste site, chega com a primeira versão.</p>
              <p class="em-breve">Em breve</p>
            </li>
          </ul>`;
}

/**
 * A seção de downloads de uma versão publicada.
 * @param {{ tag_name: string, html_url: string, published_at: string, assets: { name: string, size: number, browser_download_url: string }[] }} release
 * @param {Record<string, string>} sums arquivo → SHA-256
 */
export function renderDownloads(release, sums) {
  const asset = (name) => release.assets.find((a) => a.name === name);
  const windows = asset(WINDOWS_FILE);
  const android = asset(ANDROID_FILE);
  if (!windows || !android) return renderComingSoon();
  const version = release.tag_name.replace(/^v/, '');
  const hash = (name) => (sums[name] ? `<p class="hash">SHA-256: <code>${escape(sums[name])}</code></p>` : '');
  return `<p class="versao">Versão ${escape(version)}, de ${escape(dateBR(release.published_at))}. <a href="${escape(release.html_url)}">O que há de novo</a> · <a href="https://github.com/${REPO}/releases">Todas as versões</a></p>
          <ul class="cartoes cartoes--tres">
            ${BROWSER_CARD}
            <li class="cartao cartao--download">
              <h3>Windows</h3>
              <p class="descricao">Para Windows 10 e 11. O app se atualiza sozinho a cada versão nova.</p>
              <a class="botao" href="${escape(windows.browser_download_url)}" aria-label="Baixar para Windows, ${megabytes(windows.size)}">Baixar (${megabytes(windows.size)})</a>
              <details class="ajuda">
                <summary>O Windows mostrou um aviso azul?</summary>
                <p>É o <strong>SmartScreen</strong>, que avisa sobre todo programa novo que ainda não tem uma assinatura digital paga. O app é seguro e tem o código aberto. Para instalar:</p>
                <div class="aviso-ilustracao" role="img" aria-label="Ilustração do aviso do Windows: o título diz que o Windows protegeu o computador, com o link Mais informações e, depois, o botão Executar assim mesmo.">
                  <span class="aviso-ilustracao__titulo">O Windows protegeu o computador</span>
                  <span class="aviso-ilustracao__link">Mais informações</span>
                  <span class="aviso-ilustracao__botao">Executar assim mesmo</span>
                </div>
                <ol>
                  <li>Clique em <strong>Mais informações</strong>.</li>
                  <li>Clique em <strong>Executar assim mesmo</strong>.</li>
                  <li>Siga a instalação. O atalho aparece na área de trabalho e no menu Iniciar.</li>
                </ol>
              </details>
              ${hash(WINDOWS_FILE)}
            </li>
            <li class="cartao cartao--download">
              <h3>Android</h3>
              <p class="descricao">Para Android 7 ou mais novo. Instale o arquivo direto deste site, sem a Play Store.</p>
              <a class="botao" href="${escape(android.browser_download_url)}" aria-label="Baixar para Android, ${megabytes(android.size)}">Baixar (${megabytes(android.size)})</a>
              <details class="ajuda">
                <summary>Como instalar no celular</summary>
                <ol>
                  <li>Toque no botão acima e baixe o arquivo.</li>
                  <li>Abra o arquivo baixado. O Android avisa que é um app de fora da Play Store.</li>
                  <li>Toque em <strong>Configurações</strong> e ligue <strong>Permitir desta fonte</strong> para o app que abriu o arquivo (Chrome, Arquivos...).</li>
                  <li>Volte e toque em <strong>Instalar</strong>. Para atualizar, instale a versão nova por cima: os dados continuam.</li>
                </ol>
              </details>
              ${hash(ANDROID_FILE)}
            </li>
          </ul>
          <details class="conferir">
            <summary>Como conferir que o arquivo é original</summary>
            <p>Compare o SHA-256 do arquivo baixado com o desta página (ou com o arquivo <a href="https://github.com/${REPO}/releases/latest/download/${SUMS_FILE}">${SUMS_FILE}</a> da versão). No Windows, no PowerShell:</p>
            <pre><code>Get-FileHash .\\${WINDOWS_FILE}</code></pre>
            <p>O APK é assinado com o certificado da equipe, de impressão digital SHA-256 <code>${CERTIFICATE_SHA256}</code>.</p>
          </details>`;
}

/** Troca o bloco entre os marcadores do HTML do site. */
export function injectDownloads(html, section) {
  const start = html.indexOf(START);
  const end = html.indexOf(END);
  if (start < 0 || end < start) throw new Error('Marcadores dos downloads não encontrados em site/index.html.');
  return html.slice(0, start) + section + html.slice(end + END.length);
}

/** A última versão publicada (sem as de teste), ou null. */
async function fetchLatest() {
  if (process.env.SITE_RELEASE_FILE) return JSON.parse(readFileSync(process.env.SITE_RELEASE_FILE, 'utf8'));
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  const headers = { accept: 'application/vnd.github+json', 'user-agent': 'gerenciador-financas-site' };
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers });
  if (response.status === 404) return null; // nenhuma versão publicada ainda
  if (!response.ok) throw new Error(`API do GitHub respondeu ${response.status}`);
  const release = await response.json();
  const sumsAsset = release.assets.find((a) => a.name === SUMS_FILE);
  const sums = sumsAsset ? await (await fetch(sumsAsset.browser_download_url)).text() : '';
  return { release, sums };
}

const isCli = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname.replace(/^\/([a-zA-Z]:)/, '$1'));
if (isCli) {
  const out = resolve('.site-build');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  cpSync(resolve('site'), out, { recursive: true });
  let section = renderComingSoon();
  let message = 'nenhuma versão publicada: downloads "Em breve".';
  try {
    const latest = await fetchLatest();
    if (latest) {
      section = renderDownloads(latest.release, parseSums(latest.sums));
      message = `downloads da versão ${latest.release.tag_name}.`;
    }
  } catch (error) {
    // Sem internet ou com a API fora do ar, o build continua, com "Em breve".
    message = `não foi possível consultar as versões (${error.message}): downloads "Em breve".`;
    if (process.env.CI) throw error; // no GitHub, melhor falhar do que publicar o site sem os downloads
  }
  const file = resolve(out, 'index.html');
  writeFileSync(file, injectDownloads(readFileSync(file, 'utf8'), section));
  if (!existsSync(file)) throw new Error('index.html não foi gerado');
  console.log(`Site preparado em .site-build/: ${message}`);
}
