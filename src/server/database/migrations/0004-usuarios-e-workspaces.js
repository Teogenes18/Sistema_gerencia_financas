const crypto = require('crypto');
const { DataTypes } = require('sequelize');

/**
 * Identidade e isolamento dos dados (parte 1.6b):
 *
 * - users: a chave primária deixa de ser o e-mail e passa a ser um UUID (`id`).
 *   O e-mail vira um campo único, gravado em minúsculas.
 * - workspaces + workspace_members: cada usuário ganha um espaço financeiro pessoal,
 *   do qual é dono. É a base para o futuro plano Família (vários membros).
 * - banks: passam a pertencer a um workspace (antes não tinham dono e todos os
 *   usuários viam todos os bancos).
 * - transactions: `userEmail` é trocado por `workspaceId` (dono dos dados) e
 *   `userId` (quem lançou).
 *
 * Preserva o que cada pessoa vê hoje:
 * - com um único usuário (caso normal), os bancos passam a ser dele, com os mesmos IDs;
 * - com vários usuários, cada um recebe uma cópia dos bancos (como hoje, todos viam
 *   todos), e as transações de cada um passam a apontar para a cópia dele.
 *
 * Situações raras, tratadas sem perder dados (com aviso no log):
 * - e-mails que só diferem em maiúsculas/minúsculas são mantidos como estavam;
 * - transações cujo e-mail não corresponde a nenhum usuário vão para o workspace do
 *   usuário mais antigo, sem autor;
 * - bancos existentes sem nenhum usuário vão para um workspace sem membros.
 *
 * Recria tabelas, por isso roda com as chaves estrangeiras desligadas (rebuildsTables).
 */

const now = () => new Date().toISOString().replace('T', ' ').replace('Z', ' +00:00');
const uuid = () => crypto.randomUUID();
const normalizeEmail = (email) => String(email).trim().toLowerCase();

const timestamps = () => ({
  createdAt: { type: DataTypes.DATE, allowNull: false },
  updatedAt: { type: DataTypes.DATE, allowNull: false }
});

const ID = () => ({ type: DataTypes.STRING(36), primaryKey: true, allowNull: false });

async function rebuild({ sequelize, queryInterface }, table, columns, fill) {
  const temp = `${table}_novo`;
  await queryInterface.createTable(temp, columns);
  await fill(temp);
  await sequelize.query(`DROP TABLE \`${table}\``);
  await sequelize.query(`ALTER TABLE \`${temp}\` RENAME TO \`${table}\``);
}

