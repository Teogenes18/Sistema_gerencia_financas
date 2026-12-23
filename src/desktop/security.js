const { pathToFileURL } = require('url');

/**
 * Proteções do Electron (etapa 1.16), seguindo a lista de segurança oficial:
 * https://www.electronjs.org/docs/latest/tutorial/security
 *
 * O app só exibe as próprias telas: o dist/index.html (ou, em desenvolvimento,
 * o servidor do Parcel em localhost). Qualquer outro endereço é recusado: não
 * se navega para ele, não se abre janela nova e ele não fala com o processo
 * principal. As telas também não recebem nenhuma permissão do navegador
 * (câmera, microfone, localização, notificações...), porque não usam nenhuma.
 */

/**
 * Endereços confiáveis das telas do app.
 * @param {{ indexFile: string, devServerUrl?: string | null }} options
 */
function createTrustedUrls({ indexFile, devServerUrl = null }) {
  const indexUrl = pathToFileURL(indexFile).href;
  const devOrigin = devServerUrl ? new URL(devServerUrl).origin : null;

  /** A página é uma das telas do app? (as rotas ficam depois do #) */
  return function isTrustedUrl(url) {
    if (typeof url !== 'string' || url === '') return false;
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return false;
    }
    if (parsed.protocol === 'file:') {
      const withoutHash = `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
      // Comparação sem diferenciar maiúsculas na letra do disco (Windows).
      return withoutHash.toLowerCase() === indexUrl.toLowerCase() && parsed.search === '';
    }
    return devOrigin !== null && parsed.origin === devOrigin;
  };
}

/** O pedido de IPC veio de uma tela do app (e não de outra página ou frame)? */
function isTrustedSender(event, isTrustedUrl) {
  const frame = event && event.senderFrame;
  if (!frame) return false;
  // Só a página principal da janela, nunca um iframe.
  if (frame.parent) return false;
  return isTrustedUrl(frame.url);
}

/**
 * Aplica as proteções a uma página (janela) do app.
 * - Recusa navegar para fora das telas do app (links, redirecionamentos, location.href).
 * - Recusa abrir janelas novas (window.open, target="_blank").
 * - Recusa <webview>.
 */
function hardenWebContents(contents, isTrustedUrl, logger = console) {
  const block = (what) => (event, url) => {
    if (isTrustedUrl(url)) return;
    event.preventDefault();
    logger.warn(`Bloqueado (${what}): ${url}`);
  };
  contents.on('will-navigate', block('navegação'));
  contents.on('will-redirect', block('redirecionamento'));
  contents.on('will-frame-navigate', (event) => {
    if (!event.isMainFrame && !isTrustedUrl(event.url)) {
      event.preventDefault();
      logger.warn(`Bloqueado (frame): ${event.url}`);
    }
  });
  contents.setWindowOpenHandler(({ url }) => {
    logger.warn(`Bloqueado (janela nova): ${url}`);
    return { action: 'deny' };
  });
  contents.on('will-attach-webview', (event) => {
    event.preventDefault();
    logger.warn('Bloqueado: <webview>');
  });
}

/** Nega todas as permissões do navegador às telas: o app não usa nenhuma. */
function denyAllPermissions(session, logger = console) {
  session.setPermissionRequestHandler((webContents, permission, callback) => {
    logger.warn(`Permissão negada: ${permission}`);
    callback(false);
  });
  session.setPermissionCheckHandler(() => false);
  if (typeof session.setDevicePermissionHandler === 'function') session.setDevicePermissionHandler(() => false);
}

module.exports = { createTrustedUrls, isTrustedSender, hardenWebContents, denyAllPermissions };
