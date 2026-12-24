const { createSyncEngine } = require('../core/sync/engine');
const { normalizeEmail, isValidEmail, isStrongPassword } = require('../core/rules/users');

/**
 * Sincronização do desktop com a nuvem (Supabase). Roda no processo principal:
 * os tokens de login e as chamadas à nuvem nunca passam pelas telas.
 *
 * - Cada conta deste computador pode se conectar a uma conta da nuvem (e-mail e
 *   senha, sem e-mail de confirmação: veja supabase/README.md).
 * - Ao conectar, o workspace deste computador é criado na nuvem, ou, se a conta da
 *   nuvem já tiver um (de outro aparelho), os dados daqui passam para ele e os dois
 *   se juntam.
 * - Conectado, sincroniza ao entrar no app, alguns segundos depois de cada
 *   alteração e a cada 5 minutos, além do "Sincronizar agora".
 *
 * @param {object} deps
 * @param {Function} deps.createClient createClient do @supabase/supabase-js
 * @param {{ url: string, publishableKey: string } | null} deps.config null = sem sincronização
 * @param {object} deps.store armazenamento do aparelho (src/core/rules/STORE.md)
 * @param {object} deps.sessions cofre do login da nuvem (cloudSessionStore)
 * @param {(userId: string, workspaceId: string) => void} deps.setWorkspace avisa que a
 *   conta passou a usar outro workspace (o processo principal atualiza a sessão)
 */
