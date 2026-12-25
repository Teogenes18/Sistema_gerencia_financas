import { createRules } from '../../core/rules';
import { createSyncEngine } from '../../core/sync/engine';
import { createMemoryStore } from '../../core/store/memoryStore';
import { normalizeEmail, isValidEmail, isStrongPassword } from '../../core/rules/users';
import { newId } from '../../core/ids';
import {
  friendlyCloudError,
  createCloudApi,
  listMemberships,
  chooseWorkspace,
  syncMessage,
  changeCloudPassword,
  deleteCloudAccount,
  pendingCount,
  isOfflineError
} from '../../core/sync/cloudAccount';

/** Onde o cliente da nuvem guarda o login (com "Continuar conectado"). */
export const LOGIN_STORAGE_KEY = 'financas-login';
/** A escolha da caixa "Continuar conectado neste aparelho" ('1' ou '0'). */
export const REMEMBER_KEY = 'financas-continuar-conectado';

/**
 * A versão web do app: o navegador é mais um "aparelho".
 *
 * - O login é a própria conta da nuvem (e-mail e senha). Com "Continuar conectado neste
 *   aparelho" (o padrão), ele fica guardado no navegador (authStorage) e o app abre
 *   direto na próxima visita, até sem internet: no celular, o Android fecha o app em
 *   segundo plano a toda hora, e pedir a senha a cada vez tornava o app inútil sem
 *   rede. Sem a caixa, o login só vive enquanto a página está aberta.
 * - Os dados ficam num banco do navegador (o armazenamento em memória do core,
 *   guardado no IndexedDB) e usam as mesmas regras e o mesmo motor de sincronização
 *   do desktop. Sem internet, tudo continua funcionando na aba aberta.
 * - "Sair" sincroniza e apaga os dados do navegador, a menos que ainda haja
 *   alterações sem enviar (aí elas ficam guardadas até a próxima entrada).
 *
 * Tudo o que depende do navegador ou da rede vem de fora (createClient, persistence),
 * para os testes rodarem no Node.
 */
