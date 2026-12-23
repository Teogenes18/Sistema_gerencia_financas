import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import bcrypt from 'bcryptjs';
import { setupDatabase, resetData, controllers, models } from '../helpers/db.js';

const { userController } = controllers;

const validUser = { nome: 'Ana Souza', email: 'ana@exemplo.com', senha: 'senha1234' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const findByEmail = (email) => models.User.findOne({ where: { email } });

beforeAll(setupDatabase);
beforeEach(resetData);

describe('registerUser', () => {
  it('cadastra um usuário válido, identificado por UUID', async () => {
    const result = await userController.registerUser(validUser);
    expect(result.success).toBe(true);

    const stored = await findByEmail(validUser.email);
    expect(stored.fullName).toBe('Ana Souza');
    expect(stored.id).toMatch(UUID);
  });

  it('cria junto um workspace pessoal, do qual o usuário é dono', async () => {
    await userController.registerUser(validUser);
    const stored = await findByEmail(validUser.email);

    const memberships = await models.WorkspaceMember.findAll({ where: { userId: stored.id } });
    expect(memberships).toHaveLength(1);
    expect(memberships[0].role).toBe('owner');
    expect(await models.Workspace.findByPk(memberships[0].workspaceId)).not.toBeNull();
  });

  it('guarda a senha como hash bcrypt, nunca em texto puro', async () => {
    await userController.registerUser(validUser);
    const stored = await findByEmail(validUser.email);

    expect(stored.passwordHash).not.toBe(validUser.senha);
    expect(bcrypt.compareSync(validUser.senha, stored.passwordHash)).toBe(true);
  });

  it('grava o e-mail sem espaços e em minúsculas', async () => {
    await userController.registerUser({ ...validUser, email: '  Ana@Exemplo.COM ' });
    expect(await findByEmail('ana@exemplo.com')).not.toBeNull();
  });

  it.each([
    ['nome', { ...validUser, nome: '' }],
    ['email', { ...validUser, email: '' }],
    ['senha', { ...validUser, senha: '' }]
  ])('rejeita cadastro sem %s', async (_campo, user) => {
    const result = await userController.registerUser(user);
    expect(result).toEqual({ success: false, message: 'Preencha todos os campos.' });
  });

  it('rejeita e-mail inválido', async () => {
    const result = await userController.registerUser({ ...validUser, email: 'ana.exemplo.com' });
    expect(result).toEqual({ success: false, message: 'E-mail inválido.' });
  });

  it.each([
    ['curta', 'abc123'],
    ['sem números', 'somenteletras'],
    ['sem letras', '1234567890']
  ])('rejeita senha %s', async (_caso, senha) => {
    const result = await userController.registerUser({ ...validUser, senha });
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/8 caracteres/);
  });

  it('rejeita e-mail já cadastrado', async () => {
    await userController.registerUser(validUser);
    const result = await userController.registerUser({ ...validUser, nome: 'Outra Ana' });
    expect(result).toEqual({ success: false, message: 'Este e-mail já está cadastrado.' });
  });

  // Era um bug conhecido (it.fails) até a migração 0004 normalizar os e-mails.
  it('trata e-mail sem diferenciar maiúsculas de minúsculas', async () => {
    await userController.registerUser(validUser);
    const result = await userController.registerUser({ ...validUser, email: 'Ana@Exemplo.com' });
    expect(result.success).toBe(false);
  });

  it('também reconhece contas antigas gravadas com maiúsculas', async () => {
    await models.User.create({ email: 'Bia@Exemplo.com', fullName: 'Bia', passwordHash: 'x' });
    const result = await userController.registerUser({ ...validUser, email: 'bia@exemplo.com' });
    expect(result.success).toBe(false);
  });
});

describe('loginUser', () => {
  beforeEach(async () => {
    await userController.registerUser(validUser);
  });

  it('autentica e devolve o id e o workspace do usuário', async () => {
    const stored = await findByEmail(validUser.email);
    const result = await userController.loginUser({ email: validUser.email, senha: validUser.senha });

    expect(result).toMatchObject({ success: true, userId: stored.id, nome: 'Ana Souza' });
    expect(result.workspaceId).toMatch(UUID);
  });

  it('aceita o e-mail com maiúsculas e espaços', async () => {
    const result = await userController.loginUser({ email: ' ANA@exemplo.com ', senha: validUser.senha });
    expect(result.success).toBe(true);
  });

  it('aceita o e-mail exato de contas antigas gravadas com maiúsculas', async () => {
    const hash = bcrypt.hashSync('senha1234', 4);
    await models.User.create({ email: 'Bia@Exemplo.com', fullName: 'Bia', passwordHash: hash }).then(async (u) => {
      const ws = await models.Workspace.create({ name: 'Pessoal' });
      await models.WorkspaceMember.create({ workspaceId: ws.id, userId: u.id, role: 'owner' });
    });

    const result = await userController.loginUser({ email: 'Bia@Exemplo.com', senha: 'senha1234' });
    expect(result).toMatchObject({ success: true, nome: 'Bia' });
  });

  it('não informa se o erro foi no e-mail ou na senha', async () => {
    const wrongPassword = await userController.loginUser({ email: validUser.email, senha: 'errada123' });
    const unknownEmail = await userController.loginUser({ email: 'ninguem@exemplo.com', senha: 'errada123' });

    expect(wrongPassword.success).toBe(false);
    expect(unknownEmail.success).toBe(false);
    expect(wrongPassword.message).toBe(unknownEmail.message);
  });

  it('não devolve o hash da senha', async () => {
    const result = await userController.loginUser({ email: validUser.email, senha: validUser.senha });
    expect(result).not.toHaveProperty('passwordHash');
  });

  it('rejeita campos vazios', async () => {
    const result = await userController.loginUser({ email: '', senha: '' });
    expect(result).toEqual({ success: false, message: 'Preencha e-mail e senha.' });
  });
});

describe('checkUserExists', () => {
  it('indica se já existe algum usuário', async () => {
    expect(await userController.checkUserExists()).toEqual({ userExists: false });
    await userController.registerUser(validUser);
    expect(await userController.checkUserExists()).toEqual({ userExists: true });
  });
});
