const bcrypt = require('bcryptjs');
const { fn, col, where } = require('sequelize');
const { sequelize } = require('../database');
const { User, Workspace, WorkspaceMember } = require('../models');

const emailRegex = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** E-mails são comparados e gravados sem espaços e em minúsculas. */
function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

/**
 * Procura pelo e-mail normalizado. Bancos antigos podem ter contas cujo e-mail só
 * difere em maiúsculas de outro (a migração 0004 as manteve como estavam); para
 * elas, o e-mail digitado exatamente como foi cadastrado também é aceito.
 */
async function findUserByEmail(email) {
  return (
    (await User.findOne({ where: { email: normalizeEmail(email) } })) ||
    (await User.findOne({ where: { email: String(email || '').trim() } }))
  );
}

async function findPersonalWorkspaceId(userId) {
  const membership = await WorkspaceMember.findOne({
    where: { userId, role: 'owner' },
    order: [['createdAt', 'ASC']]
  });
  return membership ? membership.workspaceId : null;
}

async function registerUser(user) {
  const { nome, senha } = user;
  const email = normalizeEmail(user.email);

  if (!nome || !email || !senha) {
    return { success: false, message: 'Preencha todos os campos.' };
  }

  // Comparação sem diferenciar maiúsculas, inclusive com contas antigas.
  const existingUser = await User.findOne({ where: where(fn('lower', col('email')), email) });
  if (existingUser) {
    return { success: false, message: 'Este e-mail já está cadastrado.' };
  }

  if (!emailRegex.test(email)) {
    return { success: false, message: 'E-mail inválido.' };
  }

  if (senha.length < 8 || !/[A-Za-z]/.test(senha) || !/[0-9]/.test(senha)) {
    return { success: false, message: 'A senha deve ter ao menos 8 caracteres, com letras e números.' };
  }

  const hash = bcrypt.hashSync(senha, 10);

  // Usuário e seu espaço financeiro pessoal são criados juntos, ou nenhum dos dois.
  await sequelize.transaction(async (transaction) => {
    const created = await User.create({ fullName: nome, email, passwordHash: hash }, { transaction });
    const workspace = await Workspace.create({ name: 'Pessoal' }, { transaction });
    await WorkspaceMember.create({ workspaceId: workspace.id, userId: created.id, role: 'owner' }, { transaction });
  });

  return { success: true, message: 'Usuário cadastrado com sucesso.' };
}

/**
 * Confere as credenciais. Em caso de sucesso devolve também o workspaceId, que o
 * processo principal guarda na sessão (e não repassa às telas).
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

  const senhaOk = bcrypt.compareSync(senha, user.passwordHash);
  if (!senhaOk) {
    return { success: false, message: 'E-mail ou senha inválidos.' };
  }

  const workspaceId = await findPersonalWorkspaceId(user.id);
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
  const count = await User.count();
  return { userExists: count > 0 };
}

module.exports = {
  normalizeEmail,
  registerUser,
  loginUser,
  checkUserExists
};
