import http from 'node:http';
import { createCloud } from '../cloud/cloud.js';

/**
 * Um "Supabase" falso para os testes do desktop: um servidor HTTP local que responde
 * como o Supabase de verdade às chamadas que o app faz pelo @supabase/supabase-js
 * (login por e-mail e senha, troca de senha, sair, as funções de sincronização e a
 * lista de membros do workspace), por cima da nuvem dos testes (PostgreSQL embutido
 * com as migrações de supabase/migrations).
 *
 * Não confere assinatura de token: é só para testes, nunca para uso real.
 */
export async function startFakeSupabase({ publishableKey = 'sb_publishable_teste' } = {}) {
  const cloud = await createCloud();
  const accounts = new Map(); // email → { id, email, password, createdAt }
  const tokens = new Map(); // access token → id da conta
  const refreshTokens = new Map(); // refresh token → id da conta
  const calls = [];
  let offline = false;

  // O PGlite tem uma conexão só: uma requisição de cada vez.
  let queue = Promise.resolve();
  const serialized = (fn) => {
    const run = queue.then(fn, fn);
    queue = run.catch(() => {});
    return run;
  };

  const base64url = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const userJson = (account) => ({
    id: account.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: account.email,
    email_confirmed_at: account.createdAt,
    created_at: account.createdAt,
    updated_at: account.createdAt,
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: account.metadata || {},
    identities: [{ identity_id: account.id, id: account.id, user_id: account.id, provider: 'email', identity_data: { email: account.email, sub: account.id } }]
  });

  function newSession(account) {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const accessToken = `${base64url({ alg: 'HS256', typ: 'JWT' })}.${base64url({ sub: account.id, email: account.email, role: 'authenticated', aud: 'authenticated', exp, iat: exp - 3600, session_id: globalThis.crypto.randomUUID() })}.falso`;
    const refreshToken = globalThis.crypto.randomUUID();
    tokens.set(accessToken, account.id);
    refreshTokens.set(refreshToken, account.id);
    return { access_token: accessToken, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: refreshToken, user: userJson(account) };
  }

  const accountById = (id) => [...accounts.values()].find((a) => a.id === id);
  const strong = (password) => typeof password === 'string' && password.length >= 8 && /[A-Za-z]/.test(password) && /[0-9]/.test(password);

  // Como o Supabase: o navegador (outra origem, a do site) pode chamar a API (CORS).
  const CORS = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version, accept-profile, content-profile, prefer',
    'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'access-control-expose-headers': 'x-supabase-api-version, content-range'
  };

  function send(res, status, body) {
    res.writeHead(status, { ...CORS, 'content-type': 'application/json', 'x-supabase-api-version': '2024-01-01' });
    res.end(body === undefined ? '' : JSON.stringify(body));
  }
  const authError = (res, status, code, msg) => send(res, status, { code, error_code: code, msg });

  async function readBody(req) {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const text = Buffer.concat(chunks).toString('utf8');
    return text ? JSON.parse(text) : {};
  }

  function bearerUser(req) {
    const header = req.headers.authorization || '';
    return tokens.get(header.replace(/^Bearer /, '')) || null;
  }

  async function handleAuth(req, res, url, body) {
    const route = url.pathname.replace('/auth/v1', '');
    if (route === '/signup' && req.method === 'POST') {
      const email = String(body.email || '').toLowerCase();
      if (accounts.has(email)) return authError(res, 422, 'user_already_exists', 'User already registered');
      if (!strong(body.password)) return send(res, 422, { code: 'weak_password', error_code: 'weak_password', msg: 'Password is too weak', weak_password: { reasons: ['characters'] } });
      const id = await cloud.createUser(email);
      // Os dados extras do cadastro (options.data) ficam em user_metadata, como no Supabase.
      const account = { id, email, password: body.password, metadata: body.data || {}, createdAt: new Date().toISOString() };
      accounts.set(email, account);
      return send(res, 200, newSession(account));
    }
    if (route === '/token' && req.method === 'POST') {
      const grant = url.searchParams.get('grant_type');
      if (grant === 'password') {
        const account = accounts.get(String(body.email || '').toLowerCase());
        if (!account || account.password !== body.password) return authError(res, 400, 'invalid_credentials', 'Invalid login credentials');
        return send(res, 200, newSession(account));
      }
      if (grant === 'refresh_token') {
        const id = refreshTokens.get(body.refresh_token);
        if (!id) return authError(res, 400, 'refresh_token_not_found', 'Invalid Refresh Token');
        refreshTokens.delete(body.refresh_token);
        return send(res, 200, newSession(accountById(id)));
      }
    }
    if (route === '/user') {
      const id = bearerUser(req);
      if (!id) return authError(res, 401, 'bad_jwt', 'invalid JWT');
      const account = accountById(id);
      if (req.method === 'GET') return send(res, 200, userJson(account));
      if (req.method === 'PUT') {
        if (body.password !== undefined) {
          // Como no projeto: "Require current password when updating" ligado.
          if (body.current_password !== account.password) return authError(res, 400, 'invalid_credentials', 'Current password required');
          if (body.password === account.password) return authError(res, 422, 'same_password', 'New password should be different from the old password.');
          if (!strong(body.password)) return send(res, 422, { code: 'weak_password', error_code: 'weak_password', msg: 'Password is too weak', weak_password: { reasons: ['characters'] } });
          account.password = body.password;
        }
        return send(res, 200, userJson(account));
      }
    }
    if (route === '/logout' && req.method === 'POST') {
      tokens.delete((req.headers.authorization || '').replace(/^Bearer /, ''));
      res.writeHead(204, CORS);
      return res.end();
    }
    return authError(res, 404, 'not_found', `Rota falsa não implementada: ${req.method} ${route}`);
  }

  async function handleRest(req, res, url, body) {
    const userId = bearerUser(req);
    if (!userId) return send(res, 401, { code: 'PGRST301', message: 'JWT inválido', details: null, hint: null });
    const route = url.pathname.replace('/rest/v1', '');
    try {
      if (route.startsWith('/rpc/') && req.method === 'POST') {
        const name = route.slice(5);
        const result = await serialized(() => cloud.rpc(userId, name, body));
        if (name === 'delete_my_account') {
          // Como no Supabase: a conta apagada não entra mais, e as sessões dela deixam de valer.
          const account = accountById(userId);
          if (account) accounts.delete(account.email);
          for (const [token, id] of [...tokens]) if (id === userId) tokens.delete(token);
          for (const [token, id] of [...refreshTokens]) if (id === userId) refreshTokens.delete(token);
        }
        return send(res, 200, result === undefined ? null : result);
      }
      if (route === '/workspace_members' && req.method === 'GET') {
        const filter = url.searchParams.get('user_id');
        const rows = await serialized(() =>
          cloud.as(userId, (q) => q('select workspace_id, role, created_at from public.workspace_members where user_id = $1 order by created_at', [filter.replace(/^eq\./, '')]))
        );
        return send(res, 200, rows);
      }
      return send(res, 404, { code: 'PGRST202', message: `Rota falsa não implementada: ${req.method} ${route}`, details: null, hint: null });
    } catch (error) {
      const status = error.code === '42501' ? 403 : error.code === '28000' ? 401 : 400;
      return send(res, status, { code: error.code || 'P0001', message: error.message, details: null, hint: null });
    }
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (offline) {
      req.socket.destroy();
      return;
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS);
      return res.end();
    }
    calls.push(`${req.method} ${url.pathname}`);
    if (req.headers.apikey !== publishableKey) return send(res, 401, { message: 'Chave inválida' });
    try {
      const body = req.method === 'GET' ? {} : await readBody(req);
      if (url.pathname.startsWith('/auth/v1')) return await handleAuth(req, res, url, body);
      if (url.pathname.startsWith('/rest/v1')) return await handleRest(req, res, url, body);
      send(res, 404, { message: 'não encontrado' });
    } catch (error) {
      send(res, 500, { message: error.message });
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  return {
    url: `http://127.0.0.1:${server.address().port}`,
    publishableKey,
    cloud,
    calls,
    accounts,
    /** Simula a internet caída (as conexões são cortadas). */
    setOffline(value) {
      offline = value;
    },
    async reset() {
      await serialized(() => cloud.reset());
      accounts.clear();
      tokens.clear();
      refreshTokens.clear();
      calls.length = 0;
    },
    close: () => new Promise((resolve) => server.close(resolve))
  };
}