async function up(ctx) {
  const { sequelize, queryInterface, logger } = ctx;
  const select = async (sql) => (await sequelize.query(sql))[0];
  const insert = (table, row) => {
    const cols = Object.keys(row);
    return sequelize.query(
      `INSERT INTO \`${table}\` (${cols.map((c) => `\`${c}\``).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
      { replacements: Object.values(row) }
    );
  };

  // 1. Usuários: UUID como chave e e-mail normalizado.
  const oldUsers = await select('SELECT * FROM users ORDER BY createdAt, email');
  const byNormalized = new Map();
  for (const u of oldUsers) {
    const key = normalizeEmail(u.email);
    byNormalized.set(key, (byNormalized.get(key) || 0) + 1);
  }
  const users = oldUsers.map((u) => {
    const conflict = byNormalized.get(normalizeEmail(u.email)) > 1;
    if (conflict) {
      logger.warn(`Migração 0004: o e-mail "${u.email}" difere de outro só em maiúsculas; mantido como estava.`);
    }
    return { ...u, id: uuid(), oldEmail: u.email, email: conflict ? u.email : normalizeEmail(u.email) };
  });

  await rebuild(
    ctx,
    'users',
    {
      id: ID(),
      email: { type: DataTypes.STRING, allowNull: false, unique: true },
      fullName: { type: DataTypes.STRING, allowNull: false },
      passwordHash: { type: DataTypes.STRING, allowNull: false },
      ...timestamps()
    },
    async (temp) => {
      for (const u of users) {
        await insert(temp, {
          id: u.id,
          email: u.email,
          fullName: u.fullName,
          passwordHash: u.passwordHash,
          createdAt: u.createdAt,
          updatedAt: u.updatedAt
        });
      }
    }
  );

  // 2. Workspaces: um espaço pessoal por usuário.
  await queryInterface.createTable('workspaces', {
    id: ID(),
    name: { type: DataTypes.STRING, allowNull: false },
    ...timestamps()
  });
  await queryInterface.createTable('workspace_members', {
    workspaceId: {
      ...ID(),
      references: { model: 'workspaces', key: 'id' },
      onUpdate: 'CASCADE',
      onDelete: 'CASCADE'
    },
    userId: {
      ...ID(),
      references: { model: 'users', key: 'id' },
      onUpdate: 'CASCADE',
      onDelete: 'CASCADE'
    },
    role: { type: DataTypes.STRING, allowNull: false },
    ...timestamps()
  });

  for (const u of users) {
    u.workspaceId = uuid();
    const stamp = now();
    await insert('workspaces', { id: u.workspaceId, name: 'Pessoal', createdAt: stamp, updatedAt: stamp });
    await insert('workspace_members', {
      workspaceId: u.workspaceId,
      userId: u.id,
      role: 'owner',
      createdAt: stamp,
      updatedAt: stamp
    });
  }

  // 3. Bancos: passam a pertencer a um workspace.
  const oldBanks = await select('SELECT * FROM banks ORDER BY id');
  let owners = users;
  if (users.length === 0 && oldBanks.length > 0) {
    const orphanWorkspace = uuid();
    const stamp = now();
    await insert('workspaces', { id: orphanWorkspace, name: 'Dados sem usuário', createdAt: stamp, updatedAt: stamp });
    owners = [{ id: null, workspaceId: orphanWorkspace }];
    logger.warn('Migração 0004: bancos sem nenhum usuário foram guardados num workspace sem membros.');
  }
  const bankCopy = new Map(); // `${bancoAntigo}|${workspace}` -> id novo

  await rebuild(
    ctx,
    'banks',
    {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      workspaceId: {
        type: DataTypes.STRING(36),
        allowNull: false,
        references: { model: 'workspaces', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'NO ACTION'
      },
      name: { type: DataTypes.STRING, allowNull: false },
      balanceCents: { type: DataTypes.INTEGER, allowNull: false },
      isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      ...timestamps()
    },
    async (temp) => {
      const [first, ...others] = owners;
      for (const b of oldBanks) {
        // O primeiro dono (usuário mais antigo) mantém os IDs originais.
        await insert(temp, {
          id: b.id,
          workspaceId: first.workspaceId,
          name: b.name,
          balanceCents: b.balanceCents,
          isActive: b.isActive,
          createdAt: b.createdAt,
          updatedAt: b.updatedAt
        });
        bankCopy.set(`${b.id}|${first.workspaceId}`, b.id);
      }
      for (const owner of others) {
        for (const b of oldBanks) {
          await insert(temp, {
            workspaceId: owner.workspaceId,
            name: b.name,
            balanceCents: b.balanceCents,
            isActive: b.isActive,
            createdAt: b.createdAt,
            updatedAt: b.updatedAt
          });
          const [[{ id }]] = await sequelize.query('SELECT last_insert_rowid() AS id');
          bankCopy.set(`${b.id}|${owner.workspaceId}`, id);
        }
      }
    }
  );

  // 4. Transações: dono (workspace) e autor (usuário) no lugar do e-mail.
  const oldTransactions = await select('SELECT * FROM transactions ORDER BY id');
  const currentColumns = await queryInterface.describeTable('transactions');
  const userByOldEmail = new Map(users.map((u) => [u.oldEmail, u]));

  await rebuild(
    ctx,
    'transactions',
    {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      workspaceId: {
        type: DataTypes.STRING(36),
        allowNull: false,
        references: { model: 'workspaces', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'NO ACTION'
      },
      // Autor do lançamento. Opcional: se um membro sair do workspace, as transações ficam.
      userId: {
        type: DataTypes.STRING(36),
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL'
      },
      transactionType: { type: DataTypes.STRING, allowNull: false },
      occurredOn: { type: DataTypes.STRING, allowNull: false },
      description: { type: DataTypes.STRING, allowNull: false },
      categoryId: {
        type: DataTypes.INTEGER,
        // Bancos de versões antigas podem ter categoryId vazio (veja a migração 0001).
        allowNull: currentColumns.categoryId.allowNull,
        references: { model: 'categories', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL'
      },
      bankId: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: 'banks', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL'
      },
      status: { type: DataTypes.SMALLINT, allowNull: false, defaultValue: 1 },
      amountCents: { type: DataTypes.INTEGER, allowNull: false },
      ...timestamps()
    },
    async (temp) => {
      for (const t of oldTransactions) {
        let author = userByOldEmail.get(t.userEmail);
        let workspaceId = author && author.workspaceId;
        if (!author) {
          workspaceId = owners[0] && owners[0].workspaceId;
          logger.warn(`Migração 0004: transação ${t.id} sem usuário correspondente; guardada sem autor.`);
          if (!workspaceId) {
            const orphanWorkspace = uuid();
            const stamp = now();
            await insert('workspaces', { id: orphanWorkspace, name: 'Dados sem usuário', createdAt: stamp, updatedAt: stamp });
            owners = [{ id: null, workspaceId: orphanWorkspace }];
            workspaceId = orphanWorkspace;
          }
        }
        await insert(temp, {
          id: t.id,
          workspaceId,
          userId: author ? author.id : null,
          transactionType: t.transactionType,
          occurredOn: t.occurredOn,
          description: t.description,
          categoryId: t.categoryId,
          bankId: t.bankId == null ? null : bankCopy.get(`${t.bankId}|${workspaceId}`) ?? null,
          status: t.status,
          amountCents: t.amountCents,
          createdAt: t.createdAt,
          updatedAt: t.updatedAt
        });
      }
    }
  );

  // Índices para as consultas por workspace.
  await sequelize.query('CREATE INDEX `banks_workspace` ON `banks` (`workspaceId`)');
  await sequelize.query('CREATE INDEX `transactions_workspace_date` ON `transactions` (`workspaceId`, `occurredOn`)');
}

module.exports = {
  name: '0004-usuarios-e-workspaces',
  rebuildsTables: true,
  up
};