export function createWebRuntime({
  createClient,
  config,
  persistence,
  authStorage = null,
  restoreTimeoutMs = 5000,
  isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false,
  intervalMs = 5 * 60 * 1000,
  debounceMs = 5000,
  now = () => new Date(),
  logger = console
}) {
  const available = Boolean(config && config.url && config.publishableKey);
  let client = null;
  let current = null; // { user, session, store, rules, engine, key }
  let state = { syncing: false, lastSyncAt: null, lastError: null, failed: 0 };
  let intervalTimer = null;
  let debounceTimer = null;
  let saving = Promise.resolve();

  const fail = (message) => ({ success: false, message });

  // O login fica no authStorage (que sobrevive a fechar a aba) só com "Continuar
  // conectado"; sem a caixa, fica na memória desta página e some com ela.
  const memoryLogin = new Map();
  let remember = authStorage ? authStorage.getItem(REMEMBER_KEY) !== '0' : false;
  const loginStorage = {
    getItem: (k) => (memoryLogin.has(k) ? memoryLogin.get(k) : authStorage ? authStorage.getItem(k) : null),
    setItem: (k, v) => {
      if (remember && authStorage) {
        authStorage.setItem(k, v);
        memoryLogin.delete(k);
      } else {
        memoryLogin.set(k, v);
        if (authStorage) authStorage.removeItem(k);
      }
    },
    removeItem: (k) => {
      memoryLogin.delete(k);
      if (authStorage) authStorage.removeItem(k);
    }
  };

  /** O login guardado neste aparelho, sem falar com a nuvem (para abrir sem internet). */
  function storedLogin() {
    try {
      const saved = JSON.parse(loginStorage.getItem(LOGIN_STORAGE_KEY) || 'null');
      return saved && saved.user && saved.user.id ? saved : null;
    } catch {
      return null;
    }
  }

  function cloud() {
    if (!client) {
      client = createClient(config.url, config.publishableKey, {
        auth: { persistSession: true, storage: loginStorage, storageKey: LOGIN_STORAGE_KEY, autoRefreshToken: true, detectSessionInUrl: false }
      });
    }
    return client;
  }

  const storageKey = (userId) => `conta:${userId}`;

  /** Guarda o banco do navegador (uma gravação de cada vez, na ordem). */
  function persist() {
    if (!current) return saving;
    const { key, store, session } = current;
    const snapshot = { workspaceId: session.workspaceId, state: store.exportState(), savedAt: now().toISOString() };
    saving = saving.then(() => persistence.save(key, snapshot)).catch((error) => logger.warn('Não foi possível guardar os dados no navegador:', error));
    return saving;
  }

  async function runSync({ resend = false } = {}) {
    const opened = current;
    state.syncing = true;
    try {
      const report = resend ? await opened.engine.resendAll(opened.session.workspaceId) : await opened.engine.sync(opened.session.workspaceId);
      state = { ...state, lastSyncAt: now().toISOString(), lastError: null, failed: report.failed.length };
      if (report.failed.length) logger.warn('Alterações recusadas pela nuvem:', report.failed);
      return report;
    } catch (error) {
      state.lastError = friendlyCloudError(error);
      throw error;
    } finally {
      state.syncing = false;
      if (current === opened) await persist();
    }
  }

  function backgroundSync() {
    if (!current) return;
    runSync().catch((error) => {
      if (!/Sem conexão/.test(friendlyCloudError(error))) logger.warn('Erro na sincronização automática:', error.message);
    });
  }

  function cancelTimers() {
    clearInterval(intervalTimer);
    clearTimeout(debounceTimer);
    intervalTimer = null;
    debounceTimer = null;
  }

  /**
   * Abre o banco do navegador da conta: o que estava guardado (se for do mesmo
   * workspace) ou um banco novo, com o workspace da nuvem.
   */
  /**
   * @param {{ offline?: boolean }} [options] offline: sem internet, abre os dados já
   *   guardados neste navegador (ao voltar com o login guardado).
   */
  async function openWorkspace(user, { offline = false } = {}) {
    const client = cloud();
    const key = storageKey(user.id);
    const saved = await persistence.load(key);
    // Sem workspace na nuvem (primeira entrada), cria um aqui; o motor de sincronização o
    // cria na nuvem no primeiro envio (create_workspace), logo depois do login.
    let workspaceId;
    try {
      workspaceId = chooseWorkspace(await listMemberships(client, user.id), null) || newId();
    } catch (error) {
      if (!offline || !saved || !isOfflineError(error)) throw error;
      workspaceId = saved.workspaceId;
    }
    const store = createMemoryStore({ clock: now });

    if (saved && saved.workspaceId === workspaceId) {
      store.importState(saved.state);
    } else {
      const fullName = (user.user_metadata && user.user_metadata.nome) || user.email;
      await store.users.createWithWorkspace({
        user: { id: user.id, fullName, email: user.email, passwordHash: 'conta-da-nuvem' },
        workspace: { id: workspaceId, name: 'Pessoal' }
      });
    }
    // Antes de restaurar um backup, a cópia de segurança fica guardada no navegador.
    store.workspaces.safetyCopy = async (prefix) => {
      const copyKey = `${key}:${prefix}${now().toISOString()}`;
      await persistence.save(copyKey, { workspaceId, state: store.exportState(), savedAt: now().toISOString() });
      return 'uma cópia guardada neste navegador';
    };

    const session = { userId: user.id, workspaceId };
    return { user, session, store, key, rules: createRules(store), engine: createSyncEngine({ store, api: createCloudApi(client, store) }) };
  }

  /** O id e o nome da conta, como as telas esperam (sem o workspace). */
  const whoIs = (user) => ({ userId: user.id, nome: (user.user_metadata && user.user_metadata.nome) || user.email });

  function startTimers() {
    cancelTimers();
    intervalTimer = setInterval(backgroundSync, intervalMs);
  }

  const requireOpen = () => {
    if (!current) throw new Error('Nenhum usuário conectado. Faça login novamente.');
    return current;
  };

  return {
    available,

    /** As regras do app e a sessão da conta conectada (para os repositórios da web). */
    open: () => {
      const opened = requireOpen();
      return { rules: opened.rules, session: opened.session };
    },

    /**
     * No desktop, o "Cadastre-se" do login só aparece enquanto o computador não tem
     * conta. Na web, qualquer pessoa pode criar a sua: o cadastro fica sempre à vista.
     */
    async checkUserExists() {
      return { userExists: false };
    },

    /** Cadastro: cria a conta da nuvem (que é a conta do app na web). */
    async registerUser(user) {
      if (!available) return fail('A versão web não está disponível.');
      const nome = user && String(user.nome || '').trim();
      const email = normalizeEmail(user && user.email);
      const senha = user && user.senha;
      if (!nome || !email || !senha) return fail('Preencha todos os campos.');
      if (!isValidEmail(email)) return fail('E-mail inválido.');
      if (!isStrongPassword(senha)) return fail('A senha deve ter ao menos 8 caracteres, com letras e números.');
      const { error } = await cloud().auth.signUp({ email, password: senha, options: { data: { nome } } });
      if (error) {
        const code = error.code;
        return fail(code === 'user_already_exists' || code === 'email_exists' ? 'Este e-mail já está cadastrado.' : friendlyCloudError(error));
      }
      // Como no desktop: depois do cadastro, a pessoa entra com o e-mail e a senha.
      await cloud().auth.signOut({ scope: 'local' }).catch(() => {});
      return { success: true, message: 'Usuário cadastrado com sucesso.' };
    },

    async loginUser(credentials) {
      if (!available) return fail('A versão web não está disponível.');
      const email = normalizeEmail(credentials && credentials.email);
      if (!email || !credentials.senha) return fail('Preencha e-mail e senha.');
      // A caixa vem marcada: só um false explícito deixa o login só nesta página.
      remember = Boolean(authStorage) && credentials.continuarConectado !== false;
      if (authStorage) authStorage.setItem(REMEMBER_KEY, remember ? '1' : '0');
      const { data, error } = await cloud().auth.signInWithPassword({ email, password: credentials.senha });
      if (error) {
        return fail(error.code === 'invalid_credentials' ? 'E-mail ou senha inválidos.' : friendlyCloudError(error));
      }
      try {
        current = await openWorkspace(data.user);
      } catch (openError) {
        await cloud().auth.signOut({ scope: 'local' }).catch(() => {});
        return fail(friendlyCloudError(openError));
      }
      state = { syncing: false, lastSyncAt: null, lastError: null, failed: 0 };
      await runSync().catch(() => {});
      startTimers();
      // Como o desktop (main.js): as telas recebem o id da conta (mas não o workspace).
      return { success: true, message: 'Login bem-sucedido.', ...whoIs(data.user) };
    },

    /**
     * Ao abrir o app: volta com o login guardado ("Continuar conectado"), sem pedir a
     * senha. Sem internet, abre os dados guardados neste navegador; a sincronização
     * volta sozinha com a conexão. Se a nuvem recusar o login (a senha foi trocada ou a
     * conta foi excluída em outro aparelho), esquece o login e mostra a tela de entrar.
     * @returns {Promise<{ success: boolean, userId?: string, nome?: string }>}
     */
    async restoreSession() {
      if (!available) return { success: false };
      if (current) return { success: true, ...whoIs(current.user) };
      const saved = storedLogin();
      if (!saved) return { success: false };

      let user = saved.user;
      let offline = !isOnline();
      if (!offline) {
        // getUser confere o login com a nuvem (e o renova se venceu): uma conta excluída em
        // outro aparelho deixa de valer aqui. Sem resposta em alguns segundos, segue sem rede.
        let timer;
        const timeout = new Promise((resolve) => {
          timer = setTimeout(() => resolve({ timedOut: true }), restoreTimeoutMs);
        });
        const result = await Promise.race([cloud().auth.getUser().catch((error) => ({ error })), timeout]);
        clearTimeout(timer);
        if (result.timedOut || (result.error && isOfflineError(result.error))) {
          offline = true;
        } else if (result.data && result.data.user) {
          user = result.data.user;
        } else {
          await cloud().auth.signOut({ scope: 'local' }).catch(() => {});
          loginStorage.removeItem(LOGIN_STORAGE_KEY);
          return { success: false };
        }
      }
      try {
        current = await openWorkspace(user, { offline: true });
      } catch (error) {
        logger.warn('Não foi possível abrir os dados com o login guardado:', error);
        return { success: false };
      }
      state = { syncing: false, lastSyncAt: null, lastError: null, failed: 0 };
      if (!offline) await runSync().catch(() => {});
      startTimers();
      return { success: true, offline, ...whoIs(user) };
    },

    /**
     * Sair: tenta enviar o que falta e apaga os dados do navegador. Se ainda houver
     * alterações sem enviar (sem internet), elas ficam guardadas para a próxima entrada.
     */
    async logoutUser() {
      if (!current) return { success: true };
      cancelTimers();
      const opened = current;
      await runSync().catch(() => {});
      await saving;
      const pending = await pendingCount(opened.store, opened.session.workspaceId);
      if (pending === 0) await persistence.remove(opened.key);
      current = null;
      await cloud().auth.signOut({ scope: 'local' }).catch(() => {});
      return pending === 0
        ? { success: true, kept: 0 }
        : { success: true, kept: pending, message: pending === 1 ? '1 alteração ainda não foi enviada e ficou guardada neste navegador. Entre de novo com internet para enviá-la.' : `${pending} alterações ainda não foram enviadas e ficaram guardadas neste navegador. Entre de novo com internet para enviá-las.` };
    },

    /**
     * Algo mudou: guarda no navegador na hora (se a aba fechar antes da sincronização,
     * nada se perde) e sincroniza alguns segundos depois da última alteração.
     * @returns {Promise<void>} quando a gravação no navegador terminar
     */
    changed() {
      if (!current) return Promise.resolve();
      const saved = persist();
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(backgroundSync, debounceMs);
      return saved;
    },

    async status() {
      if (!current) return { available, connected: false, web: true };
      return {
        available: true,
        connected: true,
        web: true,
        email: current.user.email,
        syncing: state.syncing,
        lastSyncAt: state.lastSyncAt,
        lastError: state.lastError,
        failed: state.failed,
        pending: await pendingCount(current.store, current.session.workspaceId)
      };
    },

    async syncNow({ resend = false } = {}) {
      requireOpen();
      try {
        const report = await runSync({ resend });
        return { success: true, message: syncMessage(report, { resend }), report };
      } catch (error) {
        return fail(friendlyCloudError(error));
      }
    },

    async changePassword(passwords) {
      const opened = requireOpen();
      return changeCloudPassword(cloud(), opened.user.email, passwords);
    },

    /**
     * Exclui a conta (que na web é a da nuvem) e todos os dados dela, na nuvem e neste
     * navegador. Depois, a pessoa sai do app.
     */
    async deleteAccount({ senha } = {}) {
      const opened = requireOpen();
      const result = await deleteCloudAccount(cloud(), opened.user.email, senha);
      if (!result.success) return result;
      cancelTimers();
      await saving;
      await persistence.remove(opened.key);
      // As cópias de segurança feitas antes de restaurar um backup (chave da conta + ":").
      if (persistence.removePrefix) await persistence.removePrefix(`${opened.key}:`);
      current = null;
      await cloud().auth.signOut({ scope: 'local' }).catch(() => {});
      return { success: true, message: 'A sua conta e os seus dados foram excluídos, na nuvem e neste navegador.' };
    },

    /** Para tudo (testes). */
    stop() {
      cancelTimers();
      if (client) client.auth.stopAutoRefresh();
    }
  };
}
