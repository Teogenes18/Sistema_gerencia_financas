const { newId } = require('../ids');

const emailRegex = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** E-mail no formato nome@dominio.algo. */
const isValidEmail = (email) => emailRegex.test(email);

/** Senha com ao menos 8 caracteres, letras e números (a mesma regra vale na nuvem). */
const isStrongPassword = (senha) =>
  typeof senha === 'string' && senha.length >= 8 && /[A-Za-z]/.test(senha) && /[0-9]/.test(senha);

/** E-mails são comparados e gravados sem espaços e em minúsculas. */
function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

/**
 * Regras das contas locais (cadastro e login no próprio aparelho).
 *
 * @param {object} passwords { hash(senha), verify(senha, hash) }: quem usa as regras
 *   escolhe o algoritmo (no desktop, bcrypt). Assim o core não depende de bibliotecas.
 */
function createUserRules(store, { passwords }) {
  if (!passwords || typeof passwords.hash !== 'function' || typeof passwords.verify !== 'function') {
    throw new Error('As regras de usuário precisam de passwords.hash e passwords.verify.');
  }

  /**
   * Procura pelo e-mail normalizado. Bancos antigos podem ter contas cujo e-mail só
   * difere em maiúsculas de outro (a migração 0004 as manteve como estavam); para
   * elas, o e-mail digitado exatamente como foi cadastrado também é aceito.
   */
  async function findUserByEmail(email) {
    return (await store.users.findByEmail(normalizeEmail(email))) || (await store.users.findByEmail(String(email || '').trim()));
  }

  async function registerUser(user) {
    const { nome, senha } = user;
    const email = normalizeEmail(user.email);

    if (!nome || !email || !senha) {
      return { success: false, message: 'Preencha todos os campos.' };
    }

    // Comparação sem diferenciar maiúsculas, inclusive com contas antigas.
    if (await store.users.findByEmailIgnoringCase(email)) {
      return { success: false, message: 'Este e-mail já está cadastrado.' };
    }

    if (!isValidEmail(email)) {
      return { success: false, message: 'E-mail inválido.' };
    }

    if (!isStrongPassword(senha)) {
      return { success: false, message: 'A senha deve ter ao menos 8 caracteres, com letras e números.' };
    }

    const passwordHash = await passwords.hash(senha);

    // Usuário e seu espaço financeiro pessoal são criados juntos, ou nenhum dos dois.
    await store.users.createWithWorkspace({
      user: { id: newId(), fullName: nome, email, passwordHash },
      workspace: { id: newId(), name: 'Pessoal' }
    });

    return { success: true, message: 'Usuário cadastrado com sucesso.' };
  }

  /**
   * Confere as credenciais. Em caso de sucesso devolve também o workspaceId, que
   * quem chamou guarda na sessão (e não repassa às telas).
   */
  async function loginUser(credentials) {
    const { email, senha } = credentials;

    if (!email || !senha) {
      return { success: false, message: 'Preencha e-mail e senha.' };
    }

    const user = await findUserByEmail(email);
    if (!user) {
      return { success: false, message: 'E-mail ou senha inválidos.' };
    }

    const senhaOk = await passwords.verify(senha, user.passwordHash);
    if (!senhaOk) {
      return { success: false, message: 'E-mail ou senha inválidos.' };
    }

    const workspaceId = await store.users.findPersonalWorkspaceId(user.id);
    if (!workspaceId) {
      return { success: false, message: 'Não foi possível abrir os dados desta conta.' };
    }

    return {
      success: true,
      message: 'Login bem-sucedido.',
      userId: user.id,
      workspaceId,
      nome: user.fullName
    };
  }

  async function checkUserExists() {
    const count = await store.users.count();
    return { userExists: count > 0 };
  }

  return { normalizeEmail, registerUser, loginUser, checkUserExists };
}

module.exports = { createUserRules, normalizeEmail, isValidEmail, isStrongPassword };
