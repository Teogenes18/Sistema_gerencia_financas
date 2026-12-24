import { describe, it, expect, vi } from 'vitest';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { applyCsp, buildPolicy } from '../../scripts/csp.mjs';

const require = createRequire(import.meta.url);
const { createTrustedUrls, isTrustedSender, hardenWebContents, denyAllPermissions } = require('../../src/desktop/security');

const indexFile = path.resolve('C:/App/dist/index.html');
const indexUrl = pathToFileURL(indexFile).href;
const prod = createTrustedUrls({ indexFile });
const dev = createTrustedUrls({ indexFile, devServerUrl: 'http://localhost:1234' });
const silent = { warn: vi.fn() };

describe('endereços confiáveis', () => {
  it('aceita as telas do app, com as rotas depois do #', () => {
    expect(prod(indexUrl)).toBe(true);
    expect(prod(`${indexUrl}#/home`)).toBe(true);
    expect(prod(indexUrl.replace('file:///C:', 'file:///c:'))).toBe(true); // letra do disco
  });

  it.each([
    'https://example.com',
    'http://localhost:1234',
    pathToFileURL(path.resolve('C:/App/dist/outra.html')).href,
    pathToFileURL(path.resolve('C:/Windows/system32/x.html')).href,
    `${indexUrl}?x=1`,
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    '',
    'não é url',
    undefined
  ])('recusa %s no app compilado', (url) => {
    expect(prod(url)).toBe(false);
  });

  it('em desenvolvimento, aceita também o servidor do Parcel, e só ele', () => {
    expect(dev('http://localhost:1234/#/home')).toBe(true);
    expect(dev('http://localhost:9999/')).toBe(false);
    expect(dev('http://evil.com/')).toBe(false);
  });
});

describe('quem chama o IPC', () => {
  const frame = (url, parent = null) => ({ senderFrame: { url, parent } });
  it('aceita só a página principal das telas do app', () => {
    expect(isTrustedSender(frame(`${indexUrl}#/home`), prod)).toBe(true);
    expect(isTrustedSender(frame('https://example.com'), prod)).toBe(false);
    expect(isTrustedSender(frame(`${indexUrl}#/home`, { url: indexUrl }), prod)).toBe(false); // iframe
    expect(isTrustedSender({}, prod)).toBe(false);
    expect(isTrustedSender(null, prod)).toBe(false);
  });
});

describe('proteções da página', () => {
  function fakeContents() {
    const contents = new EventEmitter();
    contents.setWindowOpenHandler = (handler) => (contents.windowOpenHandler = handler);
    return contents;
  }
  const fire = (contents, name, url, extra = {}) => {
    const event = { preventDefault: vi.fn(), url, ...extra };
    contents.emit(name, event, url);
    return event.preventDefault.mock.calls.length > 0;
  };

  it('bloqueia navegar e redirecionar para fora, e deixa as telas do app', () => {
    const contents = fakeContents();
    hardenWebContents(contents, prod, silent);
    expect(fire(contents, 'will-navigate', 'https://example.com')).toBe(true);
    expect(fire(contents, 'will-redirect', 'https://example.com')).toBe(true);
    expect(fire(contents, 'will-navigate', `${indexUrl}#/bank`)).toBe(false);
  });

  it('bloqueia frames externos, janelas novas e <webview>', () => {
    const contents = fakeContents();
    hardenWebContents(contents, prod, silent);
    expect(fire(contents, 'will-frame-navigate', 'https://example.com', { isMainFrame: false })).toBe(true);
    expect(contents.windowOpenHandler({ url: 'https://example.com' })).toEqual({ action: 'deny' });
    expect(contents.windowOpenHandler({ url: indexUrl })).toEqual({ action: 'deny' });
    expect(fire(contents, 'will-attach-webview', 'x')).toBe(true);
  });

  it('nega todas as permissões do navegador', () => {
    const session = { setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn(), setDevicePermissionHandler: vi.fn() };
    denyAllPermissions(session, silent);
    const callback = vi.fn();
    session.setPermissionRequestHandler.mock.calls[0][0](null, 'media', callback);
    expect(callback).toHaveBeenCalledWith(false);
    expect(session.setPermissionCheckHandler.mock.calls[0][0]()).toBe(false);
    expect(session.setDevicePermissionHandler.mock.calls[0][0]()).toBe(false);
  });
});

describe('CSP do app compilado', () => {
  const html = '<!DOCTYPE html><html lang=pt-br><script type=importmap>{"imports":{}}</script><body><script type=module src=app.js></script></body></html>';

  it('fica antes de qualquer script e permite o importmap só pelo hash', () => {
    const { html: out, hashes } = applyCsp(html);
    expect(hashes).toHaveLength(1);
    expect(out.indexOf('Content-Security-Policy')).toBeLessThan(out.indexOf('<script'));
    expect(out).toContain(`'sha256-${hashes[0]}'`);
    expect(out).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(out).not.toMatch(/'unsafe-eval'/);
  });

  it('o hash muda se o script embutido mudar (um script alterado não roda)', () => {
    const a = applyCsp(html).hashes[0];
    const b = applyCsp(html.replace('{"imports":{}}', '{"imports":{"x":"./mal.js"}}')).hashes[0];
    expect(a).not.toBe(b);
  });

  it('rodar de novo substitui a CSP em vez de duplicá-la', () => {
    const once = applyCsp(html).html;
    expect(applyCsp(once).html.match(/Content-Security-Policy/g)).toHaveLength(1);
  });

  it('o desktop não se conecta a nada; a web, só ao projeto do Supabase', () => {
    expect(buildPolicy([])).toMatch(/connect-src 'self' blob: data:;/);
    const web = buildPolicy([], { connect: ['https://projeto.supabase.co'] });
    expect(web).toMatch(/connect-src 'self' blob: data: https:\/\/projeto\.supabase\.co;/);
    expect(web).not.toMatch(/connect-src[^;]*\*/);
  });

  it('não libera nada além do necessário', () => {
    const policy = buildPolicy(['abc']);
    expect(policy).toMatch(/default-src 'none'/);
    expect(policy).toMatch(/object-src 'none'/);
    expect(policy).toMatch(/frame-src 'none'/);
    expect(policy).toMatch(/base-uri 'none'/);
    expect(policy).toMatch(/form-action 'none'/);
    expect(policy).not.toMatch(/https?:/);
  });
});

describe('main.js', () => {
  const fs = require('fs');
  const main = fs.readFileSync(path.resolve(__dirname, '../../main.js'), 'utf8');

  it('todo canal de IPC passa pela conferência de origem (ipcMain.handle só dentro de handle)', () => {
    const direct = [...main.matchAll(/ipcMain\.handle\(/g)];
    expect(direct).toHaveLength(1);
    const wrapper = main.slice(main.indexOf('const handle = (channel, listener) =>'));
    expect(wrapper.indexOf('ipcMain.handle(')).toBeLessThan(wrapper.indexOf('isTrustedSender(event, isTrustedUrl)'));
    expect(main).not.toMatch(/ipcMain\.on\(/);
  });

  it('a janela liga sandbox e isolamento, e só abre DevTools em desenvolvimento', () => {
    expect(main).toMatch(/sandbox: true/);
    expect(main).toMatch(/contextIsolation: true/);
    expect(main).toMatch(/nodeIntegration: false/);
    expect(main).toMatch(/devTools: isDev/);
    expect(main).toMatch(/app\.enableSandbox\(\)/);
  });
});