function createCloudSync({
  createClient,
  config,
  store,
  sessions,
  setWorkspace = () => {},
  intervalMs = 5 * 60 * 1000,
  debounceMs = 5000,
  now = () => new Date(),
  logger = console
}) {
  const available = Boolean(config && config.url && config.publishableKey);
  const clients = new Map();
  const engines = new Map();
  const states = new Map();
  let active = null;
  let intervalTimer = null;
  let debounceTimer = null;

  const fail = (message) => ({ success: false, message });

  function clientFor(userId) {
    if (!clients.has(userId)) {
      clients.set(
        userId,
        createClient(config.url, config.publishableKey, {
          auth: {
            storage: sessions.storageFor(userId),
            storageKey: 'sessao',
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: false
          }
        })
      );
    }
    return clients.get(userId);
  }

  const stateFor = (userId) => {
    if (!states.has(userId)) states.set(userId, { syncing: false, lastSyncAt: null, lastError: null, failed: 0 });
    return states.get(userId);
  };

  /** A conta da nuvem conectada (pelo login guardado), ou null. Não usa a internet. */
  async function cloudUser(userId) {
    if (!available || !sessions.has(userId)) return null;
    const { data } = await clientFor(userId).auth.getSession();
    return data && data.session ? data.session.user : null;
  }

  function apiFor(userId) {
    const client = clientFor(userId);
    const rpc = async (fn, args) => {
      const { data, error } = await client.rpc(fn, args);
      if (error) throw Object.assign(new Error(error.message || 'Erro na nuvem.'), { code: error.code, cloud: true });
      return data;
    };
    return {
      async ensureWorkspace(workspaceId) {
        const workspace = await store.workspaces.get(workspaceId);
        return rpc('create_workspace', { p_id: workspaceId, p_name: workspace ? workspace.name : 'Pessoal' });
      },
      push: (workspaceId, changes) => rpc('sync_push', { p_workspace: workspaceId, p_changes: changes }),
      pull: (workspaceId, since, limit) => rpc('sync_pull', { p_workspace: workspaceId, p_since: since, p_limit: limit })
    };
  }

  function engineFor(userId) {
    if (!engines.has(userId)) engines.set(userId, createSyncEngine({ store, api: apiFor(userId) }));
    return engines.get(userId);
  }

  /** Mensagem para a pessoa, em português, a partir de um erro da nuvem ou da rede. */
  function friendly(error, context) {
    const code = error && error.code;
    const text = String((error && error.message) || '');
    if (error && (error.name === 'AuthRetryableFetchError' || /fetch failed|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|network/i.test(text))) {
      return 'Sem conexão com a nuvem. Confira a internet e tente de novo.';
    }
    if (code === 'user_already_exists' || code === 'email_exists') {
      return 'Este e-mail já tem conta na nuvem: use "Entrar". Se não foi você quem a criou, fale com a equipe do app.';
    }
    if (code === 'invalid_credentials') return context === 'password' ? 'A senha atual está incorreta.' : 'E-mail ou senha da nuvem incorretos.';
    if (code === 'weak_password') return 'Senha fraca: use ao menos 8 caracteres, com letras e números.';
    if (code === 'same_password') return 'A nova senha é igual à atual.';
    if (code === 'email_address_invalid' || code === 'validation_failed') return 'E-mail inválido.';
    if (code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit') return 'Muitas tentativas. Espere alguns minutos e tente de novo.';
    if (code === 'email_not_confirmed') return 'Confirme o e-mail antes de entrar.';
    if (code === 'signup_disabled') return 'A criação de contas na nuvem está desativada.';
    if (code === 'WORKSPACE_IN_USE') return 'Esta conta da nuvem já está ligada a outra conta deste computador.';
    if (/pertence a outra conta/.test(text)) {
      return 'Os dados deste computador já estão ligados a outra conta da nuvem. Entre com aquela conta.';
    }
    if (error && error.cloud && text) return text;
    return 'Não foi possível falar com a nuvem. Tente de novo.';
  }

  async function runSync(local, { resend = false } = {}) {
    const state = stateFor(local.userId);
    state.syncing = true;
    try {
      const engine = engineFor(local.userId);
      const report = resend ? await engine.resendAll(local.workspaceId) : await engine.sync(local.workspaceId);
      state.lastSyncAt = now().toISOString();
      state.lastError = null;
      state.failed = report.failed.length;
      if (report.failed.length) logger.warn('Alterações recusadas pela nuvem:', report.failed);
      return report;
    } catch (error) {
      state.lastError = friendly(error);
      throw error;
    } finally {
      state.syncing = false;
    }
  }

  /**
   * Liga a conta local ao workspace da nuvem. Sem workspace na nuvem, cria um com o
   * ID deste computador. Com um de outro aparelho, os dados daqui passam para ele.
   * @returns {Promise<{ workspaceId: string, joined: boolean }>}
   */
  async function link(local, user) {
    const client = clientFor(local.userId);
    const { data: memberships, error } = await client
      .from('workspace_members')
      .select('workspace_id, role, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: true });
    if (error) throw Object.assign(new Error(error.message), { code: error.code, cloud: true });

    if (!memberships.length || memberships.some((m) => m.workspace_id === local.workspaceId)) {
      await apiFor(local.userId).ensureWorkspace(local.workspaceId);
      return { workspaceId: local.workspaceId, joined: false };
    }
    const target = (memberships.find((m) => m.role === 'owner') || memberships[0]).workspace_id;
    await store.workspaces.adopt(local.workspaceId, target);
    setWorkspace(local.userId, target);
    return { workspaceId: target, joined: true };
  }

  async function disconnect(userId) {
    const client = clients.get(userId);
    if (client) {
      try {
        await client.auth.signOut({ scope: 'local' });
      } catch (error) {
        logger.warn('Erro ao sair da nuvem (o login local foi apagado mesmo assim):', error.message);
      }
      client.auth.stopAutoRefresh();
    }
    clients.delete(userId);
    engines.delete(userId);
    sessions.clear(userId);
  }

  function cancelTimers() {
    clearInterval(intervalTimer);
    clearTimeout(debounceTimer);
    intervalTimer = null;
    debounceTimer = null;
  }

  /** Sincronização em segundo plano: erros ficam no status, sem interromper o uso. */
  function backgroundSync() {
    const local = active;
    if (!local) return;
    cloudUser(local.userId)
      .then((user) => (user ? runSync(local) : null))
      .catch((error) => {
        if (!/Sem conexão/.test(friendly(error))) logger.warn('Erro na sincronização automática:', error.message);
      });
  }

  function scheduleTimers() {
    cancelTimers();
    intervalTimer = setInterval(backgroundSync, intervalMs);
    if (intervalTimer.unref) intervalTimer.unref();
  }

  const pendingCount = async (workspaceId) => {
    const pending = await store.sync.listPending(workspaceId);
    return pending.categories.length + pending.banks.length + pending.transactions.length;
  };

  /** Situação da sincronização da conta local, para a tela. */
  async function status(local) {
    if (!available) return { available: false, connected: false };
    const user = await cloudUser(local.userId);
    const state = stateFor(local.userId);
    return {
      available: true,
      connected: Boolean(user),
      email: user ? user.email : null,
      syncing: state.syncing,
      lastSyncAt: state.lastSyncAt,
      lastError: state.lastError,
      failed: state.failed,
      pending: user ? await pendingCount(local.workspaceId) : 0
    };
  }

  /**
   * Cria a conta da nuvem (create: true) ou entra nela, liga o workspace e sincroniza.
   * Se algo falhar depois do login, a conta da nuvem é desconectada (nada fica pela metade).
   */
  async function connect(local, credentials, { create = false } = {}) {
    if (!available) return fail('A sincronização não está disponível nesta versão do app.');
    const email = normalizeEmail(credentials && credentials.email);
    const senha = credentials && credentials.senha;
    if (!isValidEmail(email)) return fail('E-mail inválido.');
    if (!senha) return fail('Digite a senha da nuvem.');
    if (create && !isStrongPassword(senha)) return fail('Senha fraca: use ao menos 8 caracteres, com letras e números.');

    const client = clientFor(local.userId);
    const { data, error } = create
      ? await client.auth.signUp({ email, password: senha })
      : await client.auth.signInWithPassword({ email, password: senha });
    if (error) {
      await disconnect(local.userId);
      return fail(friendly(error));
    }
    if (!data.session) {
      await disconnect(local.userId);
      return fail('Confirme o e-mail antes de entrar.');
    }

    try {
      const { workspaceId, joined } = await link(local, data.session.user);
      const linked = { userId: local.userId, workspaceId };
      if (!active || active.userId === local.userId) active = linked;
      const report = await runSync(linked);
      scheduleTimers();
      const what = joined
        ? 'Os dados deste computador foram juntados aos que já estavam na nuvem.'
        : 'Os dados deste computador foram enviados para a nuvem.';
      return { success: true, joined, message: `Conectado como ${email}. ${what}`, report };
    } catch (error) {
      await disconnect(local.userId);
      return fail(friendly(error));
    }
  }

  async function syncNow(local, { resend = false } = {}) {
    if (!(await cloudUser(local.userId))) return fail('Conecte-se à nuvem primeiro.');
    try {
      const report = await runSync(local, { resend });
      const parts = [];
      if (report.sent) parts.push(`${report.sent} alteração(ões) enviada(s)`);
      if (report.received) parts.push(`${report.received} recebida(s)`);
      if (report.failed.length) parts.push(`${report.failed.length} recusada(s) pela nuvem`);
      const done = resend ? 'Tudo reenviado para a nuvem' : 'Sincronizado';
      return { success: true, message: parts.length ? `${done}: ${parts.join(', ')}.` : `${done}. Nada mudou.`, report };
    } catch (error) {
      return fail(friendly(error));
    }
  }

  /** Troca a senha da nuvem sem e-mail: confere a senha atual e grava a nova. */
  async function changePassword(local, { atual, nova } = {}) {
    const user = await cloudUser(local.userId);
    if (!user) return fail('Conecte-se à nuvem primeiro.');
    if (!atual) return fail('Digite a senha atual.');
    if (!isStrongPassword(nova)) return fail('Senha fraca: use ao menos 8 caracteres, com letras e números.');
    const client = clientFor(local.userId);
    const check = await client.auth.signInWithPassword({ email: user.email, password: atual });
    if (check.error) return fail(friendly(check.error, 'password'));
    const { error } = await client.auth.updateUser({ password: nova, current_password: atual });
    if (error) return fail(friendly(error, 'password'));
    return { success: true, message: 'Senha da nuvem trocada.' };
  }

  async function signOut(local) {
    const wasConnected = Boolean(await cloudUser(local.userId));
    await disconnect(local.userId);
    states.delete(local.userId);
    if (active && active.userId === local.userId) cancelTimers();
    return {
      success: true,
      message: wasConnected ? 'Desconectado da nuvem. Os dados continuam neste computador.' : 'Não havia conexão com a nuvem.'
    };
  }

  return {
    available,
    status,
    signUp: (local, credentials) => connect(local, credentials, { create: true }),
    signIn: (local, credentials) => connect(local, credentials, { create: false }),
    signOut,
    syncNow: (local) => syncNow(local),
    resendAll: (local) => syncNow(local, { resend: true }),
    changePassword,

    /** A pessoa entrou no app: se a conta estiver conectada à nuvem, sincroniza já e a cada intervalo. */
    start(local) {
      active = local;
      if (!available || !sessions.has(local.userId)) return;
      scheduleTimers();
      backgroundSync();
    },

    /** A pessoa saiu do app: para a sincronização automática. */
    stop() {
      cancelTimers();
      active = null;
      for (const client of clients.values()) client.auth.stopAutoRefresh();
    },

    /** Algo mudou no app: sincroniza alguns segundos depois da última alteração. */
    onLocalChange(local) {
      if (!available || !active || active.userId !== local.userId || !sessions.has(local.userId)) return;
      active = local;
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(backgroundSync, debounceMs);
      if (debounceTimer.unref) debounceTimer.unref();
    }
  };
}

module.exports = { createCloudSync };
