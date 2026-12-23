import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import bcrypt from 'bcryptjs';
import { setupDatabase, resetData, controllers, models } from '../helpers/db.js';

const { userController } = controllers;

const validUser = { nome: 'Ana Souza', email: 'ana@exemplo.com', senha: 'senha1234' };

beforeAll(setupDatabase);
beforeEach(resetData);

describe('registerUser', () => {
  it('cadastra um usuário válido', async () => {
    const result = await userController.registerUser(validUser);
    expect(result.success).toBe(true);

    const stored = await models.User.findByPk(validUser.email);
    expect(stored.fullName).toBe('Ana Souza');
  });

  it('guarda a senha como hash bcrypt, nunca em texto puro', async () => {
    await userController.registerUser(validUser);
    const stored = await models.User.findByPk(validUser.email);

    expect(stored.passwordHash).not.toBe(validUser.senha);
    expect(bcrypt.compareSync(validUser.senha, stored.passwordHash)).toBe(true);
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

  // BUG conhecido: o e-mail não é normalizado, então "Ana@..." e "ana@..." viram contas diferentes.
  // Quando for corrigido, este teste passará a ser aprovado e o `.fails` deve ser removido.
  it.fails('trata e-mail sem diferenciar maiúsculas de minúsculas', async () => {
    await userController.registerUser(validUser);
    const result = await userController.registerUser({ ...validUser, email: 'Ana@Exemplo.com' });
    expect(result.success).toBe(false);
  });
});

describe('loginUser', () => {
  beforeEach(async () => {
    await userController.registerUser(validUser);
  });

  it('autentica com credenciais corretas', async () => {
    const result = await userController.loginUser({ email: validUser.email, senha: validUser.senha });
    expect(result).toMatchObject({ success: true, userId: validUser.email, nome: 'Ana Souza' });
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
