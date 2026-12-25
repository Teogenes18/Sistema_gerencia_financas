const { normalizeEmail, isValidEmail, isStrongPassword } = require('../rules/users');
const { contar } = require('../text');

/**
 * O que o desktop e a web fazem igual com a conta da nuvem (Supabase). Recebe o
 * cliente do Supabase já criado: o core não depende da biblioteca.
 */

const WEAK_PASSWORD = 'Senha fraca: use ao menos 8 caracteres, com letras e números.';

/** O erro é falta de conexão (e não uma recusa da nuvem)? */
function isOfflineError(error) {
  const text = String((error && error.message) || '');
  return Boolean(error) && (error.name === 'AuthRetryableFetchError' || /fetch failed|Failed to fetch|NetworkError|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|network/i.test(text));
}

/** Mensagem para a pessoa, em português, a partir de um erro da nuvem ou da rede. */
function friendlyCloudError(error, context) {
  const code = error && error.code;
  const text = String((error && error.message) || '');
  if (isOfflineError(error)) {
    return 'Sem conexão com a nuvem. Confira a internet e tente de novo.';
  }
  if (code === 'user_already_exists' || code === 'email_exists') {
    return 'Este e-mail já tem conta na nuvem: use "Entrar". Se não foi você quem a criou, fale com a equipe do app.';
  }
  if (code === 'invalid_credentials') return context === 'password' ? 'A senha atual está incorreta.' : 'E-mail ou senha da nuvem incorretos.';
  if (code === 'weak_password') return WEAK_PASSWORD;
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

const cloudError = (error) => Object.assign(new Error(error.message || 'Erro na nuvem.'), { code: error.code, cloud: true });

/** Confere e-mail e senha antes de chamar a nuvem. @returns {{ email: string } | { error: string }} */
function checkCredentials(credentials, { create = false } = {}) {
  const email = normalizeEmail(credentials && credentials.email);
  const senha = credentials && credentials.senha;
  if (!isValidEmail(email)) return { error: 'E-mail inválido.' };
  if (!senha) return { error: 'Digite a senha da nuvem.' };
  if (create && !isStrongPassword(senha)) return { error: WEAK_PASSWORD };
  return { email, senha };
}

/**
 * A API da nuvem no formato do motor de sincronização (src/core/sync/engine.js),
 * pelas funções create_workspace, sync_push e sync_pull (supabase/migrations).
 */
function createCloudApi(client, store) {
  const rpc = async (fn, args) => {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw cloudError(error);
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

/** Os workspaces de que a conta da nuvem é membro, do mais antigo para o mais novo. */
async function listMemberships(client, userId) {
  const { data, error } = await client
    .from('workspace_members')
    .select('workspace_id, role, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: true });
  if (error) throw cloudError(error);
  return data;
}

/**
 * Qual workspace da nuvem usar: o deste aparelho, se já estiver na nuvem; senão o
 * mais antigo de que a conta é dona; senão o primeiro de que é membro. null = a
 * conta ainda não tem nenhum.
 */
function chooseWorkspace(memberships, localWorkspaceId) {
  if (!memberships.length) return null;
  if (localWorkspaceId && memberships.some((m) => m.workspace_id === localWorkspaceId)) return localWorkspaceId;
  return (memberships.find((m) => m.role === 'owner') || memberships[0]).workspace_id;
}

/** Mensagem do fim de uma sincronização ("Sincronizado: 2 alteração(ões) enviada(s)."). */
function syncMessage(report, { resend = false } = {}) {
  const parts = [];
  if (report.sent) parts.push(contar(report.sent, 'alteração enviada', 'alterações enviadas'));
  if (report.received) parts.push(`${report.received} ${report.received === 1 ? 'recebida' : 'recebidas'}`);
  if (report.failed.length) parts.push(`${report.failed.length} ${report.failed.length === 1 ? 'recusada' : 'recusadas'} pela nuvem`);
  const done = resend ? 'Tudo reenviado para a nuvem' : 'Sincronizado';
  return parts.length ? `${done}: ${parts.join(', ')}.` : `${done}. Nada mudou.`;
}

/** Troca a senha da nuvem sem e-mail: confere a senha atual e grava a nova. */
async function changeCloudPassword(client, email, { atual, nova } = {}) {
  if (!atual) return { success: false, message: 'Digite a senha atual.' };
  if (!isStrongPassword(nova)) return { success: false, message: WEAK_PASSWORD };
  const check = await client.auth.signInWithPassword({ email, password: atual });
  if (check.error) return { success: false, message: friendlyCloudError(check.error, 'password') };
  const { error } = await client.auth.updateUser({ password: nova, current_password: atual });
  if (error) return { success: false, message: friendlyCloudError(error, 'password') };
  return { success: true, message: 'Senha da nuvem trocada.' };
}

/**
 * Exclui a conta da nuvem e os dados dela (LGPD), pela função delete_my_account
 * (supabase/migrations). Antes, confere a senha: quem só deixou o app aberto não exclui.
 */
async function deleteCloudAccount(client, email, senha) {
  if (!senha) return { success: false, message: 'Digite a senha da nuvem para confirmar.' };
  const check = await client.auth.signInWithPassword({ email, password: senha });
  if (check.error) return { success: false, message: friendlyCloudError(check.error, 'password') };
  const { error } = await client.rpc('delete_my_account');
  if (error) return { success: false, message: friendlyCloudError(cloudError(error)) };
  return { success: true };
}

const pendingCount = async (store, workspaceId) => {
  const pending = await store.sync.listPending(workspaceId);
  return pending.categories.length + pending.banks.length + pending.transactions.length;
};

module.exports = {
  isOfflineError,
  WEAK_PASSWORD,
  friendlyCloudError,
  checkCredentials,
  createCloudApi,
  listMemberships,
  chooseWorkspace,
  syncMessage,
  changeCloudPassword,
  deleteCloudAccount,
  pendingCount
};
