const { createSyncEngine } = require('../core/sync/engine');
const {
  friendlyCloudError,
  checkCredentials,
  createCloudApi,
  listMemberships,
  chooseWorkspace,
  syncMessage,
  changeCloudPassword,
  deleteCloudAccount,
  pendingCount
} = require('../core/sync/cloudAccount');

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
 * O que é igual na versão web (mensagens, escolha do workspace, troca de senha)
 * fica em src/core/sync/cloudAccount.js.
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

  function engineFor(userId) {
    if (!engines.has(userId)) engines.set(userId, createSyncEngine({ store, api: createCloudApi(clientFor(userId), store) }));
    return engines.get(userId);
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
      state.lastError = friendlyCloudError(error);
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
    const target = chooseWorkspace(await listMemberships(client, user.id), local.workspaceId);
    if (target === null || target === local.workspaceId) {
      await createCloudApi(client, store).ensureWorkspace(local.workspaceId);
      return { workspaceId: local.workspaceId, joined: false };
    }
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
        if (!/Sem conexão/.test(friendlyCloudError(error))) logger.warn('Erro na sincronização automática:', error.message);
      });
  }

  function scheduleTimers() {
    cancelTimers();
    intervalTimer = setInterval(backgroundSync, intervalMs);
    if (intervalTimer.unref) intervalTimer.unref();
  }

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
      pending: user ? await pendingCount(store, local.workspaceId) : 0
    };
  }

  /**
   * Cria a conta da nuvem (create: true) ou entra nela, liga o workspace e sincroniza.
   * Se algo falhar depois do login, a conta da nuvem é desconectada (nada fica pela metade).
   */
  async function connect(local, credentials, { create = false } = {}) {
    if (!available) return fail('A sincronização não está disponível nesta versão do app.');
    const checked = checkCredentials(credentials, { create });
    if (checked.error) return fail(checked.error);
    const { email, senha } = checked;

    const client = clientFor(local.userId);
    const { data, error } = create
      ? await client.auth.signUp({ email, password: senha })
      : await client.auth.signInWithPassword({ email, password: senha });
    if (error) {
      await disconnect(local.userId);
      return fail(friendlyCloudError(error));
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
      return fail(friendlyCloudError(error));
    }
  }

  async function syncNow(local, { resend = false } = {}) {
    if (!(await cloudUser(local.userId))) return fail('Conecte-se à nuvem primeiro.');
    try {
      const report = await runSync(local, { resend });
      return { success: true, message: syncMessage(report, { resend }), report };
    } catch (error) {
      return fail(friendlyCloudError(error));
    }
  }

  async function changePassword(local, passwords) {
    const user = await cloudUser(local.userId);
    if (!user) return fail('Conecte-se à nuvem primeiro.');
    return changeCloudPassword(clientFor(local.userId), user.email, passwords);
  }

  /**
   * Exclui a conta da nuvem e os dados dela (LGPD). Os dados deste computador ficam, e
   * todos voltam a ser pendências: se a pessoa conectar outra conta, tudo sobe de novo.
   */
  async function deleteAccount(local, { senha } = {}) {
    const user = await cloudUser(local.userId);
    if (!user) return fail('Conecte-se à nuvem primeiro.');
    const result = await deleteCloudAccount(clientFor(local.userId), user.email, senha);
    if (!result.success) return result;
    await store.sync.markAllForResend(local.workspaceId);
    await disconnect(local.userId);
    states.delete(local.userId);
    if (active && active.userId === local.userId) cancelTimers();
    return {
      success: true,
      message: 'A conta da nuvem e os dados dela foram excluídos. Os dados deste computador continuam aqui.'
    };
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
    deleteAccount,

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
